// THE FIXES OF SECTION 17 (docs/tool-by-tool.md, 2026-12-22): lsp on Windows and its edges, stop_job on Windows and a Mac, long
// requests to the file tools on Windows, rules by Coder's own names. The scenarios of test/code-ai-live.mjs run them through the real
// runner on each system (suite code-dry); here are the parts that can be tried anywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { EventEmitter } from "node:events";
import { join } from "node:path";
import { programToStart, npmShim, findWinProgram } from "../container/coder-winprog.mjs";
import { macTable, macMarked, readMsys, winStop, winEndLine, winEndAll, MSYS_LIST, WIN_STOP_SCRIPT } from "../container/coder-stop.mjs";
import * as L from "../container/coder-lsp.mjs";
import * as A from "../container/coder-agent.mjs";
import { hookToolInput, toolInputFromHook } from "../container/coder-hooks.mjs";
import { ruleByCcName, fileToolDecision } from "../container/coder-perms.mjs";
import { checkStopJobInput } from "../container/coder-inputs.mjs";
process.env.CODER_TEST = "1";
const S = await import("../container/server.mjs");
const win = process.platform === "win32";
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// What npm writes for a program (`npm install -g typescript-language-server`), and its older form.
const SHIM = "@ECHO off\r\nGOTO start\r\n:find_dp0\r\nSET dp0=%~dp0\r\nEXIT /b\r\n:start\r\nSETLOCAL\r\nCALL :find_dp0\r\n\r\nIF EXIST \"%dp0%\\node.exe\" (\r\n  SET \"_prog=%dp0%\\node.exe\"\r\n) ELSE (\r\n  SET \"_prog=node\"\r\n  SET PATHEXT=%PATHEXT:;.JS;=;%\r\n)\r\n\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & \"%_prog%\"  \"%dp0%\\node_modules\\typescript-language-server\\lib\\cli.mjs\" %*\r\n";
const OLD = "@IF EXIST \"%~dp0\\node.exe\" (\r\n  \"%~dp0\\node.exe\"  \"%~dp0\\node_modules\\x\\bin\\x\" %*\r\n) ELSE (\r\n  node  \"%~dp0\\node_modules\\x\\bin\\x\" %*\r\n)";

test("FC8 a program npm installed on Windows is found by its name and its JavaScript file started with Node; an .exe as it is; another .cmd through cmd.exe, quoted, ended with its tree; one not found as given", () => {
  assert.deepEqual(npmShim(SHIM), { script: "node_modules\\typescript-language-server\\lib\\cli.mjs", flags: [] });
  assert.deepEqual(npmShim(OLD), { script: "node_modules\\x\\bin\\x", flags: [] });
  assert.equal(npmShim("@echo off\r\ncall something %*"), null);
  const files = { "C:\\npm\\typescript-language-server.cmd": SHIM, "C:\\npm\\node_modules\\typescript-language-server\\lib\\cli.mjs": "", "C:\\Program Files\\nodejs\\node.exe": "", "C:\\go\\gopls.exe": "", "C:\\npm\\other.bat": "echo" };
  const o = { platform: "win32", exists: (f) => Object.hasOwn(files, f), read: (f) => files[f] || "", own: "C:\\App\\Coder.exe" };
  const env = { Path: "relative;;C:\\npm;\"C:\\Program Files\\nodejs\";C:\\go" };
  assert.deepEqual(programToStart("typescript-language-server", ["--stdio"], env, o), { file: "C:\\Program Files\\nodejs\\node.exe", args: ["C:\\npm\\node_modules\\typescript-language-server\\lib\\cli.mjs", "--stdio"], env: {} });
  assert.deepEqual(programToStart("typescript-language-server", ["--stdio"], { PATH: "C:\\npm" }, o), { file: "C:\\App\\Coder.exe", args: ["C:\\npm\\node_modules\\typescript-language-server\\lib\\cli.mjs", "--stdio"], env: { ELECTRON_RUN_AS_NODE: "1" } }, "no Node of their own: the app's");
  assert.equal(programToStart("gopls", [], env, o).file, "C:\\go\\gopls.exe");
  const bat = programToStart("other", ["a b", "x&y"], { ...env, ComSpec: "C:\\Windows\\System32\\cmd.exe" }, o);
  assert.deepEqual([bat.file, bat.args.slice(0, 3), bat.verbatim, bat.tree], ["C:\\Windows\\System32\\cmd.exe", ["/d", "/s", "/c"], true, true]);
  assert.ok(!/[^^]&/.test(bat.args[3]), "no bare & reaches cmd.exe: " + bat.args[3]);
  assert.deepEqual(programToStart("missing", ["x"], env, o), { file: "missing", args: ["x"], env: {} });
  assert.equal(findWinProgram(".\\gopls", env, o), "", "never from the project's own folder");
  assert.deepEqual(programToStart("gopls", ["a"], {}, { platform: "linux" }), { file: "gopls", args: ["a"], env: {} });
});

