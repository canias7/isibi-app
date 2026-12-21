// THE LIVE TEST OF 2026-12-04, THE AGENT'S SIDE (docs/owner-notes.md, same date). Each case runs the real local runner
// (container/coder-local.mjs) with a scripted model; no real model is called.
//  LA1 a computer with no language server: no yellow warning after an edit, and the lsp tool says plainly what to install
//  LA2 a computer WITH one: the problems it reports after an edit still reach the chat and the model
//  LA3 sleep: refused where Claude Code 2.1.336 refused it until 2026-12-20; now it runs and moves at its timeout (2.1.349)
//  LA4 the git snapshot is in a local chat's first message: a fresh runner, an old chat on a new runner, and the agent's code
//      run from ".../Go Farther/agent/<version>/" (the over-the-air folder, a space in its path)
//  LA5 Coder's own bundled skills (the / menu) name no vendor
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync, existsSync, cpSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, delimiter } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import * as RUN from "../container/coder-local.mjs";
import { sleepBlocked } from "../container/coder-bashcheck.mjs";
import { notInstalledText, noticeText } from "../container/coder-lsp.mjs";
import { RUN_SKILLS } from "../container/coder-run-skills.mjs";
import { PAGE_SKILLS } from "../container/coder-page-skills.mjs";
import { WORKFLOW_SKILLS, BATCH_LOCAL_SKILL } from "../container/coder-workflow-skills.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const CONTAINER = join(here, "..", "container");
const FAKE_LSP = join(here, "fixtures", "fake-lsp", "fake-lsp.mjs");
const HARNESS = join(here, "local-bugs-harness.mjs");

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id) => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const git = (cwd, ...args) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" });
const made = [];
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

/** A person's computer in a temp folder: a home, and a project that is a git checkout with one commit and a main branch. */
function computer({ gitRepo = true } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "la1204-")));
  made.push(top);
  const home = join(top, "home"), proj = join(top, "proj"), bin = join(top, "bin");
  for (const d of [join(home, ".coder"), proj, bin]) mkdirSync(d, { recursive: true });
  writeFileSync(join(proj, "a.txt"), "one\n");
  if (gitRepo) {
    git(proj, "init", "-q", "-b", "trunk"); git(proj, "add", "a.txt"); git(proj, "commit", "-q", "-m", "First commit of the shop");
    // (As after a clone: the remote's main branch is known.)
    git(proj, "update-ref", "refs/remotes/origin/trunk", "HEAD"); git(proj, "symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/trunk");
    git(proj, "checkout", "-q", "-b", "fix-cart");
    writeFileSync(join(proj, "a.txt"), "one\ntwo\n");
  }
  return { top, home, proj, bin };
}
/** A PATH with no language server on it, whatever this machine has installed, with `first` in front. */
const pathWithout = (first = "") => [first, ...String(process.env.PATH || "").split(delimiter).filter((d) => d && !existsSync(join(d, "typescript-language-server")) && !existsSync(join(d, "pyright-langserver")))].filter(Boolean).join(delimiter);
async function runner(c, steps, env = {}) {
  const sent = [];
  let i = 0;
  const send = async (req) => { if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}'); sent.push(JSON.stringify(req)); return steps[Math.min(i++, steps.length - 1)]; };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: { PATH: pathWithout(), HOME: "/wrong/home", SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false", ...env }, platform: "linux" });
  return { r, sent };
}
async function turn(r, body) {
  const t = await r.call("POST", "/turn", { messages: [], rules: { allow: [] }, mode: "bypassPermissions", allowBypass: true, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  for (let k = 0; k < 1200 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + body.project + "&since=0")).body; await sleep(25); }
  assert.ok(st && st.result, "the turn ended");
  return st;
}
const resultOf = (st, id) => String((st.events.find((e) => e.type === "result" && e.id === id) || {}).output ?? "");
const VENDOR = /claude|anthropic/i;

