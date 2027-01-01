// THE BASH TOOL ON YOUR OWN COMPUTER (2026-12-04): what a local chat's commands still did the cloud's way, and the cloud
// words left in what Coder is told there. Real processes, real git in temp folders, the real runner with a scripted model.
//  BL1 no time limit on a background command; BL2 the git snapshot at the start; BL3 background commands end when the app
//  quits (the runner ends its children's process groups); BL4 the switch that drops the git instructions drops the commit
//  and pull request steps too; BL5 the commit credit line and the `attribution` setting; BL6 Ctrl+B; BL7 low memory on a Mac;
//  BL8 hooks get the real stderr; BL9 where "don't ask again" rules are saved; BL10 the wording; BL11 a scratch folder per
//  chat; BL12 a write in .git asks first; BL13 a personal workflow is read back.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync, fork } from "node:child_process";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import * as S from "../container/server.mjs";
import { localSystem, localTools, localTool, localGitRecipes, localHelperText, LOCAL_BROWSER_OFF, CODER_TOOLS, CODER_SYSTEM, LOCAL_GIT_RECIPES } from "../container/coder-agent.mjs";
import { AGENT_TYPES, SEND_MESSAGE_TOOL, WORKFLOW_TOOL } from "../container/coder-agents.mjs";
import { scratchFrom } from "../container/coder-tools.mjs";
// (The end-of-turn next-message suggestion is its own model call, on unless CODER_ENABLE_PROMPT_SUGGESTION is "false": the stub answers it
//  apart, so it never takes a scripted step. 2026-12-18.)
const isSuggestReq = (req) => { const m = req && Array.isArray(req.messages) ? req.messages[req.messages.length - 1] : null; return !!(m && typeof m.content === "string" && m.content.startsWith("(Note from Coder's app, not the owner: do not answer or use any tool. Write only the message the owner")); };

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const PAGE = readFileSync(join(here, "..", "public", "coder.js"), "utf8");
const ROUTES = readFileSync(join(here, "..", "src", "coder-routes.mjs"), "utf8");

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const waitFor = async (f, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await f()) return true; await sleep(50); } return false; };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === "EPERM"); } };
const groupAlive = (pid) => { try { process.kill(-pid, 0); return true; } catch (e) { return !!(e && e.code === "EPERM"); } };
const git = (cwd, ...args) => spawnSync("git", ["-c", "user.name=Ana", "-c", "user.email=ana@example.com", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" });

/** A person's computer in a temp folder: a home, and a project that is a git checkout with one commit. */
function computer({ settings = null, gitRepo = true } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "bl1204-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true });
  mkdirSync(proj, { recursive: true });
  if (settings) writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify(settings));
  writeFileSync(join(proj, "a.txt"), "one\n");
  if (gitRepo) { git(proj, "init", "-q", "-b", "trunk"); git(proj, "add", "a.txt"); git(proj, "commit", "-q", "-m", "First commit of the shop"); }
  return { top, home, proj, done: () => rmSync(top, { recursive: true, force: true }) };
}
const baseEnv = (more = {}) => ({ PATH: process.env.PATH, HOME: "/wrong/home", SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false", ...more });
async function runner(c, steps, more = {}, env = {}) {
  const sent = [];
  let i = 0;
  const send = async (req) => { if (isSuggestReq(req)) return say("NONE"); if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}'); sent.push(JSON.stringify(req)); const s = steps[Math.min(i++, steps.length - 1)]; return typeof s === "function" ? s() : s; };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: {}, env: baseEnv(env), platform: "linux", ...more });
  return { r, sent };
}
async function turn(r, body, { until = (st) => st && st.result, each = null } = {}) {
  const project = body.project;
  const t = await r.call("POST", "/turn", { messages: [], rules: { allow: [] }, mode: "bypassPermissions", allowBypass: true, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  for (let k = 0; k < 600 && !until(st); k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; if (each) await each(st); await sleep(25); }
  return st;
}
const firstReq = (sent) => JSON.parse(sent[0]);
const toolOf = (req, name) => (req.tools || []).find((t) => t && t.function && t.function.name === name);
const textOf = (req) => JSON.stringify(req.messages);

// ── BL1 ──────────────────────────────────────────────────────────────────────
test("BL1 a background command has no time limit in a local chat, and Coder is told so", async () => {
  const c = computer();
  const { r, sent } = await runner(c, [callTool("bash", { command: "sleep 120", run_in_background: true, timeout: 2000 }), say("Started.")]);
  try {
    const st = await turn(r, { project: "local-bl1", text: "start the server" });
    assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(0, 500));
    const job = [...S.JOBS.values()].find((j) => j.project === "local-bl1" && !j.end);
    assert.ok(job, "the command is kept on the list");
    assert.equal(job.deadline, Infinity, "no deadline (the cloud's was 30 minutes; a `timeout` of 2 seconds was asked here)");
    // (A month later it is still running: the every-few-seconds look never stops it for time.)
    S.checkJobs(Date.now() + 30 * 24 * 3600 * 1000);
    assert.equal(job.end, null); assert.equal(job.stopping, "");
    assert.ok(groupAlive(job.pid), "its process group is alive");
    assert.equal(JSON.parse(JSON.stringify(S.jobsOf("local-bl1")))[0].deadline, null, "the page is given no deadline");
    // What Coder was told: bash's own text and the instructions.
    const req = firstReq(sent), bash = toolOf(req, "bash"), all = textOf(req);
    assert.equal(/30 minutes|7200000|2 hours/.test(bash.function.description), false, bash.function.description.slice(0, 200));
    assert.match(bash.function.description, /until it ends or is stopped \(on the owner's computer it has no time limit/);
    assert.match(bash.function.parameters.properties.timeout.description, /Not used with run_in_background: a background command has no time limit here/);
    assert.equal(all.includes("reach their time limit (30 minutes"), false);
    assert.ok(all.includes("on the owner's computer a background command has no time limit"));
    // (Ended with the runner: BL3 tries the real quit.)
    assert.ok(r.endCommands() >= 1);
    assert.ok(await waitFor(() => !groupAlive(job.pid)), "ended with the runner");
  } finally { r.endCommands(); await r.close(); c.done(); }
  // (The cloud's rule is as it was: 30 minutes, 2 hours at most.)
  const cloud = S.bashTimeouts({}, {});
  assert.equal(cloud.bgDefaultMs, 30 * 60 * 1000); assert.equal(cloud.bgMaxMs, 2 * 60 * 60 * 1000);
  assert.match(toolOf({ tools: CODER_TOOLS }, "bash").function.description, /reaches its time limit: 30 minutes/);
});

// ── BL2 ──────────────────────────────────────────────────────────────────────
test("BL2 the git snapshot at the start of a local chat: the branch, the status and the recent commits, from the person's own git", async () => {
  const c = computer();
  writeFileSync(join(c.proj, "a.txt"), "one\ntwo\n");
  writeFileSync(join(c.proj, "new file.txt"), "x\n");
  const snap = await S.localGitSnapshot(c.proj, process.env);
  assert.match(snap, /^GIT STATUS \(a snapshot taken at the start/);
  assert.match(snap, /Current branch: trunk\n/);
  assert.match(snap, /Status:\n M a\.txt\n\?\? "?new file\.txt"?\n/);
  assert.match(snap, /Recent commits:\n[0-9a-f]{7,} First commit of the shop\n/);
  // (Nothing of the person's is changed by looking: no lock file, the index as it was.)
  assert.equal(existsSync(join(c.proj, ".git", "index.lock")), false);
  const { r, sent } = await runner(c, [say("Hello.")]);
  try {
    await turn(r, { project: "local-bl2", text: "hi" });
    const all = textOf(firstReq(sent));
    assert.ok(all.includes("GIT STATUS (a snapshot taken at the start"), "the snapshot is in what Coder reads");
    assert.ok(all.includes("Current branch: trunk") && all.includes(" M a.txt") && all.includes("First commit of the shop"));
  } finally { await r.close(); c.done(); }
  // Not a git folder: no snapshot, and no error.
  const plain = computer({ gitRepo: false });
  try {
    assert.equal(await S.localGitSnapshot(plain.proj, process.env), "");
    const x = await runner(plain, [say("Hello.")]);
    await turn(x.r, { project: "local-bl2b", text: "hi" });
    assert.equal(textOf(firstReq(x.sent)).includes("GIT STATUS"), false);
    await x.r.close();
  } finally { plain.done(); }
  // git missing from the PATH: the same.
  assert.equal(await S.localGitSnapshot(c.top, { PATH: "/nonexistent" }), "");
});

// ── BL3 ──────────────────────────────────────────────────────────────────────
/** The runner in its own process, as the desktop app starts it; a turn starts `sleep` in the background and names its pid. */
async function childRunner(c, { scratch = "", steps = null } = {}) {
  const child = fork(join(here, "fixtures", "bash-local-runner.mjs"), [], { cwd: c.proj, detached: true, stdio: ["ignore", "pipe", "pipe", "ipc"], env: { ...process.env, CODER_LOCAL_RUNNER: "", ...(scratch ? { CODER_SCRATCH: scratch } : {}) } });
  let log = ""; child.stdout.on("data", (d) => { log += d; }); child.stderr.on("data", (d) => { log += d; });
  const next = (type) => new Promise((ok, no) => { const on = (m) => { if (m && m.type === type) { child.off("message", on); ok(m); } }; child.on("message", on); child.once("exit", () => no(new Error("the runner ended: " + log.slice(-600)))); });
  const ready = next("ready");
  child.send({ type: "init", folder: c.proj, home: c.home, steps: steps || [callTool("bash", { command: "echo $$ > " + JSON.stringify(join(c.top, "bg.pid")) + "; exec sleep 300", run_in_background: true }), say("Started.")] });
  const rd = await ready;
  const done = next("done");
  return { child, ready: rd, turn: async (body) => { child.send({ type: "turn", body }); return done; } };
}
const pidIn = (f) => { try { return Number(readFileSync(f, "utf8").trim()) || 0; } catch { return 0; } };
const pgidOf = (pid) => Number(String(spawnSync("ps", ["-o", "pgid=", "-p", String(pid)], { encoding: "utf8" }).stdout || "").trim()) || 0;

test("BL3 background commands end when the app quits: SIGTERM, the app's own Stop, and the app going away without a word", async () => {
  const { killTree } = require("../desktop/local.js");
  for (const how of ["sigterm", "killTree", "disconnect"]) {
    const c = computer();
    const k = await childRunner(c);
    try {
      const d = await k.turn({ project: "local-bl3", text: "start it" });
      assert.equal(d.state.result.status, "done", how + ": " + JSON.stringify(d.state.events).slice(0, 400));
      assert.ok(await waitFor(() => pidIn(join(c.top, "bg.pid")) > 1), how + ": the command wrote its pid");
      const pid = pidIn(join(c.top, "bg.pid"));
      assert.ok(alive(pid), how + ": the background command runs after the answer");
      // (Why it used to live on: it is in a process group of its own, not the runner's, which is all the app killed.)
      assert.notEqual(pgidOf(pid), pgidOf(k.child.pid), how + ": its own process group");
      if (how === "sigterm") process.kill(k.child.pid, "SIGTERM");
      else if (how === "killTree") killTree(k.child, process.platform);
      else k.child.disconnect();
      assert.ok(await waitFor(() => !alive(pid)), how + ": the background command is gone");
      assert.ok(await waitFor(() => !alive(k.child.pid)), how + ": and so is the runner");
    } finally { try { process.kill(-k.child.pid, "SIGKILL"); } catch { /* gone */ } const p = pidIn(join(c.top, "bg.pid")); if (p > 1) { try { process.kill(p, "SIGKILL"); } catch { /* gone */ } } c.done(); }
  }
});

test("BL3b the app's killTree asks first (SIGTERM), then kills the group; never pid 1 or below; taskkill on Windows", async () => {
  const { killTree, KILL_GRACE_MS } = require("../desktop/local.js");
  assert.ok(KILL_GRACE_MS >= 500 && KILL_GRACE_MS <= 5000);
  // A runner that ignores SIGTERM is still ended, with its group, after the grace time.
  const stubborn = spawn("bash", ["-c", "trap '' TERM; sleep 60 & wait"], { detached: true, stdio: "ignore" });
  await sleep(200);
  assert.equal(killTree(stubborn, "linux", spawnSync, 300), true);
  await sleep(120);
  assert.ok(alive(stubborn.pid), "asked first: still there right after");
  assert.ok(await waitFor(() => !groupAlive(stubborn.pid), 4000), "then killed with its group");
  for (const pid of [1, 0, -5, undefined]) assert.equal(killTree({ pid, kill() { throw new Error("no"); } }, "linux"), false);
  const calls = [];
  killTree({ pid: 4242 }, "win32", (cmd, args) => calls.push([cmd, ...args]));
  assert.deepEqual(calls, [["taskkill", "/pid", "4242", "/T", "/F"]]);
});

test("BL3c endAllCommands ends a running foreground command's group too, and endOnExit wires every way out", async () => {
  // (A foreground command still running when the runner ends: a real one, started by the agent's own runner of commands.)
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "bl3c-")));
  const pf = join(dir, "fg.pid");
  const p = S.execIn(dir, "echo $$ > " + JSON.stringify(pf) + "; exec sleep 300", 600, { uid: null, kill: true, bgDir: dir });
  try {
    assert.ok(await waitFor(() => pidIn(pf) > 1));
    const pid = pidIn(pf);
    assert.ok(alive(pid));
    assert.ok(S.endAllCommands() >= 1);
    assert.ok(await waitFor(() => !alive(pid)), "ended");
    await p;
  } finally { rmSync(dir, { recursive: true, force: true }); }
  const on = {}, calls = [];
  const proc = { on: (ev, f) => { on[ev] = f; }, exit: (code) => calls.push("exit " + code) };
  RUN.endOnExit(() => ({ endCommands: () => calls.push("end"), close: async () => { calls.push("close"); } }), proc);
  assert.deepEqual(Object.keys(on).sort(), ["SIGHUP", "SIGINT", "SIGTERM", "disconnect", "exit"]);
  on.SIGTERM();
  assert.equal(calls[0], "end", "the commands first, before anything that could wait");
  await sleep(20);
  assert.deepEqual(calls, ["end", "close", "end", "exit 0"]);
  on.disconnect();
  assert.equal(calls.filter((x) => x === "close").length, 1, "closed once");
});

// ── BL4 ──────────────────────────────────────────────────────────────────────
test("BL4 the switch that drops the git instructions drops the snapshot AND the commit and pull request steps", async () => {
  const on = async (env, settings, projSettings) => {
    const c = computer({ settings });
    if (projSettings) { mkdirSync(join(c.proj, ".coder"), { recursive: true }); writeFileSync(join(c.proj, ".coder", "settings.json"), JSON.stringify(projSettings)); }
    const { r, sent } = await runner(c, [say("Hello.")], {}, env);
    try { await turn(r, { project: "local-bl4", text: "hi" }); return JSON.stringify(firstReq(sent)); } finally { await r.close(); c.done(); }
  };
  const usual = await on({}, null);
  assert.ok(usual.includes("COMMITTING CHANGES WITH GIT") && usual.includes("CREATING PULL REQUESTS") && usual.includes("GIT STATUS (a snapshot"));
  for (const [what, args] of [["the reference's variable in the person's environment", [{ CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: "1" }, null]], ["Coder's own name for it", [{ CODER_DISABLE_GIT_INSTRUCTIONS: "true" }, null]], ["includeGitInstructions: false in their settings", [{}, { includeGitInstructions: false }]], ["the project's settings env", [{}, null, { env: { CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: "1" } }]]]) {
    const off = await on(...args);
    assert.equal(off.includes("COMMITTING CHANGES WITH GIT"), false, what);
    assert.equal(off.includes("CREATING PULL REQUESTS"), false, what);
    assert.equal(off.includes("COMMIT CREDIT"), false, what);
    assert.equal(off.includes("GIT STATUS (a snapshot"), false, what);
    assert.ok(off.includes("GIT: the folder is the owner's own git checkout"), what + ": whose git it is stays said");
  }
  assert.equal(S.gitInstructionsOff({}, {}), false);
  assert.equal(S.gitInstructionsOff({ CODER_DISABLE_GIT_INSTRUCTIONS: "1" }), true, "a cloud chat's variable, as before");
  assert.equal(S.gitInstructionsOff({}, { settings: [{ includeGitInstructions: false }, { includeGitInstructions: true }] }), false, "the later file wins");
});

// ── BL5 ──────────────────────────────────────────────────────────────────────
test("BL5 the commit credit line and the `attribution` setting apply to a local chat's commits and pull requests", async () => {
  const link = "https://gofarther.dev/?chat=local-bl5";
  assert.deepEqual(S.localCredit(link, null), { commit: "Co-Authored-By: Coder <coder@gofarther.dev>\nCoder-Chat: " + link, pr: "Made with Coder: " + link }, "the default: Coder's own (its co-author line since 2026-12-05, credit-local-1205.test.mjs)");
  assert.deepEqual(S.localCredit("", null), { commit: "Co-Authored-By: Coder <coder@gofarther.dev>", pr: "Made with Coder." }, "no link known: none made up");
  assert.deepEqual(S.localCredit(link, S.attributionFrom({ attribution: false })), { commit: "", pr: "" });
  assert.deepEqual(S.localCredit(link, S.attributionFrom({ attribution: { commit: "", pr: "" } })), { commit: "Coder-Chat: " + link, pr: "" }, "an empty text hides the text; the chat link stays unless sessionUrl is off");
  assert.deepEqual(S.localCredit(link, S.attributionFrom({ attribution: { commit: "Made by the shop bot", pr: "PR by the shop bot", sessionUrl: false } })), { commit: "Made by the shop bot", pr: "PR by the shop bot" });
  assert.deepEqual(S.localCredit(link, S.attributionFrom({ includeCoAuthoredBy: false })), { commit: "", pr: "" });
  assert.equal(RUN.localChatUrl({ url: "https://gofarther.dev/api/coder/model" }, "local-bl5"), link);
  assert.equal(RUN.localChatUrl({ url: "http://127.0.0.1:9/api/coder/model" }, "local-bl5"), "", "only the real address");
  assert.equal(RUN.localChatUrl(null, "local-bl5"), "");
  assert.deepEqual(RUN.userTurnSettings({ attribution: { commit: "x" }, env: { A: "1" }, hooks: {} }), { attribution: { commit: "x" } });
  // The steps Coder is given end with the lines; none when there are none.
  assert.equal(localGitRecipes({ commit: "", pr: "" }), LOCAL_GIT_RECIPES);
  assert.ok(localGitRecipes({ commit: "Coder-Chat: " + link, pr: "" }).includes("COMMIT CREDIT: end every commit message you create with these lines, after a blank line, exactly as written:\nCoder-Chat: " + link + "\n\nCREDIT RULES: "));
  const req = async (settings, projSettings, body = {}) => {
    const c = computer({ settings });
    if (projSettings) { mkdirSync(join(c.proj, ".coder"), { recursive: true }); writeFileSync(join(c.proj, ".coder", "settings.json"), JSON.stringify(projSettings)); }
    const { r, sent } = await runner(c, [say("Hello.")]);
    try { await turn(r, { project: "local-bl5", text: "hi", chatUrl: link, ...body }); return firstReq(sent).messages.map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n"); } finally { await r.close(); c.done(); }
  };
  const usual = await req(null, null);
  assert.ok(usual.includes("exactly as written:\nCo-Authored-By: Coder (Grok 4.7) <coder@gofarther.dev>\nCoder-Chat: " + link), "the default commit credit, naming the model (2026-12-07)");
  assert.ok(usual.includes("exactly as written:\nMade with Coder: " + link), "the default pull request credit");
  const mine = await req({ attribution: { commit: "Made by the shop bot", pr: "" } }, null);
  assert.ok(mine.includes("exactly as written:\nMade by the shop bot\n\nCoder-Chat: " + link), "the person's own ~/.coder/settings.json text");
  assert.equal(mine.includes("PULL REQUEST CREDIT"), false, "an empty pr text: none");
  const proj = await req({ attribution: { commit: "Made by the shop bot" } }, { attribution: false });
  assert.equal(/COMMIT CREDIT|PULL REQUEST CREDIT/.test(proj), false, "the project's settings turn it off, over the person's");
  // A real commit made the way Coder is told to make one carries the line as a git trailer.
  const c = computer();
  try {
    writeFileSync(join(c.proj, "a.txt"), "one\ntwo\n");
    const { r } = await runner(c, [callTool("bash", { command: "git add a.txt && git -c user.name=Ana -c user.email=ana@example.com commit -q -m \"$(cat <<'EOF'\nAdd the second line.\n\nCoder-Chat: " + link + "\nEOF\n)\" && git status --short" }), say("Committed.")]);
    const st = await turn(r, { project: "local-bl5c", text: "commit it", chatUrl: link });
    assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(0, 500));
    assert.equal(git(c.proj, "log", "-1", "--format=%(trailers:key=Coder-Chat,valueonly)").stdout.trim(), link);
    await r.close();
  } finally { c.done(); }
});

// ── BL6 ──────────────────────────────────────────────────────────────────────
test("BL6 Ctrl+B moves the running command to the background: the page's key presses the Run in background button", () => {
  const m = /document\.addEventListener\('keydown', \(e\) => \{\n    if \(!e\.ctrlKey \|\| e\.altKey[\s\S]*?\n  \}\);\n/.exec(PAGE);
  assert.ok(m, "the key's listener");
  const body = m[0].replace(/^document\.addEventListener\('keydown', /, "return (").replace(/\);\n$/, ");");
  const press = (ev, { button = { clicked: 0, click() { this.clicked++; } }, phase = "chat", gloopy = false, hidden = false, group = false } = {}) => {
    const S0 = { phase, root: { isConnected: true, hidden, classList: { contains: (c) => c === "has-mg" && group }, querySelector: (q) => (q === "[data-bg-move]:not([disabled])" ? button : null) } };
    const e = { ctrlKey: true, altKey: false, metaKey: false, shiftKey: false, repeat: false, key: "b", target: { closest: () => null }, prevented: 0, preventDefault() { this.prevented++; }, ...ev };
    // (KEY: the letter the key types; its own test is KA4 in keyboard-access-1222.)
    new Function("S", "GLOOPY", "KEY", body)(S0, gloopy, (x) => String(x.key).toLowerCase())(e);
    return { clicked: button ? button.clicked : 0, prevented: e.prevented };
  };
  assert.deepEqual(press({}), { clicked: 1, prevented: 1 });
  assert.deepEqual(press({ key: "B" }), { clicked: 1, prevented: 1 });
  assert.deepEqual(press({}, { button: null }), { clicked: 0, prevented: 0 }, "no command running: the key is left alone");
  for (const ev of [{ ctrlKey: false }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { key: "v" }, { repeat: true }, { target: { closest: (q) => (q === ".xterm" ? {} : null) } }]) assert.deepEqual(press(ev), { clicked: 0, prevented: 0 }, JSON.stringify(Object.keys(ev)));
  // (A Mate's chat too since 2026-12-30: mate-bg-page-1230.test.mjs. Never in the one of the two that is out of sight, nor under a group.)
  assert.deepEqual(press({}, { gloopy: true }), { clicked: 1, prevented: 1 });
  for (const o of [{ hidden: true }, { gloopy: true, hidden: true }, { gloopy: true, group: true }]) assert.deepEqual(press({}, o), { clicked: 0, prevented: 0 }, JSON.stringify(o));
  assert.deepEqual(press({}, { phase: "signin" }), { clicked: 0, prevented: 0 });
  assert.ok(PAGE.includes("is told when it ends (Ctrl+B)\">Run in background</button>"), "the button says the key");
  // (The button's own path in a local chat, to the runner's /bgmove, is as it was: local-bg-wf-1203.test.mjs.)
  assert.match(PAGE, /localCall\('POST', '\/bgmove', \{ project: p\.id(, \.\.\.\(typeof b\.agent === 'string' \? \{ agent: b\.agent \} : \{\}\))? \}(?:, p\.id)?\)/);
});

// ── BL7 ──────────────────────────────────────────────────────────────────────
const VM_STAT = (free, inactive = 0, spec = 0, purge = 0) => "Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:                               " + free + ".\nPages active:                            400000.\nPages inactive:                          " + inactive + ".\nPages speculative:                       " + spec + ".\nPages throttled:                              0.\nPages wired down:                        150000.\nPages purgeable:                         " + purge + ".\n";
test("BL7 low memory on a Mac: its own figures and pressure level are read, and the Linux-only cap is skipped plainly", async () => {
  const GB = 1024 ** 3;
  const run = (text) => (file) => (file === "/usr/bin/vm_stat" ? text : null);
  assert.deepEqual(S.macMemory(run(VM_STAT(1000, 2000, 300, 200)), 16 * GB), { totalKib: 16 * 1024 * 1024, availKib: 3500 * 16 });
  assert.equal(S.macMemory(() => null, 16 * GB), null, "vm_stat missing: nothing claimed");
  assert.equal(S.macMemory(run("garbage"), 16 * GB), null);
  assert.equal(S.macPressureLevel(() => "4\n"), 4); assert.equal(S.macPressureLevel(() => "1\n"), 1); assert.equal(S.macPressureLevel(() => null), null); assert.equal(S.macPressureLevel(() => "banana"), null);
  const mac = (text) => ({ platform: "darwin", mac: () => S.macMemory(run(text), 16 * GB) });
  assert.equal(S.memAvailable("", undefined, mac(VM_STAT(1000, 2000, 300, 200))), 3500 * 16384, "the low-memory warning's figure");
  assert.equal(S.memAvailable("", undefined, { platform: "darwin", mac: () => null }), null, "unreadable: no warning, no error");
  assert.equal(S.memoryScarce(undefined, mac(VM_STAT(1000, 2000, 300, 200))).scarce, true, "56 MB of 16 GB");
  assert.equal(S.memoryScarce(undefined, mac(VM_STAT(300000, 100000))).scarce, false, "6 GB of 16 GB");
  assert.equal(S.memoryScarce(undefined, { platform: "darwin", mac: () => null }).scarce, false);
  assert.deepEqual(S.toolMemoryCgroup("shop-cap1", "4G", { platform: "darwin" }), { dir: "", bytes: 0, why: "the memory cap works on Linux only" });
  assert.equal(S.toolMemoryCgroup("shop-cap1", "off", { platform: "darwin" }).why, "off");
  // THE STOP ITSELF, with a real idle background command: the Mac's "critical" level and scarce memory end it; "warning" does not.
  const kid = spawn("sleep", ["300"], { detached: true, stdio: "ignore" });
  kid.unref();
  const old = Date.now() - 2 * 3600 * 1000;
  const job = { project: "local-bl7", id: "job1", pid: kid.pid, log: "", command: "sleep 300", desc: "", cwd: "/", at: old, mark: "", moved: false, deadline: Infinity, box: false, end: null, told: false, stopping: "", noReap: false };
  S.JOBS.set(kid.pid, job);
  try {
    const t0 = Date.now() + 60_000;
    assert.equal(S.samplePressure(t0, { platform: "darwin", macLevel: () => 2, scarce: () => ({ scarce: true }) }), false, "warning: not the trigger");
    assert.equal(job.stopping, "");
    assert.equal(S.samplePressure(t0 + 1000, { platform: "darwin", macLevel: () => 4, scarce: () => ({ scarce: true }) }), false, "asked at most every 5 seconds");
    assert.equal(S.samplePressure(t0 + S.MAC_PRESSURE_MS, { platform: "darwin", macLevel: () => 4, scarce: () => ({ scarce: false, detail: "plenty" }) }), true, "critical: each command is looked at");
    assert.equal(job.stopping, "", "but memory is not scarce: left running");
    assert.equal(S.samplePressure(t0 + 2 * S.MAC_PRESSURE_MS, { platform: "darwin", macLevel: () => 4, scarce: () => ({ scarce: true, detail: "test" }) }), true);
    assert.equal(job.stopping, "memory", "critical and scarce, the chat idle for hours: stopped");
    assert.ok(await waitFor(() => !alive(kid.pid)), "the real process is ended");
  } finally { S.JOBS.delete(kid.pid); try { process.kill(-kid.pid, "SIGKILL"); } catch { /* gone */ } }
});

// ── BL8 ──────────────────────────────────────────────────────────────────────
test("BL8 a PostToolUse hook gets the command's real stderr, and Coder still reads one stream in order", async () => {
  const c = computer({ settings: { hooks: { PostToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "cat > \"$HOME/post.json\"" }] }], PostToolUseFailure: [{ matcher: "Bash", hooks: [{ type: "command", command: "cat > \"$HOME/fail.json\"" }] }] } } });
  const { r, sent } = await runner(c, [callTool("bash", { command: "echo first; echo 'oops: no such thing' >&2; echo last" }, "c1"), callTool("bash", { command: "echo before; echo 'fatal: broke' >&2; exit 3" }, "c2"), say("Done.")]);
  try {
    const st = await turn(r, { project: "local-bl8", text: "run them" });
    assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(0, 500));
    assert.ok(await waitFor(() => existsSync(join(c.home, "post.json")) && existsSync(join(c.home, "fail.json"))), "both hooks ran");
    const post = JSON.parse(readFileSync(join(c.home, "post.json"), "utf8"));
    assert.equal(post.tool_response.stderr, "oops: no such thing\n", "its errors, apart");
    for (const w of ["first", "oops: no such thing", "last"]) assert.ok(post.tool_response.stdout.includes(w), w);
    const fail = JSON.parse(readFileSync(join(c.home, "fail.json"), "utf8"));
    assert.equal(JSON.stringify(fail).includes("fatal: broke"), true);
    // What Coder itself read: both streams as one, nothing lost.
    const tool = JSON.parse(sent[1]).messages.filter((m) => m.role === "tool").pop();
    for (const w of ["first", "oops: no such thing", "last"]) assert.ok(String(tool.content).includes(w), w);
    // (No stray file left in the chat's output folder.)
    const out = join(r.roots.memRoot, "local-bl8.out");
    assert.deepEqual(existsSync(out) ? require("node:fs").readdirSync(out).filter((n) => n.startsWith("err-")) : [], []);
  } finally { await r.close(); c.done(); }
  // With no such hook, nothing is added to the command: the plain one stream, as before.
  const src = readFileSync(join(here, "..", "container", "coder-agent.mjs"), "utf8");
  assert.match(src, /isLocal && !inBg && !c\.monitor && !c\.ps && wantsErr\(\) \? \{ errTo: true \} : \{\}/);
  const srv = readFileSync(join(here, "..", "container", "server.mjs"), "utf8");
  assert.match(srv, /if \(errTo === true && LOCAL && !tool && !hook && !ps && !inBg && !monitor\)/);
});