test("FC5 and FC6 on Windows the keeper answers on a named pipe whose name holds a secret of the person's own folder; a file's URI has one spelling whatever the server sends", async () => {
  const home = mkdtempSync(join(tmpdir(), "fc5-"));
  try {
    const a = await L.socketFor("/p/one", home, "win32"), again = await L.socketFor("/P/ONE", home, "win32"), b = await L.socketFor("/p/two", home, "win32");
    assert.match(a, /^\\\\\.\\pipe\\coder-lsp-[0-9a-f]{32}$/);
    assert.equal(a, again, "Windows' names have no case"); assert.notEqual(a, b);
    assert.match(readFileSync(join(home, ".coder-lsp", "pipe-key"), "utf8"), /^[0-9a-f]{48}$/);
    writeFileSync(join(home, ".coder-lsp", "pipe-key"), "f".repeat(48));
    assert.notEqual(await L.socketFor("/p/one", home, "win32"), a, "another person's secret, another name");
  } finally { rmSync(home, { recursive: true, force: true }); }
  assert.equal(L.sameUri("file:///d%3A/a/x.ts", true), "file:///D:/a/x.ts");
  assert.equal(L.sameUri("file:///D:/a/x.ts", true), "file:///D:/a/x.ts");
  assert.equal(L.sameUri("file:///d%3A/a", false), "file:///d%3A/a");
  assert.equal(L.formatUri("file:///d%3A/a/src/x%20y.ts"), "d:/a/src/x y.ts"); assert.equal(L.formatUri("file:///D:/a/x.ts"), "D:/a/x.ts");
  const d = L.keeperDirect("/p");
  assert.deepEqual([d.file, d.args.slice(0, 2), d.env.ELECTRON_RUN_AS_NODE], [process.execPath, ["--no-warnings", L.KEEPER_SCRIPT], "1"]);
});