// ── LA1 ──────────────────────────────────────────────────────────────────────
test("LA1 no language server on the computer: an edit of a .js file shows no warning, and the lsp tool says plainly that none is installed and how to install one", async () => {
  const c = computer();
  const { r, sent } = await runner(c, [
    callTool("write", { path: "cart.js", content: "const total = 1;\n" }, "w1"),
    callTool("lsp", { operation: "hover", filePath: "cart.js", line: 1, character: 7 }, "l1"),
    callTool("bash", { command: "sleep 0.4; echo waited" }, "b1"),
    say("Done."),
  ]);
  try {
    const st = await turn(r, { project: "local-la1", text: "fix the cart" });
    assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(-600));
    assert.match(resultOf(st, "w1"), /created successfully/);
    const warned = st.events.filter((e) => e.type === "note" && /Language server|couldn't start/.test(String(e.text)));
    assert.deepEqual(warned, [], "no warning for a server that is simply not installed");
    assert.equal(st.events.some((e) => e.type === "diagnostics"), false);
    // The tool's own answer: the reference app's first words, then what is missing and how to get it.
    const told = resultOf(st, "l1");
    assert.equal(told, "No LSP server available for file type: .js. No language server for it is installed on this computer: its program \"typescript-language-server\" was not found on the PATH. To turn code intelligence on for these files, install it (npm install -g typescript-language-server typescript), then try again; until then use grep and read.");
    assert.equal(VENDOR.test(told), false);
    assert.equal(sent.some((s) => s.includes("couldn't start")), false, "nor is the model told of a failed start");
  } finally { r.endCommands(); await r.close(); }
  // (The words for Python; a file no server takes keeps the reference app's short answer.)
  assert.match(notInstalledText("/x/a.py"), /^No LSP server available for file type: \.py\. .*"pyright-langserver" was not found on the PATH\. .*npm install -g pyright \(or: pip install pyright\)/);
  assert.equal(notInstalledText("/x/a.rb"), "No LSP server available for file type: .rb");
  // (Elsewhere the warning's words are as they were: a server that is there and can't be run still warns in a local chat.)
  assert.match(noticeText({ name: "typescript", code: "EACCES", reason: "x" }), /^Language server "typescript" couldn't start: its program "typescript-language-server" can't be run\./);
});

// ── LA2 ──────────────────────────────────────────────────────────────────────
test("LA2 a language server IS installed: what it reports after an edit still reaches the chat and the model", async () => {
  const c = computer();
  writeFileSync(join(c.bin, "typescript-language-server"), "#!/bin/sh\nexec " + JSON.stringify(process.execPath) + " " + JSON.stringify(FAKE_LSP) + " \"$@\"\n");
  chmodSync(join(c.bin, "typescript-language-server"), 0o755);
  const { r, sent } = await runner(c, [
    callTool("write", { path: "cart.js", content: "const total = 1;\nBAD line here\n" }, "w1"),
    callTool("bash", { command: "sleep 1.5; echo waited" }, "b1"),
    callTool("bash", { command: "sleep 1.5; echo waited again" }, "b2"),
    say("Done."),
  ], { PATH: pathWithout(c.bin) });
  try {
    const st = await turn(r, { project: "local-la2", text: "fix the cart" });
    assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(-600));
    const rows = st.events.filter((e) => e.type === "diagnostics");
    assert.equal(rows.length, 1, JSON.stringify(st.events.map((e) => e.type)));
    assert.deepEqual(rows[0].files.map((f) => [f.path, f.problems.map((p) => p.message)]), [["cart.js", ["bad thing: BAD line here"]]]);
    assert.ok(sent.some((s) => s.includes("<new-diagnostics>") && s.includes("bad thing: BAD line here")), "the model is told");
    assert.equal(st.events.some((e) => e.type === "note" && /Language server/.test(String(e.text))), false);
  } finally { r.endCommands(); await r.close(); }
});