// ── BL9 ──────────────────────────────────────────────────────────────────────
test("BL9 \"Yes, and don't ask again\" in a local chat: the rule is saved for the chat's folder on this computer, and comes back with each message", async () => {
  // The runner tells the page which rules the turn added; the page saves each to the account, named by the chat (the turn's
  // own chat, `run.id`, since the page follows a local turn whether or not its chat is on screen: ltEnd0; each one after
  // the other, saveLocalRule, since the same day's code check).
  assert.match(PAGE, /result\.rulesAdded\.filter\(\(x\) => typeof x === 'string'\)\.slice\(0, 20\)\) saveRuleOf\(run\.id, rule\);/); // (saveRuleOf since 2026-12-15: a scheduled run's rule goes to its task, sched-1215; any other chat's to saveLocalRule)
  assert.match(PAGE, /ruleChain = ruleChain\.then\(\(\) => call\('\/permissions', \{ method: 'POST', body: JSON\.stringify\(\{ chat, kind, add: rule \}\) \}\)\)/);
  // The server keeps a local chat's rules by its computer and folder, and gives the same ones to each local turn.
  assert.match(ROUTES, /if \(meta\.where !== "local" \|\| typeof meta\.folder !== "string" \|\| !meta\.folder\) return "";/);
  assert.match(ROUTES, /return "local-" \+ String\(meta\.computerId \|\| ""\)/);
  assert.match(ROUTES, /rules: await rulesOf\(bucket, uid, await rulesScope\(meta\)\)/);
  // End to end on the runner: "always" on a card adds the rule, the turn's result names it, and with it sent the next turn does not ask.
  const c = computer();
  const { r } = await runner(c, [callTool("bash", { command: "touch made-1.txt" }, "c1"), say("One."), callTool("bash", { command: "touch made-1.txt" }, "c2"), say("Two.")]);
  try {
    const answered = new Set();
    const st = await turn(r, { project: "local-bl9", text: "make it", mode: "default", allowBypass: false }, { each: async (s) => { for (const e of (s && s.events) || []) if (e.type === "permission" && e.pid && !answered.has(e.pid)) { answered.add(e.pid); await r.call("POST", "/answer", { project: "local-bl9", pid: e.pid, choice: "always" }); } } });
    assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(0, 600));
    assert.equal(answered.size, 1, "asked once");
    const added = st.result.rulesAdded || [];
    assert.ok(added.length >= 1 && added.every((x) => /^Bash\(/.test(x)), JSON.stringify(added));
    const asked2 = new Set();
    const st2 = await turn(r, { project: "local-bl9", text: "again", mode: "default", allowBypass: false, messages: st.result.messages, rules: { allow: added } }, { each: async (s) => { for (const e of (s && s.events) || []) if (e.type === "permission" && e.pid) asked2.add(e.pid); } });
    assert.ok(st2.result, "no result: " + JSON.stringify(st2.events).slice(-900));
    assert.equal(st2.result.status, "done", JSON.stringify(st2.events).slice(0, 600));
    assert.equal(asked2.size, 0, "the saved rule, sent back with the next message, lets it run without asking");
    assert.ok(existsSync(join(c.proj, "made-1.txt")));
    assert.ok(st2.events.some((e) => e.type === "result" && e.id === "c2" && e.code === 0), "and it ran");
    // (Not written into the project: the reference app writes .claude/settings.local.json; Coder keeps it on the account.)
    assert.equal(existsSync(join(c.proj, ".coder", "settings.local.json")), false);
  } finally { await r.close(); c.done(); }
});