/** A project with one stand-in server of the given habit (fixtures/code-ai/fake-server.mjs). */
const fake = (mode, more = {}) => { const dir = mkdtempSync(join(tmpdir(), "fc-lsp-")); writeFileSync(join(dir, "a.fk"), "fn one\n"); const log = join(dir, "ls.log"); return { dir, file: join(dir, "a.fk"), log: () => { try { return readFileSync(log, "utf8"); } catch { return ""; } }, servers: { fake: { command: process.execPath, args: [new URL("./fixtures/code-ai/fake-server.mjs", import.meta.url).pathname], extensionToLanguage: { ".fk": "fake" }, env: { FAKE_MODE: mode, FAKE_LOG: log }, ...more } } }; };
test("FC4 a server silent while it starts is given up after its request timeout and ended; one that ends with code 0 then fails its calls at once", { skip: win }, async () => {
  for (const [mode, re, most] of [["silent", /timed out after 400ms during initialization/, 3000], ["bye", /ended \(exit code 0\) before it finished starting/, 3000]]) {
    const p = fake(mode), mgr = new L.LspManager(p.dir, { servers: p.servers, requestMs: 400 }), t0 = Date.now();
    try {
      const got = await Promise.all([1, 2, 3].map(() => L.lookupIn(mgr, { file: p.file, operation: "hover", line: 1, character: 4 }).then(() => "answered", (e) => e.message)));
      for (const m of got) assert.match(m, re);
      assert.ok(Date.now() - t0 < most);
      assert.equal(p.log().match(/^start/gm).length, 1, "calls together share one start, and its end");
      const pid = Number(/start \w* (\d+)/.exec(p.log())[1]);
      let on = true; for (let i = 0; i < 80 && on; i++) { try { process.kill(pid, 0); await wait(100); } catch { on = false; } }
      assert.equal(on, false, "the silent server does not stay behind");
    } finally { await mgr.shutdown(500); rmSync(p.dir, { recursive: true, force: true }); }
  }
});
test("FC3 two writes of one file while its server starts: the server ends with the newer text", { skip: win }, async () => {
  const p = fake("slow"), mgr = new L.LspManager(p.dir, { servers: p.servers });
  try {
    await Promise.all([mgr.changeFile(p.file, "fn old\n"), mgr.changeFile(p.file, "BAD newer\n")]);
    for (let i = 0; i < 30 && !mgr.registry.pending.size; i++) await wait(100);
    assert.match(JSON.stringify(mgr.registry.takePending()), /BAD newer/);
    assert.equal(p.log().match(/^textDocument\/didOpen/gm).length, 1);
  } finally { await mgr.shutdown(1000); rmSync(p.dir, { recursive: true, force: true }); }
});
test("FC2 a git-ignored file whose name isn't ASCII, or has a space at its end, is left out", { skip: win }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "fc2-"));
  try {
    spawnSync("git", ["init", "-q"], { cwd: dir }); writeFileSync(join(dir, ".gitignore"), "skip-*\n");
    const at = (n) => ({ uri: "file://" + join(dir, encodeURIComponent(n)), range: { start: { line: 0, character: 0 } } });
    const all = ["a.fk", "skip-é.fk", "skip-x ", "日本.fk"].map(at);
    assert.deepEqual(await L.withoutIgnored(all, dir), [all[0], all[3]]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("FC2 a result outside the repository doesn't keep the ignored ones in: those inside are still asked about, one git can't answer (a submodule's) costs only itself, and with no repository nothing is asked", { skip: win }, async () => {
  const top = mkdtempSync(join(tmpdir(), "fc2b-")), dir = join(top, "repo"), out = join(top, "elsewhere");
  try {
    mkdirSync(dir); mkdirSync(out); mkdirSync(join(dir, "sub"));
    spawnSync("git", ["init", "-q"], { cwd: dir }); writeFileSync(join(dir, ".gitignore"), "skip-*\n");
    const at = (f) => ({ uri: "file://" + f, range: { start: { line: 0, character: 0 } } });
    writeFileSync(join(out, "lib.fk"), ""); writeFileSync(join(out, "skip-lib.fk"), "");
    const all = [join(dir, "a.fk"), join(out, "lib.fk"), join(dir, "skip-b.fk"), join(out, "skip-lib.fk"), "/usr/include/gone.h", join(dir, "sub", "skip-c.fk")].map(at);
    assert.deepEqual(await L.withoutIgnored(all, dir), [all[0], all[1], all[3], all[4]]);
    assert.deepEqual(await L.withoutIgnored(all, join(dir, "sub")), [all[0], all[1], all[3], all[4]], "from a sub folder");
    // git stops at the first path it can't answer for (code 128): the halves are asked, so only that one is left as it is.
    let asked = 0;
    const git = async (paths) => { asked++; if (paths.some((p) => p.includes("/mod/"))) return { code: 128, stdout: "" }; const v = paths.filter((p) => p.includes("skip-")); return { code: v.length ? 0 : 1, stdout: v.map((x) => x + "\0").join("") }; };
    const many = [...Array.from({ length: 48 }, (_, i) => join(dir, (i % 2 ? "skip-" : "ok-") + i)), join(dir, "mod", "skip-x")].map(at);
    assert.deepEqual(await L.withoutIgnored(many, dir, git), many.filter((k) => !/\/skip-\d/.test(k.uri)));
    assert.ok(asked <= 13, asked + " questions");
    asked = 0; assert.equal((await L.withoutIgnored([at(join(out, "skip-lib.fk"))], dir, git)).length, 1); assert.equal(asked, 0, "nothing inside: git isn't asked");
  } finally { rmSync(top, { recursive: true, force: true }); }
});
test("FC26 a tools request goes in a file once it is long: sooner on Windows, whose whole command line is 32,767 characters; every tool's call is made that way", () => {
  assert.equal(A.REQUEST_ARG_MAX, win ? 20_000 : 100_000);
  const small = A.toolsCall({ tool: "read", args: { path: "a" } }, 20_000), big = A.toolsCall({ tool: "write", args: { content: "x".repeat(30_000) } }, 20_000);
  assert.ok(small.command.startsWith(A.TOOLS_CMD + " ") && small.payload === undefined);
  assert.equal(big.command, A.TOOLS_CMD + " @REQUEST");
  assert.equal(JSON.parse(big.payload).args.content.length, 30_000);
  const src = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  // (inFolder's rewrite of a call already made, and a WebSocket watch's address, are the only ones put together by hand.)
  assert.equal((src.match(/TOOLS_CMD \+ " " \+ (?!b64 \};)/g) || []).length, 2);
});

test("FC27 a Mac's process list: each process's parent, group and start, the ended ones left out; the programs that carry a mark, never one whose mark only starts the same", () => {
  const mark = "0123456789abcdef";
  const rows = macTable(() => "  501     1   501 Ss   Tue Dec 22 02:10:11 2026    \n  502   501   501 S+   Tue Dec 22 02:10:12 2026\n  503   502   503 Z    Tue Dec 22 02:10:12 2026\n");
  assert.deepEqual(rows, [{ pid: 501, ppid: 1, pgrp: 501, start: "Tue Dec 22 02:10:11 2026" }, { pid: 502, ppid: 501, pgrp: 501, start: "Tue Dec 22 02:10:12 2026" }]);
  const said = "  601   601 S    node server.js PATH=/bin GOFARTHER_CODER_TASK=" + mark + " HOME=/Users/a\n  602   602 S    node GOFARTHER_CODER_TASK=" + mark + "ff\n  603   603 Z    (node) GOFARTHER_CODER_TASK=" + mark + "\n  604   604 S    node GOFARTHER_CODER_TASK=" + mark;
  assert.deepEqual([...macMarked(mark, () => said).keys()], [601, 604]);
  assert.equal(macMarked("x", () => said).size, 0);
});
test("FC27 a number given to another process since is not the job's: never signalled again, and it doesn't count as the job still running", () => {
  const before = [{ pid: 10, ppid: 1, pgrp: 10, start: "a" }, { pid: 11, ppid: 10, pgrp: 11, start: "b" }, { pid: 12, ppid: 11, pgrp: 12, start: "c" }];
  const t = S.treeOf(10, { list: () => before });
  const after = [{ pid: 11, ppid: 1, pgrp: 11, start: "LATER" }, { pid: 12, ppid: 1, pgrp: 12, start: "c" }];
  assert.deepEqual(S.stillOf(t, { list: () => after }).pids, [12]);
  assert.deepEqual(S.stillOf(t, { list: () => after }).groups, [12]);
  assert.equal(S.treeAlive(t, { list: () => after.slice(0, 1) }), false);
  assert.equal(S.treeAlive(t, { list: () => after }), true);
  assert.deepEqual(S.leftGroup(t, 10, { list: () => before }).pids, [11, 12]);
});
test("FC27 in a local chat a program that left the command's tree (its parent gone, a session of its own) is found by its mark, and only that one", { skip: process.platform !== "linux" || !!process.env.CODER_RUN_UID }, async () => {
  const mark = S.newMark(), F = await import("../container/coder-freeze.mjs");
  const go = (m) => { const f = spawnSync("bash", ["-c", "setsid sleep 77 >/dev/null 2>&1 </dev/null & echo $!"], { env: { ...process.env, [F.TASK_MARK]: m }, encoding: "utf8" }); return Number(f.stdout.trim()); };
  const other = S.newMark(); go(mark); go(other);
  await wait(300);
  try {
    assert.equal(S.markedNow(mark).size, 1);
    assert.equal(S.endMarked(mark, "SIGKILL"), 1);
    for (let i = 0; i < 30 && S.markedNow(mark).size; i++) await wait(100);
    assert.equal(S.markedNow(mark).size, 0); assert.equal(S.markedNow(other).size, 1, "another command's goes on");
  } finally { S.endMarked(other, "SIGKILL"); S.endMarked(mark, "SIGKILL"); }
});

test("FC23 a stop on Windows: Git Bash's list gives the parents and what carries the mark; it is called stopped only when nothing is left", async () => {
  assert.deepEqual(readMsys("100 1 4000\r\n101 100 4001\r\n102 101 4002\r\n103 1 4003\r\nM\r\n/proc/102/environ\r\n/proc/999/environ\r\n"), { edges: [[4000, 4001], [4001, 4002]], seeds: [4002] });
  assert.deepEqual(readMsys(""), { edges: [], seeds: [] });
  const mark = "0123456789abcdef";
  const go = async (ps, { up = [], kill = 1 } = {}) => { const asked = []; const gone = await winStop({ pid: 4000, mark, since: 1_000_000, bash: "C:\\Git\\bin\\bash.exe", isAlive: (p) => up.includes(p), run: async (f, a, o = {}) => { asked.push([f.split(/[\\/]/).pop(), a, o.input]); return /bash/.test(f) ? { code: 0, out: "100 1 4000\n101 100 4001\nM\n/proc/101/environ\n" } : /taskkill/.test(f) ? { code: kill, out: "" } : { code: 0, out: ps }; } }); return { gone, asked }; };
  const ok = await go('{"gone":true,"left":[],"ended":3}');
  assert.equal(ok.gone, true);
  const told = JSON.parse(ok.asked[1][2]);
  assert.deepEqual([told.root, told.seeds, told.edges, told.self, told.since], [4000, [4001], [[4000, 4001]], process.pid, 999_000]);
  assert.ok(ok.asked[0][1].at(-1).startsWith(MSYS_LIST) && ok.asked[0][1].at(-1).includes("GOFARTHER_CODER_TASK=" + mark));
  assert.equal((await go('{"gone":false,"left":[4001],"ended":1}')).gone, false, "something is left: not stopped");
  assert.equal((await go("", { up: [4000], kill: 1 })).gone, false, "PowerShell and taskkill both failed: not stopped");
  assert.equal((await go("")).gone, true, "PowerShell said nothing, and none of them runs");
  assert.ok(Buffer.from(WIN_STOP_SCRIPT, "utf16le").toString("base64").length < 25_000, "fits Windows' command line");
});

test("FC18 stop_job's hooks see task_id alone, and a hook's own input still reaches the tool; FC19 a parameter stop_job doesn't have is refused", () => {
  assert.deepEqual(hookToolInput("stop_job", { job: "job1" }), { task_id: "job1" });
  assert.deepEqual(toolInputFromHook("stop_job", { task_id: "job2" }), { job: "job2" });
  assert.match(checkStopJobInput({ task_id: "x", force: true }).error, /^error: InputValidationError: stop_job failed due to the following issue:\nAn unexpected parameter `force` was provided/);
  for (const k of ["task_id", "shell_id", "job"]) assert.deepEqual(checkStopJobInput({ [k]: " a " }), { args: { job: "a" } });
});

test("FC22 a deny or ask rule by Coder's own name for a file tool holds, lsp's and the others'; an allow rule and any other text stay as written", () => {
  for (const [own, cc] of [["lsp", "LSP"], ["read", "Read"], ["write", "Write"], ["edit", "Edit"], ["grep", "Grep"], ["glob", "Glob"], ["notebook_edit", "NotebookEdit"]]) {
    assert.equal(ruleByCcName("deny", own), cc); assert.equal(ruleByCcName("ask", own + "(*)"), cc); assert.equal(ruleByCcName("allow", own), own);
    assert.equal(fileToolDecision(own, "/p/a", { root: "/p", rules: { deny: [own] } }).verdict, "deny", own);
    assert.equal(fileToolDecision(own, "/p/a", { root: "/p", rules: { ask: [own] } }).verdict, "ask", own);
    assert.equal(fileToolDecision(own, "/p/a", { root: "/p", rules: {} }).verdict, "", own);
  }
  for (const r of ["LSP", "Read(./x)", "nothing", "Bash(ls)"]) assert.equal(ruleByCcName("deny", r), r);
});

test("FC7 lsp asks about a file outside the folder as read does, in read's words, and about a network path before anything looks it up", () => {
  assert.ok(A.OUTSIDE_TOOLS.has("lsp"));
  assert.equal(A.outsideWhy("lsp", "/x/a.ts"), "Coder wants to read /x/a.ts, which is outside the working folders.");
  assert.equal(A.networkPathOf("lsp", { filePath: "//srv/share/a.ts" }), "//srv/share/a.ts");
  assert.equal(A.outsideReadAllowed({ allow: ["LSP"] }, "lsp", "/x/a.ts"), true);
  assert.equal(A.outsideReadAllowed({ allow: ["Grep"] }, "lsp", "/x/a.ts"), false);
});
test("FC23 what has a session of its own is told from what a shell left with &; a stop is told when the shell began and ended, and never uses its number after that", async () => {
  // 101 is a setsid'd program (its session's first process runs), 102 what it started, 103 one left with & (the shell, 90, has ended).
  const list = "101 1 4001 101\n102 101 4002 101\n103 1 4003 90\nM\n/proc/101/environ\n/proc/102/environ\n/proc/103/environ\n";
  assert.deepEqual(readMsys(list).seeds, [4001, 4002, 4003]);
  assert.deepEqual(readMsys(list, { spare: true }).seeds, [4003]);
  const asked = [], calls = async (o) => { asked.length = 0; return winStop({ pid: 4000, mark: "0123456789abcdef", bash: "bash.exe", isAlive: (p) => p === 4000, run: async (f, a, x = {}) => { asked.push([f.split(/[\\/]/).pop(), a, x.input]); return { code: 1, out: "" }; }, ...o }); };
  assert.equal(await calls({ since: 5000, by: 5100, until: 9000 }), true, "the number runs, but it is another program's");
  assert.ok(!asked.some(([f]) => f === "taskkill"), "never ended by its number once the shell has");
  const told = JSON.parse(asked[1][2]); assert.deepEqual([told.since, told.by, told.until], [4000, 6100, 9000]);
  assert.equal(await calls({ since: 5000, by: 5100 }), false, "the shell runs: ended by its number, and it didn't end");
  assert.ok(asked.some(([f]) => f === "taskkill"));
  const line = winEndLine(["0123456789abcdef", "bad"], "deadbeef");
  assert.ok(line.includes("GOFARTHER_CODER_TASK=0123456789abcdef") && !line.includes("bad ") && /TASK=deadbeef\[0-9a-f\]\{8\}\$/.test(line) && /sid/.test(line));
  assert.equal(winEndLine([], ""), ""); assert.ok(winEndLine(Array.from({ length: 300 }, () => "0123456789abcdef"), "deadbeef").length < 7000, "whole on Git Bash's command line");
  if (!win) assert.equal(spawnSync("bash", ["-n", "-c", line]).status, 0);
});
test("FC23 as Coder closes on Windows every command that runs is told to Git Bash by its mark, and its tree is ended before Coder's process is", () => {
  const did = [], o = { marked: (...a) => did.push(["marks", ...a]), run: (f, a, x) => did.push([f, a, x.timeout]) };
  assert.equal(winEndAll({ pids: [4000, 4000, 5000, 4, 0, undefined], marks: ["0123456789abcdef"], prefix: "deadbeef", bash: "bash.exe" }, o), 2);
  assert.deepEqual(did, [["marks", ["0123456789abcdef"], "bash.exe", "deadbeef"], ["taskkill", ["/pid", "4000", "/pid", "5000", "/T", "/F"], 3000]]);
  did.length = 0; assert.equal(winEndAll({ pids: [], marks: [] }, o), 0); assert.equal(did.length, 1, "no taskkill for nothing");
  winEndAll({ pids: Array.from({ length: 250 }, (_, i) => 5000 + i) }, o); assert.equal(did.filter((x) => x[0] === "taskkill").length, 3);
  assert.equal(winEndAll({ pids: [4000] }, { marked() {}, run() { throw new Error("no taskkill"); } }), 1);
});
test("FC23 on Windows the app asks its runner to end by closing its channel, ends its tree only if it is still there, and can wait for it", async () => {
  const { killTree } = createRequire(import.meta.url)("../desktop/local.js");
  const make = () => Object.assign(new EventEmitter(), { pid: 4242, connected: true, exitCode: null, signalCode: null, closed: 0, disconnect() { this.closed++; this.connected = false; } });
  const ran = [], run = (f, a) => ran.push([f, ...a]);
  const good = make(); killTree(good, "win32", run, 60); assert.equal(good.closed, 1); assert.deepEqual(ran, [], "asked first");
  good.exitCode = 0; await wait(120); assert.deepEqual(ran, [], "it ended: its number is not used again");
  const stuck = make(); killTree(stuck, "win32", run, 60); await wait(120); assert.deepEqual(ran, [["taskkill", "/pid", "4242", "/T", "/F"]]);
  ran.length = 0; const cut = make(); cut.connected = false; killTree(cut, "win32", run, 60); assert.equal(ran.length, 1, "no channel: at once");
  const main = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
  assert.match(main, /process\.platform === "win32" && !byeSent && localRun && localRun\.running\(\)\.length \? localRun\.stopAll\(\)/);
  assert.match(main, /local:stop", allowed\(\(o\) => loc\(\)\.stopAndWait/);
});