// ── LA3 ──────────────────────────────────────────────────────────────────────
test("LA3 sleep: refused from 2026-12-04 where the reference app refused it (a leading sleep of 25 seconds or more); since 2026-12-20 it runs, as in Claude Code 2.1.349, and moves to the background at its timeout", async () => {
  // Tried in Claude Code 2.1.336 on 2026-12-04, command by command, and read in its program (one rule, 25 seconds). Its
  // 2.1.349: "Changed commands with a long `sleep` to run instead of being blocked … they move to the background at their
  // timeout, or when you send a message." The old rule's reach is kept (sleepBlocked, longSleep) for that message move.
  const TAIL = ". To wait for a condition, use monitor with an until-loop (e.g. `until <check>; do sleep 2; done`). To wait for a command you started, use run_in_background: true. Do not chain shorter sleeps to work around this block.";
  assert.equal(sleepBlocked("sleep 25; echo done"), "Blocked: sleep 25 followed by: echo done" + TAIL);
  for (const ok of ["sleep 24; echo ok24", "sleep 20", "sleep 3", "sleep 5", "sleep 2", "sleep 1m; echo x", "echo a; sleep 30"]) assert.equal(sleepBlocked(ok), "", ok);
  const A = await import("../container/coder-agent.mjs");
  assert.equal(A.sleepBlockFor("sleep 25; echo done"), "");
  assert.deepEqual([A.longSleep("sleep 25; echo done"), A.longSleep("sleep 24"), A.longSleep("Start-Sleep 30", true)], [true, false, true]);
  // In a local chat, through the runner.
  const c = computer();
  const { r, sent } = await runner(c, [
    callTool("bash", { command: "sleep 25; echo done", timeout: 1500 }, "s1"),
    callTool("bash", { command: "sleep 2" }, "s2"),
    callTool("bash", { command: "sleep 1; echo done" }, "s3"),
    callTool("bash", { command: "sleep 25; echo late", run_in_background: true }, "s4"),
    say("Done."),
  ]);
  try {
    const t0 = Date.now();
    const st = await turn(r, { project: "local-la3", text: "wait a little, then say done" });
    assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(-600));
    assert.match(resultOf(st, "s1"), /^Command did not complete within its 2s timeout and was moved to the background \(ID: job1\)/, resultOf(st, "s1"));
    assert.ok(Date.now() - t0 < 20_000, "moved at its timeout, not after 25 seconds");
    assert.equal(/Blocked/.test(resultOf(st, "s2")), false, "a short lone sleep runs: " + resultOf(st, "s2"));
    assert.match(resultOf(st, "s3"), /done/);
    assert.equal(/Blocked/.test(resultOf(st, "s4")), false, "in the background: " + resultOf(st, "s4"));
    const req = JSON.parse(sent[0]), names = req.tools.map((t) => t.function.name), bash = req.tools.find((t) => t.function.name === "bash");
    // (monitor waits behind tool_search, named in the list of tools the model can fetch, as the reference app's Monitor does.)
    assert.ok(names.includes("monitor") || (names.includes("tool_search") && /\bmonitor\b/.test(JSON.stringify(req.messages))), names.join(","));
    assert.ok(bash.function.parameters.properties.run_in_background);
    assert.equal(/is refused \(shorter sleeps run\)|is stopped instead/.test(bash.function.description), false);
    assert.match(bash.function.description, /a long `sleep` too: it runs, and moves to the background at its timeout or when the owner sends a message/);
    assert.match(bash.function.description, /Don't sleep to wait on a condition: use monitor with an until-loop\./);
  } finally { r.endCommands(); await r.close(); }
});