// ── BL10 ─────────────────────────────────────────────────────────────────────
const CLOUD_WORDS = ["reaches its time limit: 30 minutes", "reach their time limit (30 minutes", "no secrets in their environment", "Never try to read secrets", "the machine's environment", "never saved to the branch", "Playwright or Chrome", "find, grep and rg", "(find, grep, rg)", "a cloud Chrome", "the machine's CODER_MAX_CONCURRENT_SUBAGENTS", "runs in the chat's sandbox", "kept on their account", "is not kept and is not in other chats", "a copy is kept on this machine"];
test("BL10 no cloud wording in what a local chat's Coder is told: its instructions and every tool's text", async () => {
  const c = computer();
  const { r, sent } = await runner(c, [say("Hello.")]);
  try {
    await turn(r, { project: "local-bl10", text: "hi" });
    const req = firstReq(sent), whole = JSON.stringify(req);
    for (const w of CLOUD_WORDS) assert.equal(whole.includes(w), false, w);
    assert.ok(whole.includes("Commands run in the owner's own environment (their PATH, tools and logins)"));
    assert.ok(whole.includes("rg when the owner has it installed"));
    assert.ok(whole.includes("take a screenshot with your browser tools, or with a tool the project already has"));
    assert.equal(whole.includes("- Stay inside the project folder."), false);
  } finally { await r.close(); c.done(); }
  // Every tool Coder can have, said for the computer; the cloud's own texts are as they were (they still compile and read the same).
  const local = localTools(CODER_TOOLS), names = local.map((t) => t.function.name);
  for (const n of LOCAL_BROWSER_OFF) { assert.equal(names.includes(n), false, n + ": the Browser pane's size follows the window, and the person uses the pane itself"); assert.ok(CODER_TOOLS.some((t) => t.function.name === n)); }
  const allLocal = JSON.stringify([...local, localTool(SEND_MESSAGE_TOOL), localTool(WORKFLOW_TOOL)]);
  for (const w of CLOUD_WORDS) assert.equal(allLocal.includes(w), false, w);
  assert.ok(allLocal.includes("the Browser pane of the desktop app, beside this chat: its tabs"));
  // (tabs_create_mcp is on in local chats since 2026-12-17: the pane has tabs. browser-tabs-1217.)
  assert.ok(names.includes("tabs_create_mcp"));
  assert.equal(/resize_window/.test(JSON.stringify(local.find((t) => t.function.name === "browser_batch").function.description)), false);
  assert.ok(allLocal.includes("Save as personal command (~/.coder/workflows/<name>.js on this computer, in every project, visible only to them)"));
  assert.ok(allLocal.includes("The script runs on its own, not with your tools."));
  const cloud = JSON.stringify([...CODER_TOOLS, SEND_MESSAGE_TOOL, WORKFLOW_TOOL]) + CODER_SYSTEM + AGENT_TYPES["coder-guide"].note;
  for (const w of ["reaches its time limit: 30 minutes", "no secrets in their environment", "Never try to read secrets", "a cloud Chrome", "kept on their account", "a copy is kept on this machine"]) assert.ok(cloud.includes(w), "the cloud's text is unchanged: " + w);
  assert.equal(localTool(CODER_TOOLS.find((t) => t.function.name === "write")), CODER_TOOLS.find((t) => t.function.name === "write"), "a tool with nothing to change is left as it is");
  // A helper of a local chat: its guide note without the cloud machine's copy.
  assert.equal(localHelperText("x " + AGENT_TYPES["coder-guide"].note).includes("a copy is kept on this machine"), false);
  assert.ok(localHelperText(AGENT_TYPES["coder-guide"].note).includes("Read Coder's guide first with web_fetch on "));
  // Coder's own names only in what the AI is told.
  const told = localSystem(CODER_SYSTEM, { folder: "/Users/ana/shop", platform: "darwin", os: "macOS", shell: "/bin/zsh", git: true, credit: { commit: "Coder-Chat: https://gofarther.dev/?chat=local-x", pr: "Made with Coder." } }) + allLocal;
  assert.equal(/Claude Code|Anthropic/.test(told), false);
});

