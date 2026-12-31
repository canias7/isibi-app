// LOCAL BUGS FOUND BY THE TOOL CHECK, FIXED (2026-12-04). Three read-only checks of every tool in a local chat found bugs that
// only show in the installed desktop app or only on a Mac. Each test below first failed on the code as it was:
//   LB1  the space in the app's name, "Go Farther", broke every file tool (the tools script's path went into the shell
//        unquoted, and its "was I started?" check never matched a path with a space);
//   LB2  the file tools needed `node` installed on the person's computer (now the app's own runtime);
//   LB3  lsp was stopped after 1 ms in every local chat (a time limit of Infinity given to a timer);
//   LB4  publishing a page, page data, connector resources and the plugin list all said "Coder's server could not be
//        reached": the local runner was never given its way to Coder's server;
//   LB5  /mcp typed in a local chat went to the AI as words, so a project's .mcp.json servers could not be approved; /resume too;
//   LB6  send_user_file was offered and always failed (on again since 2026-12-17, working from the computer: sendfile-local-1217);
//   LB7  a helper was not told the chat is local (its `gh pr create` refused, no "THIS COMPUTER" text);
//   LB8  code that reads /proc, which a Mac does not have: the plan file with plansDirectory, and exit_worktree's check for
//        commands still running in the worktree;
//   LB9  /review and /security-review sent the literal word BASE_BRANCH;
//   LB10 a folder's CODER.md hid its CLAUDE.md and CLAUDE.local.md, and /memory did not list CODER.md.
// The runs go THROUGH THE REAL LOCAL RUNNER (container/coder-local.mjs, wired as the desktop app wires it) with a scripted model:
// test/local-bugs-harness.mjs. No model is called.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, cpSync, linkSync, copyFileSync, chmodSync, symlinkSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { shArg, ownNode, ownScript, isMain, TIMER_MAX_MS, TIMER_MAX_S } from "../container/coder-own.mjs";
import { TOOLS_CMD, TOOLS_SCRIPT, LOCAL_OFF_TOOLS } from "../container/coder-agent.mjs";
import { keeperCommand } from "../container/coder-lsp.mjs";
import { DESIGN_SYNC_RUN, PAGE_SKILL_TEXTS } from "../container/coder-page-skills.mjs";
import { busyScript, markOf, EXIT_BUSY_UNKNOWN } from "../container/coder-worktree.mjs";
import { planStore } from "../container/coder-plan-file.mjs";
import { memoryFiles } from "../container/coder-local.mjs";
import { slashTurn, LOCAL_REVIEWS, REVIEWS } from "../src/coder-routes.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONTAINER = path.join(HERE, "..", "container");
const HARNESS = path.join(HERE, "local-bugs-harness.mjs");
const src = (f) => readFileSync(path.join(HERE, "..", f), "utf8");
const made = [];
const tmp = (name) => { const d = mkdtempSync(path.join(tmpdir(), "lb-" + name + "-")); made.push(d); return realpathSync(d); };
after(() => { for (const d of made) rmSync(d, { recursive: true, force: true }); });