// ── LA4 ──────────────────────────────────────────────────────────────────────
const SNAP = ["GIT STATUS (a snapshot taken at the start", "Current branch: fix-cart", "Main branch (you will usually use this for pull requests): trunk", " M a.txt", "First commit of the shop"];
test("LA4 the git snapshot (branch, main branch, status, recent commits) is in what the model receives for a local chat's first message", async () => {
  // A folder opened a moment ago (trusted just now: the desktop app starts a fresh runner for it), its first message.
  const c = computer();
  const a = await runner(c, [say("You are on fix-cart.")]);
  try {
    await turn(a.r, { project: "local-la4a", text: "what branch am I on" });
    for (const m of SNAP) assert.ok(a.sent[0].includes(JSON.stringify(m).slice(1, -1)), "in the first request: " + m);
  } finally { await a.r.close(); }
  // An old chat whose runner is new (the app was restarted): its next message has a fresh snapshot too.
  const b = await runner(c, [say("Still fix-cart.")]);
  try {
    await turn(b.r, { project: "local-la4b", text: "and now", messages: [{ role: "user", content: "hi" }, { role: "assistant", content: "Hello." }] });
    for (const m of SNAP) assert.ok(b.sent[0].includes(JSON.stringify(m).slice(1, -1)), "after a restart: " + m);
  } finally { await b.r.close(); }
});

test("LA4b the same when the agent's code runs from the over-the-air folder, \".../Go Farther/agent/<version>/\" (a space in its path)", async () => {
  const c = computer();
  const agent = join(c.top, "config", "Go Farther", "agent", "5589da327192");
  mkdirSync(dirname(agent), { recursive: true });
  cpSync(CONTAINER, agent, { recursive: true });
  assert.match(agent, / /);
  const spec = join(c.top, "spec.json");
  writeFileSync(spec, JSON.stringify({ agent, folder: c.proj, home: c.home, calls: [], text: "what branch am I on", marks: SNAP }));
  const out = await new Promise((ok, no) => {
    const p = spawn(process.execPath, [HARNESS, spec], { env: { ...process.env, PATH: pathWithout(), NODE_TEST_CONTEXT: "" }, stdio: ["ignore", "pipe", "pipe"] });
    let o = "", e = "";
    p.stdout.on("data", (d) => { o += d; }); p.stderr.on("data", (d) => { e += d; });
    const t = setTimeout(() => p.kill("SIGKILL"), 100_000);
    p.on("error", no);
    p.on("close", () => { clearTimeout(t); try { ok(JSON.parse(o.trim().split("\n").pop())); } catch { no(new Error("the harness printed no result: " + e.slice(-600) + o.slice(-300))); } });
  });
  assert.equal(out.error, "", out.error);
  assert.ok(out.result && out.result.status === "done", JSON.stringify(out.result));
  assert.ok(out.marks.length >= 1, "the model was asked");
  assert.deepEqual(out.marks[0], Object.fromEntries(SNAP.map((m) => [m, true])), "every part of the snapshot is in the first round");
});

// ── LA5 ──────────────────────────────────────────────────────────────────────
test("LA5 Coder's own bundled skills, as the / menu and the model get them, name no vendor", () => {
  // (The functional names other tools need stay, as under coder/public: test/no-vendor-name-public.test.mjs.)
  // window.claude is the pages' runtime API (a functional name); the design-sync script's path is wherever Coder is installed,
  // which on a developer's checkout can sit under that tool's worktree folder, so it is taken out before the check.
  const ALLOWED = /CODER\.md|\.coder\b|window\.claude\b|CLAUDE_CODE_\w*|CLAUDE_[A-Z_]+|claude\.ai/g;
  const INSTALL = fileURLToPath(new URL("../container/", import.meta.url));
  const all = [...RUN_SKILLS, ...PAGE_SKILLS, ...WORKFLOW_SKILLS, BATCH_LOCAL_SKILL];
  assert.ok(all.length >= 12, "the bundled skills were found");
  const hits = [];
  for (const s of all) for (const k of ["name", "description", "argHint", "body"]) {
    String(s[k] ?? "").split("\n").forEach((line, i) => { if (VENDOR.test(line.split(INSTALL).join("").replace(ALLOWED, ""))) hits.push(s.name + "." + k + ":" + (i + 1) + ": " + line.trim().slice(0, 120)); });
  }
  assert.deepEqual(hits, []);
  assert.ok(VENDOR.test("like Claude Code's".replace(ALLOWED, "")), "the check itself catches a name");
});