test("BL10b the / menu's lines in a local chat say what is true on your computer; a cloud chat's lines are as they were", () => {
  const m = /const SLASH_LOCAL = (\{[^\n]+\});\n/.exec(PAGE);
  assert.ok(m);
  const local = new Function("return " + m[1])();
  assert.deepEqual(Object.keys(local).sort(), ["/design-sync", "/doctor", "/review", "/security-review", "/security-scan", "/status", "/team-onboarding"]);
  // (/permissions: one line everywhere since 2026-12-06, Manual or Plan; typed-cmds-1206.)
  assert.equal(local["/status"], "Show the model, account, folder and instruction files loaded");
  for (const v of Object.values(local)) assert.equal(/repository|this branch|Auto or Plan|as a link|Claude|Anthropic/.test(v), false, v);
  const row = /const slashLocal = (\(row\) => [^\n]+);\n/.exec(PAGE);
  assert.ok(row);
  const lineFor = (where) => new Function("S", "SLASH_LOCAL", "DESKTOP_LOCAL", "return " + row[1])({ project: where ? { where } : null, phase: "chat" }, local, null);
  assert.deepEqual(lineFor("local")(["/status", "x", []]), ["/status", "Show the model, account, folder and instruction files loaded", []]);
  assert.deepEqual(lineFor("local")(["/model", "Set the AI model for this chat"]), ["/model", "Set the AI model for this chat"]);
  assert.deepEqual(lineFor("")(["/status", "x"]), ["/status", "x"], "no chat open, or a cloud chat: as it was");
  assert.match(PAGE, /\(other \|\| \[\]\)\.some\(hit\)\)\.map\(slashLocal\);/);
  // (The old Commands side list, showCommands, was unused and left on 2026-12-13; the /help window draws the same lines.)
  assert.match(PAGE, /const rows = slashPool\(\)\.map\(slashLocal\)\.map\(/);
  assert.equal(PAGE.includes("Auto or Plan"), false, "no line says Auto or Plan any more");
  assert.equal(/Claude|Anthropic/.test(PAGE), false, "nothing of the reference app's name on the page");
});