// THE INSTALLED APP, AS FAR AS A TEST CAN MAKE IT: the agent's code copied to ".../Go Farther/agent/" (where an over-the-air
// update puts it) and the program that runs it copied to ".../Go Farther.app/Contents/MacOS/Go Farther" (Electron's own
// program in the real app; Node here). Made once.
let installed = null;
function install() {
  if (installed) return installed;
  const base = tmp("app");
  const agent = path.join(base, "Application Support", "Go Farther", "agent");
  mkdirSync(path.dirname(agent), { recursive: true });
  cpSync(CONTAINER, agent, { recursive: true });
  const bin = path.join(base, "Go Farther.app", "Contents", "MacOS", "Go Farther");
  mkdirSync(path.dirname(bin), { recursive: true });
  try { linkSync(process.execPath, bin); } catch { copyFileSync(process.execPath, bin); }
  chmodSync(bin, 0o755);
  // (A PATH with no `node` on it: the folders of the real one that hold no node.)
  const noNode = String(process.env.PATH || "").split(path.delimiter).filter((d) => d && !existsSync(path.join(d, "node"))).join(path.delimiter);
  installed = { agent, bin, noNode };
  return installed;
}
/** One local turn through the harness, in a process of its own. `o.node`: the program; `o.env`: its environment. */
function turn(spec, { node = process.execPath, env = process.env, timeout = 110_000 } = {}) {
  const dir = tmp("spec"), file = path.join(dir, "spec.json");
  writeFileSync(file, JSON.stringify({ agent: CONTAINER, home: tmp("home"), ...spec }));
  return new Promise((ok, no) => {
    const p = spawn(node, [HARNESS, file], { env: { ...env, NODE_TEST_CONTEXT: "" }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { err += d; });
    const t = setTimeout(() => { p.kill("SIGKILL"); }, timeout);
    p.on("error", (e) => { clearTimeout(t); no(e); });
    p.on("close", () => {
      clearTimeout(t);
      let j = null; try { j = JSON.parse(out.trim().split("\n").pop()); } catch { j = null; }
      if (!j) return no(new Error("the harness printed no result: " + err.slice(-600) + out.slice(-300)));
      if (j.error) return no(new Error("the harness failed: " + j.error));
      j.stderr = err;
      j.reply = (i) => String((j.replies[i] || {}).output);
      ok(j);
    });
  });
}
const project = () => {
  const d = tmp("proj");
  writeFileSync(path.join(d, "a.txt"), "one\ntwo\nthree\n");
  writeFileSync(path.join(d, "m.py"), "def hello():\n    return 1\n\nhello()\n");
  writeFileSync(path.join(d, "n.ipynb"), JSON.stringify({ cells: [{ cell_type: "code", id: "c1", metadata: {}, source: ["x = 1"], outputs: [], execution_count: null }], metadata: {}, nbformat: 4, nbformat_minor: 5 }));
  return d;
};
const hasRg = spawnSync("rg", ["--version"]).status === 0;

// ── 1 + 2. THE SPACE IN "Go Farther", AND NO `node` ON THE COMPUTER ───────────────────────────────────────────────────────────
test("LB1+LB2 the installed app: with the agent under \".../Go Farther/agent/\", run by a program under \".../Go Farther.app/…/Go Farther\", and NO node on the PATH, read, edit, write, notebook_edit, glob, grep and web_fetch all work", async () => {
  const { agent, bin, noNode } = install();
  assert.match(agent, / /); assert.match(bin, / /);
  assert.notEqual(spawnSync("bash", ["-c", "command -v node"], { env: { ...process.env, PATH: noNode } }).status, 0, "this test's PATH has no node");
  const folder = project();
  const r = await turn({
    agent, folder, turn: { searchTools: true },
    calls: [
      { name: "read", args: { path: "a.txt" } },
      { name: "edit", args: { path: "a.txt", old_string: "two", new_string: "TWO" } },
      { name: "write", args: { path: "new.txt", content: "fresh\n" } },
      { name: "read", args: { path: "n.ipynb" } },
      { name: "notebook_edit", args: { notebook_path: "n.ipynb", cell_id: "c1", new_source: "x = 2" } },
      { name: "glob", args: { pattern: "*.txt" } },
      { name: "grep", args: { pattern: "TWO", output_mode: "content" } },
      { name: "web_fetch", args: { url: "http://127.0.0.1:__PORT__/page", prompt: "what is it" } },
    ],
  }, { node: bin, env: { ...process.env, PATH: noNode } });
  const all = r.replies.map((x) => String(x.output)).join("\n");
  // (What it said before: the path cut at the space, or no node.)
  assert.doesNotMatch(all, /Cannot find module|command not found|No such file or directory/);
  assert.match(r.reply(0), /1\tone\n\s+2\ttwo\n\s+3\tthree/);
  assert.match(r.reply(1), /a\.txt has been updated/);
  assert.equal(readFileSync(path.join(folder, "a.txt"), "utf8"), "one\nTWO\nthree\n");
  assert.match(r.reply(2), /File created successfully at: new\.txt/);
  assert.equal(readFileSync(path.join(folder, "new.txt"), "utf8"), "fresh\n");
  assert.match(r.reply(3), /Jupyter notebook, 1 cell[\s\S]*x = 1/);
  assert.match(r.reply(4), /Updated cell c1/);
  assert.equal([JSON.parse(readFileSync(path.join(folder, "n.ipynb"), "utf8")).cells[0].source].flat().join(""), "x = 2");
  if (hasRg) { assert.match(r.reply(5), /a\.txt\nnew\.txt/); assert.match(r.reply(6), /a\.txt:2:TWO/); } // Glob: oldest first (2026-12-17)
  else { assert.match(r.reply(5), /ripgrep|rg/i); assert.match(r.reply(6), /ripgrep|rg/i); }
  // (web_fetch: the tools script ran and answered. The test's own page is on this computer, which a fetch refuses, in the
  // script's own words; before the fix the answer was the shell's error.)
  assert.equal(r.reply(7), "error: that address is on a private network");
});

test("LB1 the commands themselves: both paths quoted when they hold a space, the app's own program instead of `node`, and the tools script knows it was started from a path with a space", () => {
  assert.equal(shArg("/usr/bin/node"), "/usr/bin/node");
  assert.equal(shArg("/Applications/Go Farther.app/Contents/MacOS/Go Farther"), "'/Applications/Go Farther.app/Contents/MacOS/Go Farther'");
  assert.equal(shArg("/a/it's here"), "'/a/it'\\''s here'");
  assert.equal(ownNode("/Applications/Go Farther.app/Contents/MacOS/Go Farther"), "ELECTRON_RUN_AS_NODE=1 '/Applications/Go Farther.app/Contents/MacOS/Go Farther' --no-warnings");
  assert.equal(ownScript("/x/Go Farther/agent/coder-tools.mjs", "/usr/bin/node"), "ELECTRON_RUN_AS_NODE=1 /usr/bin/node --no-warnings '/x/Go Farther/agent/coder-tools.mjs'");
  assert.equal(TOOLS_CMD, ownScript(TOOLS_SCRIPT));
  assert.ok(TOOLS_CMD.includes(shArg(process.execPath)) && !/(^|\s)node --no-warnings/.test(TOOLS_CMD));
  // Every command built from the agent's own files goes through these: none starts with a bare `node` any more.
  for (const f of ["container/coder-agent.mjs", "container/server.mjs", "container/coder-lsp.mjs", "container/coder-page-skills.mjs"]) {
    const code = src(f).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n");
    assert.doesNotMatch(code, /"(?:exec )?node --no-warnings "|node \/app\//, f);
    assert.doesNotMatch(code, /" \+ TOOLS_SCRIPT \+ "/, f);
  }
  assert.match(keeperCommand("/p q"), /^(?:CODER_LSP_IDLE_MS=3000 )?ELECTRON_RUN_AS_NODE=1 exec \S+ --no-warnings '.*coder-lspd\.mjs' '\/p q' <\/dev\/null/);
  assert.ok(keeperCommand("/p").includes(shArg(process.execPath)));
  assert.equal(DESIGN_SYNC_RUN, ownScript(path.join(CONTAINER, "coder-design-sync.mjs")));
  assert.ok(PAGE_SKILL_TEXTS["design-sync"].includes("run: " + DESIGN_SYNC_RUN + " scan") && !PAGE_SKILL_TEXTS["design-sync"].includes("/app/"));
  // isMain: the old check compared a file: URL ("%20") with the path, and never matched under "Go Farther".
  const u = "file:///x/Go%20Farther/agent/coder-tools.mjs";
  assert.equal(u === "file://" + "/x/Go Farther/agent/coder-tools.mjs", false, "the old check");
  assert.equal(isMain(u, "/x/Go Farther/agent/coder-tools.mjs"), true);
  assert.equal(isMain(u, "/x/Go Farther/agent/other.mjs"), false);
  assert.equal(isMain(u, undefined), false);
  assert.match(src("container/coder-tools.mjs"), /\nif \(isMain\(import\.meta\.url\)\) \{\n  dropOwnNodeEnv\(\);/);
  // The tools script started straight from the spaced copy answers (it printed nothing before).
  const { agent } = install();
  const ask = Buffer.from(JSON.stringify({ tool: "nope", args: {} })).toString("base64");
  const r = spawnSync(process.execPath, ["--no-warnings", path.join(agent, "coder-tools.mjs"), ask], { encoding: "utf8" });
  assert.equal(r.stdout, "error: unknown tool");
  // The desktop app starts the runner the same way: its own program, as Node.
  assert.match(src("desktop/local.js"), /spawn\(execPath, \[[^\]]+\], \{[\s\S]{0,400}ELECTRON_RUN_AS_NODE: "1"/);
});

// ── 3. THE 1 MS TIMER ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test("LB3 lsp in a local chat (no time limit on its turn) is not stopped after 1 ms, from the installed app's folder too; a command given \"no limit\" runs", async () => {
  assert.equal(TIMER_MAX_MS, 2147483647); assert.equal(TIMER_MAX_S, 2147483);
  const S = await import("../container/server.mjs");
  const d = tmp("exec");
  const r = await S.execIn(d, "sleep 0.4; echo finished", Infinity, { uid: null, gid: null, kill: true, bgDir: path.join(d, "bg") });
  assert.equal(r.code, 0); assert.match(String(r.output), /finished/); assert.notEqual(r.timedOut, true);
  const { agent } = install();
  const folder = project();
  const out = await turn({ agent, folder, calls: [{ name: "lsp", args: { operation: "documentSymbol", filePath: "m.py", line: 1, character: 5 } }] });
  assert.doesNotMatch(out.stderr, /TimeoutOverflowWarning|does not fit into a 32-bit/);
  // (Stopped at once, its answer was "(nothing)".)
  assert.notEqual(out.reply(0), "(nothing)"); assert.doesNotMatch(out.reply(0), /timed out|Cannot find module|command not found/i);
  const pyright = spawnSync("bash", ["-c", "command -v pyright-langserver"]).status === 0;
  if (pyright) assert.match(out.reply(0), /Document symbols:\nhello \(Function\) - Line 1/);
  else assert.match(out.reply(0), /server|install/i);
  // Where the limits are capped.
  assert.match(src("container/coder-agent.mjs"), /timeoutS: c\.name === "lsp" \? Math\.min\(TIMER_MAX_S, /);
  assert.match(src("container/coder-agent.mjs"), /execS: Math\.min\(TIMER_MAX_S, webFetch\.deadlineMs > 0 \?/);
  assert.match(src("container/server.mjs"), /if \(!\(timeoutS <= TIMER_MAX_S\)\) timeoutS = TIMER_MAX_S;/);
});

// ── 4 + 6. CODER'S SERVER FROM A LOCAL CHAT; send_user_file ────────────────────────────────────────────────────────────────────
test("LB4+LB6 through the runner to Coder's Worker (its real handler): a local chat publishes a page and lists it, lists plugins and connector resources, with the desktop app's sign-in; send_user_file works from the computer (2026-12-17), never through Coder's server", async () => {
  const folder = project();
  const r = await turn({
    folder, worker: true,
    calls: [
      { name: "write", args: { path: "a.html", content: "<title>Shop Hours</title><h1>hi</h1>" } },
      { name: "artifact", args: { action: "publish", file_path: "a.html", icon: "clock" } },
      { name: "artifact", args: { action: "list" } },
      { name: "list_plugins", args: {} },
      { name: "list_mcp_resources", args: {} },
      { name: "send_user_file", args: { files: ["a.html"], status: "normal" } },
    ],
  });
  for (let i = 1; i <= 4; i++) assert.doesNotMatch(r.reply(i), /could not be reached/, r.replies[i].name);
  assert.match(r.reply(1), /^Published the artifact “Shop Hours” \(url (\w+), version 1/);
  assert.match(r.reply(1), /https:\/\/gofarther\.dev\/page\/\w{20,}/);
  assert.match(r.reply(2), /"title": "Shop Hours"/);
  assert.match(r.reply(3), /no plugins on their Coder account/);
  assert.match(r.reply(4), /No resources found/);
  // The request left the computer for the Worker's environment address, and the page is in the person's storage.
  assert.ok(r.hits.includes("POST /api/coder/environment"));
  assert.ok(r.bucket.some((k) => /^coder\/user-1234567890abcdef\/artifacts\/pages\/\w+\.html$/.test(k)), r.bucket.join(" "));
  assert.ok(r.bucket.includes("coder/user-1234567890abcdef/artifacts/pages.json"));
  // send_user_file: it was off in a local chat from 2026-12-04 (it uploaded with a cloud job's pass, so it always failed). On
  // again since 2026-12-17: the file stays on the computer, and nothing goes to Coder's server for it.
  assert.equal(LOCAL_OFF_TOOLS.includes("send_user_file"), false);
  assert.doesNotMatch(r.reply(5), /can't be sent to the owner from this computer|No such tool available/);
  assert.match(r.reply(5), /^sent: “a\.html” \(1 KB\) — shown to the owner in the chat from their own computer \(nothing was uploaded\)\.$/);
  assert.equal(r.bucket.filter((k) => /\/files\//.test(k)).length, 0);
  // The wiring: the runner gives the service its own caller, with the sign-in it renews in place.
  assert.match(src("container/coder-local.mjs"), /localServer: envCaller\(via, fetchFn\)/);
  assert.match(src("container/server.mjs"), /LOCAL && !gloopy && typeof localServer === "function" \? \{ envApi: lmResources \? withLocalResources\(localServer, lmResources\) : localServer \}/);
});

// ── 7. A HELPER OF A LOCAL CHAT ────────────────────────────────────────────────────────────────────────────────────────────────
test("LB7 a helper in a local chat is told it works on the owner's computer, and its `gh pr create` is run (the owner's own gh), not refused with words about tools it does not have", async () => {
  const folder = project();
  // (A gh of the test's own, first on the PATH: it only says it was run.)
  const bin = tmp("bin");
  writeFileSync(path.join(bin, "gh"), "#!/bin/sh\necho \"FAKE-GH ran: $*\"\n"); chmodSync(path.join(bin, "gh"), 0o755);
  const r = await turn({
    folder, marks: ["THIS COMPUTER"],
    calls: [
      { name: "agent", args: { description: "open the pr", prompt: "Open the pull request.", subagent_type: "general-purpose", run_in_background: false } },
      { name: "bash", args: { command: "gh pr create --title x --body y", description: "Open the pull request" } },
    ],
  }, { env: { ...process.env, PATH: bin + path.delimiter + process.env.PATH } });
  // Round 1 is the chat's; rounds 2 and 3 are the helper's (its command, then its answer); then the chat's again.
  assert.ok(r.rounds.length >= 4);
  const helper = r.rounds[1];
  assert.notEqual(helper.system, r.rounds[0].system, "the second round is the helper's");
  assert.match(helper.system, /THIS COMPUTER: this chat runs on the owner's own computer/);
  assert.match(helper.system, /<env>\nWorking directory: /);
  assert.doesNotMatch(r.reply(1), /Not run: changes to GitHub go through Coder's GitHub tools/);
  assert.match(r.reply(1), /FAKE-GH ran: pr create --title x --body y/);
  const hid = r.events.find((e) => e.type === "agent" && e.id === "c1").agentId;
  assert.match(hid, /^a[0-9a-f]{16}$/);
  const ran = r.events.find((e) => e.type === "result" && e.id === hid + "-c2");
  assert.ok(ran && ran.code === 0 && ran.parent === "c1", "the helper's own command");
  // How: handed down with the helper's deps, and a helper keeps its own time limit.
  const A = src("container/coder-agent.mjs");
  assert.match(A, /const localFromChat = !local && !github && !!deps && !!deps\.localOf && typeof deps\.localOf === "object";\n  if \(localFromChat\) local = deps\.localOf;/);
  assert.match(A, /if \(isLocal && deps && !deps\.localOf\) deps = \{ \.\.\.deps, localOf: local \};/);
  // (Since the /batch work of the same day a local chat's helpers have no time limit either: helperLimits.)
  assert.match(A, /if \(isLocal\) maxMs = Infinity;/);
});

// ── 8. NO /proc ON A MAC ───────────────────────────────────────────────────────────────────────────────────────────────────────
test("LB8 without /proc: a plan is saved in the project's plansDirectory (and still not through a link out of the project); exit_worktree's check finds what runs in the worktree with lsof, and says so when it cannot tell", async () => {
  // The plan file.
  const root = tmp("plans root");
  mkdirSync(path.join(root, "plans"));
  const mk = (dir) => planStore({ dir: tmp("plandef"), stateFile: path.join(tmp("planst"), "plan.json"), rand: () => 0, custom: { dir, root }, procFd: "/no-proc-here/fd" });
  const box = mk(path.join(root, "plans"));
  const file = await box.name("Fix the cart");
  assert.equal(path.dirname(file), path.join(root, "plans"));
  const saved = await box.save("# Plan\n1. Fix it\n");
  assert.equal(saved.saved, true);
  assert.equal(readFileSync(file, "utf8"), "# Plan\n1. Fix it\n", "in plansDirectory, not moved to the default folder");
  assert.equal(await box.read(), "# Plan\n1. Fix it\n");
  // (With /proc, as before.)
  const lin = planStore({ dir: tmp("plandef"), stateFile: path.join(tmp("planst"), "plan.json"), rand: () => 0.3, custom: { dir: path.join(root, "plans"), root } });
  const f2 = await lin.name("Another plan"); await lin.save("two");
  if (process.platform === "linux") assert.equal(readFileSync(f2, "utf8"), "two");
  // A plansDirectory that is a link out of the project is still refused: the plan goes to the default folder.
  const out = tmp("outside");
  symlinkSync(out, path.join(root, "linked"));
  const bad = mk(path.join(root, "linked"));
  const f3 = await bad.name("Leaky plan"); await bad.save("secret");
  assert.equal(existsSync(path.join(out, path.basename(f3))), false);

  // The worktree's "still running in it" check.
  const wt = tmp("wt top");
  const run = (script, env = process.env) => markOf(spawnSync("bash", ["-c", script], { encoding: "utf8", env }).stdout);
  const lsof = spawnSync("bash", ["-c", "command -v lsof && command -v ps"]).status === 0;
  if (lsof) assert.deepEqual(run(busyScript(wt, { proc: "/no-proc-here" })), { kind: "BUSY", rest: "0" });
  const p = spawn("sleep", ["30"], { cwd: wt, stdio: "ignore" });
  try {
    await new Promise((ok) => setTimeout(ok, 300));
    if (process.platform === "linux") assert.deepEqual(run(busyScript(wt)), { kind: "BUSY", rest: "1" }, "with /proc, as before");
    if (lsof) assert.deepEqual(run(busyScript(wt, { proc: "/no-proc-here" })), { kind: "BUSY", rest: "1" }, "without /proc, with lsof");
    // Neither /proc nor lsof: it cannot tell, and says "?".
    const bin = tmp("bin");
    for (const n of ["bash", "awk", "tr", "pwd"]) { const w = spawnSync("bash", ["-c", "command -v " + n], { encoding: "utf8" }).stdout.trim(); if (w.startsWith("/")) { writeFileSync(path.join(bin, n), "#!/bin/sh\nexec " + w + " \"$@\"\n"); chmodSync(path.join(bin, n), 0o755); } }
    assert.deepEqual(markOf(spawnSync("/bin/bash", ["-c", busyScript(wt, { proc: "/no-proc-here" })], { encoding: "utf8", env: { PATH: bin } }).stdout), { kind: "BUSY", rest: "?" });
  } finally { p.kill("SIGKILL"); }
  // "?" never removes: exit_worktree refuses, in words that say why.
  const A = src("container/coder-agent.mjs");
  assert.match(A, /busyHere = String\(b\.rest\)\.trim\(\) === "\?" \? -1 : Number\(b\.rest\) \|\| 0;/);
  assert.match(A, /if \(busyHere && !v\.args\.discard_changes\) \{ no\(busyHere < 0 \? EXIT_BUSY_UNKNOWN : exitBusyText\(busyHere\)\); continue; \}/);
  assert.match(EXIT_BUSY_UNKNOWN, /could not tell whether a command is still running in it[\s\S]*Nothing was removed/);
});

// ── 9. /review AND /security-review ────────────────────────────────────────────────────────────────────────────────────────────
test("LB9 /review and /security-review in a local chat never send the word BASE_BRANCH: they say how to find the changes with git; --comment uses the owner's gh", () => {
  assert.match(REVIEWS.code.text, /BASE_BRANCH/, "the cloud's words, filled in by the cloud turn");
  for (const cmd of ["/review", "/code-review", "/security-review", "/review --comment", "/review src/auth"]) {
    const t = slashTurn(cmd, { local: true });
    assert.ok(t && t.text, cmd);
    assert.doesNotMatch(t.text, /BASE_BRANCH|this chat's branch/, cmd);
  }
  const rv = slashTurn("/review", { local: true }).text;
  assert.match(rv, /^Review the changes on the current branch of this folder: its commits ahead of its upstream branch plus the uncommitted changes\./);
  assert.match(rv, /git diff @\{u\}\.\.\.HEAD/); assert.match(rv, /with no upstream compare against main/); assert.match(rv, /Do NOT change any files/);
  const sec = slashTurn("/security-review", { local: true }).text;
  assert.match(sec, /^Do a security review of the changes on the current branch of this folder compared with origin's default branch/);
  assert.match(sec, /git symbolic-ref --short refs\/remotes\/origin\/HEAD/); assert.match(sec, /injection, unsafe input handling/);
  const cm = slashTurn("/review --comment", { local: true });
  assert.equal(cm.comment, true); assert.match(cm.text, /with the owner's own gh/); assert.doesNotMatch(cm.text, /pr_comments/);
  assert.equal(LOCAL_REVIEWS.code.label, "Review");
  // The local route asks for the local words; a cloud turn's are as they were.
  assert.match(src("src/coder-routes.mjs"), /slashTurn\(typed, \{ local: true \}\)/);
  assert.equal(slashTurn("/review").text.startsWith(REVIEWS.code.text), true);
});

// ── 10. EVERY INSTRUCTION FILE ─────────────────────────────────────────────────────────────────────────────────────────────────
test("LB10 a folder with CODER.md, CODER.md and CODER.local.md: all three reach Coder (AGENTS.md does not, as with any CODER.md), and /memory lists CODER.md", async () => {
  const folder = project();
  writeFileSync(path.join(folder, "CODER.md"), "CODERMD-MARK\n"); mkdirSync(path.join(folder, ".coder"), { recursive: true }); writeFileSync(path.join(folder, ".coder", "CODER.md"), "CLAUDEMD-MARK\n");
  writeFileSync(path.join(folder, "CODER.local.md"), "LOCALMD-MARK\n"); writeFileSync(path.join(folder, "AGENTS.md"), "AGENTSMD-MARK\n");
  const r = await turn({ folder, marks: ["CODERMD-MARK", "CLAUDEMD-MARK", "LOCALMD-MARK", "AGENTSMD-MARK"], get: ["/memory"], calls: [] });
  assert.deepEqual(r.marks[0], { "CODERMD-MARK": true, "CLAUDEMD-MARK": true, "LOCALMD-MARK": true, "AGENTSMD-MARK": false });
  const files = r.got["/memory"].files;
  const coder = files.find((f) => f.label === "CODER.md");
  assert.ok(coder && coder.exists && coder.scope === "Project" && coder.text === "CODERMD-MARK\n");
  assert.deepEqual(files.filter((f) => f.scope !== "Auto memory").map((f) => f.label), ["~/.coder/CODER.md", "CODER.md", ".coder/CODER.md", "CODER.local.md"]);
  assert.deepEqual(memoryFiles({ home: "/h", folder: "/p", memRoot: "/m" }).map((f) => f.key).slice(0, 4), ["user", "coder", "coder-dot", "local"]);
  // A folder with only AGENTS.md still gets it.
  const only = project(); writeFileSync(path.join(only, "AGENTS.md"), "AGENTSMD-MARK\n");
  const o = await turn({ folder: only, marks: ["AGENTSMD-MARK"], calls: [] });
  assert.equal(o.marks[0]["AGENTSMD-MARK"], true);
});

// ── 5. IN THE BROWSER: /mcp AND /resume IN A LOCAL CHAT ────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}), reset: async () => ({}), onChange: () => {} };";
const CID = "0123456789abcdef0123456789abcdef", FOLDER = "/Users/ana/shop";
const SHOT = process.env.LOCALBUGS_SHOTS || "";
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };
// The desktop app's bridge, as preload.js gives it; the chat's runner has one .mcp.json server waiting for approval.
const BRIDGE = `(() => {
  window.__calls = [];
  const servers = [{ name: 'demo', scope: 'project', status: 'pending', shown: 'node demo-server.js', tools: 0 }];
  window.gofartherDesktop = {
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: '${FOLDER}', label: '~/shop', name: 'shop', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
      call: async (o) => { const p = o.path.split('?')[0]; window.__calls.push([o.method, p, o.body || null]);
        if (p === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
        if (p === '/git/prstatus') return { status: 200, body: { ok: true, pr: null } };
        if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
        if (p === '/mcp' && o.method === 'POST') { if (o.body.action === 'approve') { servers[0].status = 'connected'; servers[0].tools = 2; } return { status: 200, body: { ok: true, servers } }; }
        if (p === '/mcp') return { status: 200, body: { servers } };
        return { status: 200, body: { ok: true } }; } } };
})();`;
async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(BRIDGE);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname.startsWith("/api/coder/github/")) return j({ error: "connect GitHub first", connect: true }, 409);
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [], ask: [], deny: [], dirs: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return j({ error: "lives on", local: true }, 409);
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: FOLDER, at: Date.now() }] },
        "GET /api/coder/projects/local-shop1": { project: LOCAL, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total." }], messages: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/pages": { ok: true, pages: [], shared: [], types: [] },
        "GET /api/coder/schedules": { ok: true, triggers: [], trigger_max: 10 },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.waitForSelector("text=Fixed the cart total.", { timeout: 15000 });
  return { p, errors };
}

test("LB5 browser: /mcp typed in a local chat opens the MCP window (it went to the AI as words), where a project's .mcp.json server is approved; /resume is answered on the page; neither starts a turn", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    const turns = () => p.evaluate(() => window.__calls.filter((c) => c[1] === "/turn" || c[1] === "/queue").length);
    await p.fill("#cdIn", "/mcp"); await p.press("#cdIn", "Enter");
    await p.waitForSelector(".cd-mcp-wrap .cd-mcp-row", { timeout: 10000 });
    const row = await p.textContent(".cd-mcp-wrap .cd-mcp-row");
    assert.match(row, /demo/); assert.match(row, /Waiting for approval/i);
    if (SHOT) await p.screenshot({ path: path.join(SHOT, "localbugs-mcp.png") });
    assert.equal(await turns(), 0, "/mcp is not sent to the AI");
    // (The window is still there after the page's next redraws: it was taken away with the chat's redraw within 3 seconds.)
    await new Promise((ok) => setTimeout(ok, 3500));
    assert.equal(await p.$$eval(".cd-mcp-wrap", (l) => l.length), 1);
    await p.click('.cd-mcp-wrap [data-mcpa="approve"]', { timeout: 5000 });
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "POST" && c[1] === "/mcp" && c[2] && c[2].action === "approve" && c[2].server === "demo"));
    await p.waitForFunction(() => /Connected/i.test(document.querySelector(".cd-mcp-wrap .cd-mcp-row").textContent));
    if (SHOT) await p.screenshot({ path: path.join(SHOT, "localbugs-mcp-approved.png") });
    await p.keyboard.press("Escape");
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(await p.$(".cd-mcp-wrap"), null, "closed, it stays closed");
    // /mcp reconnect <server>: the runner is asked, nothing goes to the AI.
    await p.fill("#cdIn", "/mcp reconnect demo"); await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "POST" && c[1] === "/mcp" && c[2] && c[2].action === "reconnect" && c[2].server === "demo"));
    // /resume: the chats are the list on the left.
    await p.fill("#cdIn", "/resume"); await p.press("#cdIn", "Enter");
    await p.waitForSelector("text=Your chats are in the list on the left", { timeout: 10000 });
    if (SHOT) await p.screenshot({ path: path.join(SHOT, "localbugs-resume.png") });
    assert.equal(await turns(), 0, "/resume is not sent to the AI");
    assert.equal(await p.inputValue("#cdIn"), "");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LB5 the page's local commands name /mcp and /resume, and nothing under public/ names the reference app", () => {
  const PAGE = src("public/coder.js");
  assert.match(PAGE, /const LOCAL_HERE_CMDS = \/\^\\\/\(rewind\|[^)]*\|mcp\|resume\|continue(?:\|[\w|-]+)?\)\(\?:\\s\|\$\)\/i;/);
  assert.match(PAGE, /if \(\/\^\\\/mcp\(\?:\\s\|\$\)\/i\.test\(t\)\) \{ boxEmpty\(\); mcpCmd\(t\.replace\(\/\^\\\/mcp\\s\*\/i, ''\)\); return; \}/);
  // (The lines this change added to the page.)
  for (const l of PAGE.split("\n").filter((x) => /LOCAL_RESUME_NOTE|the local tool check/.test(x))) assert.doesNotMatch(l, /claude|anthropic/i);
});