// ── BL11 ─────────────────────────────────────────────────────────────────────
test("BL11 each local chat has its own scratch folder, and the file tools use it without asking", async () => {
  assert.equal(scratchFrom("/tmp/coder-scratch/local-abc1"), "/tmp/coder-scratch/local-abc1");
  for (const bad of [undefined, "", "/tmp/coder-scratch", "/tmp/coder-scratch/../etc", "/etc/passwd", "/tmp/coder-scratch/A B", "/tmp/coder-scratch/a/b", "/home/x"]) assert.equal(scratchFrom(bad), "/tmp/coder-scratch", String(bad));
  const { scratchFor } = require("../desktop/local.js");
  assert.equal(scratchFor("local-abc1", "darwin"), "/tmp/coder-scratch/local-abc1");
  assert.equal(scratchFor("local-abc1", "win32"), "", "Windows has no /tmp: left as it is");
  assert.equal(scratchFor("../x", "linux"), "");
  assert.notEqual(scratchFor("local-abc1", "linux"), scratchFor("local-abc2", "linux"), "two chats, two folders");
  assert.match(readFileSync(join(here, "..", "desktop", "local.js"), "utf8"), /CODER_LOCAL_RUNNER: "1", \.\.\.\(scratchFor\(chat, platform\) \? \{ CODER_SCRATCH: scratchFor\(chat, platform\) \} : \{\}\)/);
  // The real runner, started with the chat's folder as the desktop app names it: told to Coder, made, and written to by the write tool.
  const chat = "local-bl11" + Math.random().toString(36).slice(2, 8), scratch = "/tmp/coder-scratch/" + chat;
  const c = computer();
  const k = await childRunner(c, { scratch, steps: [callTool("write", { path: scratch + "/notes/plan.txt", content: "kept apart\n" }), callTool("bash", { command: "ls " + scratch + "/notes" }, "c2"), say("Written.")] });
  try {
    assert.equal(k.ready.scratch, scratch);
    const d = await k.turn({ project: chat, text: "note it", mode: "default", allowBypass: false });
    assert.ok(d.state.result, "no result: " + JSON.stringify(d.state.events).slice(-900));
    assert.equal(d.state.result.status, "done", JSON.stringify(d.state.events).slice(0, 600));
    assert.equal(d.state.events.some((e) => e.type === "permission"), false, "no card for a file in the chat's own scratch folder");
    assert.equal(readFileSync(scratch + "/notes/plan.txt", "utf8"), "kept apart\n");
    assert.ok(d.sent[0].includes("Scratchpad directory: " + scratch + " "), "Coder is told this chat's folder");
    assert.ok(d.sent[0].includes("it is chat-specific"), "and that is now true");
    assert.ok(d.state.events.some((e) => e.type === "result" && e.id === "c2" && String(e.output).includes("plan.txt")), "a command lists it, with no card either");
  } finally { try { process.kill(-k.child.pid, "SIGKILL"); } catch { /* gone */ } rmSync(scratch, { recursive: true, force: true }); c.done(); }
});

// ── BL12 ─────────────────────────────────────────────────────────────────────
test("BL12 a write in the project's .git folder asks first in a local chat, then writes; No leaves it alone", async () => {
  for (const choice of ["yes", "no"]) {
    const c = computer();
    const { r } = await runner(c, [callTool("write", { path: ".git/info/coder-note.txt", content: "mine\n" }), say("Done.")]);
    try {
      const cards = [];
      const st = await turn(r, { project: "local-bl12", text: "write it", mode: "default", allowBypass: false }, { each: async (s) => { for (const e of (s && s.events) || []) if (e.type === "permission" && e.pid && !cards.some((x) => x.pid === e.pid)) { cards.push(e); await r.call("POST", "/answer", { project: "local-bl12", pid: e.pid, choice }); } } });
      assert.equal(st.result.status, "done", JSON.stringify(st.events).slice(0, 600));
      assert.equal(cards.length, 1, choice + ": one card (it was refused outright before: \"the .git folder is off limits\")");
      assert.equal(JSON.stringify(st.events).includes("off limits"), false, choice);
      assert.equal(existsSync(join(c.proj, ".git", "info", "coder-note.txt")), choice === "yes", choice);
      if (choice === "yes") assert.equal(readFileSync(join(c.proj, ".git", "info", "coder-note.txt"), "utf8"), "mine\n");
    } finally { await r.close(); c.done(); }
  }
  // The cloud's tools still never write there (no CODER_LOCAL in their environment).
  const tools = readFileSync(join(here, "..", "container", "coder-tools.mjs"), "utf8");
  assert.match(tools, /const LOCAL_CHAT = process\.env\.CODER_LOCAL === "1";/);
  assert.match(tools, /const gitShut = gitGuard && !LOCAL_CHAT;/);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "bl12-")));
  try {
    mkdirSync(join(dir, ".git"));
    const run = (env) => spawnSync(process.execPath, ["--no-warnings", join(here, "..", "container", "coder-tools.mjs"), Buffer.from(JSON.stringify({ tool: "write", args: { path: ".git/x.txt", content: "x" } })).toString("base64")], { cwd: dir, encoding: "utf8", env: { PATH: process.env.PATH, HOME: dir, ...env } });
    assert.match(run({}).stdout, /the \.git folder is off limits/);
    assert.equal(existsSync(join(dir, ".git", "x.txt")), false);
    assert.equal(/off limits/.test(run({ CODER_LOCAL: "1" }).stdout), false);
    assert.equal(readFileSync(join(dir, ".git", "x.txt"), "utf8"), "x");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ── BL13 ─────────────────────────────────────────────────────────────────────
test("BL13 a workflow saved as \"personal\" in a local chat is read back: its /name is offered and found in the next message", async () => {
  const c = computer();
  const script = "export const meta = { name: 'tidy-shop', description: 'Tidy the shop' };\nreturn 'tidied';\n";
  mkdirSync(join(c.home, ".coder", "workflows"), { recursive: true });
  writeFileSync(join(c.home, ".coder", "workflows", "tidy-shop.js"), script);
  writeFileSync(join(c.home, ".coder", "workflows", "not a name.js"), script);
  writeFileSync(join(c.home, ".coder", "workflows", "notes.txt"), "x");
  assert.deepEqual(RUN.personalWorkflowsOf(c.home), { "tidy-shop": script });
  assert.deepEqual(RUN.personalWorkflowsOf(""), {});
  assert.deepEqual(RUN.personalWorkflowsOf(join(c.top, "nowhere")), {});
  const { r } = await runner(c, [say("Hello.")]);
  try {
    const st = await turn(r, { project: "local-bl13", text: "hi" });
    const list = st.events.find((e) => e.type === "workflows");
    assert.ok(list && list.list.includes("tidy-shop"), "in the / list: " + JSON.stringify(list));
  } finally { await r.close(); c.done(); }
});
