// LOCAL MODE LIKE CLAUDE CODE'S LOCAL SESSIONS, NOT THE CLOUD (2026-12-03; docs/local-mode-plan.md, "Local like local"):
// 1 commands start from the person's own environment (real HOME, PATH, SSH_AUTH_SOCK, SHELL; no cloud presets, no Coder
// secrets), with the startup-file snapshot and the env file back on; 2 no network gate and no NETWORK line; 3 the local
// framing in Coder's instructions (this computer, its system and shell, git is the person's); 4 the person's real home: their
// ~/.claude settings, CLAUDE.md, rules, skills, agents and hooks, @~/ imports, and a lasting folder for the project's memory;
// 5 no forced "no repository": only the cloud-only GitHub tools are off, worktrees stay; 6 the local modes (Manual, Accept
// edits, Plan, Auto, and Bypass permissions when allowed), the pill showing the real one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import * as RUN from "../container/coder-local.mjs";
import { localSystem, LOCAL_OFF_TOOLS, NO_REPO_OFF, CODER_SYSTEM } from "../container/coder-agent.mjs";
import { agentFilesScript, agentFilesOf } from "../container/coder-agents.mjs";
import { hookShell } from "../container/coder-hooks.mjs";

const PUBLIC = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const SERVER = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const RUNNER = readFileSync(new URL("../container/coder-local.mjs", import.meta.url), "utf8");

const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });

/** A person's computer in a temp folder: a home with ~/.claude files, a project folder (a git checkout). */
function computer() {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "ll1203-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder", "rules"), { recursive: true });
  mkdirSync(join(home, ".coder", "skills", "my-helper"), { recursive: true });
  mkdirSync(proj, { recursive: true });
  writeFileSync(join(home, ".coder", "CODER.md"), "USER-LEVEL-INSTRUCTION-7781: always say hello.\n");
  writeFileSync(join(home, ".coder", "rules", "style.md"), "USER-RULE-5521: tabs, not spaces.\n");
  writeFileSync(join(home, "notes.md"), "HOME-IMPORT-9932: imported from the home folder.\n");
  writeFileSync(join(home, ".coder", "skills", "my-helper", "SKILL.md"), "---\nname: my-helper\ndescription: USER-SKILL-4410 helps with things\n---\nDo the thing.\n");
  writeFileSync(join(home, ".coder", "settings.json"), JSON.stringify({
    env: { FROM_USER_SETTINGS: "yes", SSH_AUTH_SOCK: "/should/not/win" },
    permissions: { deny: ["Bash(rm -rf /)"] },
    hooks: { UserPromptSubmit: [{ hooks: [{ type: "command", command: "echo \"remote=${CLAUDE_CODE_REMOTE:-unset}\" > \"$HOME/hook-ran.txt\"" }] }] },
  }));
  writeFileSync(join(proj, "CODER.md"), "Project notes.\n@~/notes.md\n");
  spawnSync("git", ["init", "-q"], { cwd: proj });
  return { top, home, proj, done: () => rmSync(top, { recursive: true, force: true }) };
}
const baseEnv = (home) => ({ PATH: "/usr/local/bin:/usr/bin:/bin", HOME: "/wrong/home", SHELL: "/bin/bash", USER: "ana", SSH_AUTH_SOCK: "/tmp/ssh-agent.sock", CODER_CONTROL_KEY: "secret-control", XAI_API_KEY: "secret-xai", ELECTRON_RUN_AS_NODE: "1", CODER_LOCAL_RUNNER: "1", CODER_ENABLE_PROMPT_SUGGESTION: "false", LANG: "en_US.UTF-8" });

/** A runner whose model runs `steps` (each a model answer) and records what Coder was sent. */
async function runner(c, steps, more = {}) {
  const sent = [];
  let i = 0;
  const send = async (req) => { if (/safety checker of Coder's auto mode/.test(JSON.stringify(req.messages || []))) return say('{"decision":"allow"}'); /* (auto mode's checker in local chats, 2026-12-02) */ sent.push(JSON.stringify(req)); const s = steps[Math.min(i++, steps.length - 1)]; return typeof s === "function" ? s() : s; };
  const r = await RUN.makeLocalRunner({ folder: c.proj, send, home: c.home, login: { PATH: "/opt/homebrew/bin:/usr/bin:/bin", NVM_DIR: c.home + "/.nvm" }, env: baseEnv(c.home), platform: "linux", ...more });
  return { r, sent };
}
async function turn(r, body, { until = (st) => st && st.result } = {}) {
  const project = body.project || "local-ll1";
  const t = await r.call("POST", "/turn", { project, messages: [], rules: { allow: [] }, ...body });
  assert.equal(t.status, 200, JSON.stringify(t.body));
  let st = null;
  for (let k = 0; k < 400 && !until(st); k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; await new Promise((ok) => setTimeout(ok, 25)); }
  return st;
}

test("LL1 the environment: the person's own (real HOME, login PATH, SSH_AUTH_SOCK, SHELL), no cloud presets, no Coder secrets", () => {
  const env = RUN.localUserEnv({ env: baseEnv(), login: { PATH: "/opt/homebrew/bin:/usr/bin", EDITOR: "vim" }, settingsEnv: { FROM_USER_SETTINGS: "yes", EDITOR: "nano" }, home: "/Users/ana", platform: "darwin" });
  assert.equal(env.HOME, "/Users/ana", "their real home, never the project");
  assert.equal(env.PATH, "/opt/homebrew/bin:/usr/bin", "their login shell's PATH");
  assert.equal(env.SSH_AUTH_SOCK, "/tmp/ssh-agent.sock");
  assert.equal(env.SHELL, "/bin/bash");
  assert.equal(env.EDITOR, "vim", "a settings env value doesn't override one the environment has");
  assert.equal(env.FROM_USER_SETTINGS, "yes");
  assert.equal(env.CODER_LOCAL, "1");
  for (const k of ["CODER_CONTROL_KEY", "XAI_API_KEY", "ELECTRON_RUN_AS_NODE", "CODER_LOCAL_RUNNER"]) assert.equal(k in env, false, k);
  for (const k of ["IS_SANDBOX", "AWS_ACCESS_KEY_ID", "CLOUDSDK_AUTH_ACCESS_TOKEN", "GIT_CONFIG_COUNT", "GIT_TERMINAL_PROMPT", "CLAUDE_CODE_REMOTE", "RBENV_ROOT", "PLAYWRIGHT_BROWSERS_PATH"]) assert.equal(k in env, false, k);
  assert.equal(env.TERM, undefined, "no TERM=linux preset");
});

test("LL1b the login shell's variables are read once from the person's own shell, and nothing on Windows", () => {
  let asked = null;
  const run = (file, args, o) => { asked = { file, args, o }; return { status: 0, stdout: "junk from .zshrc\n__CODER_LOGIN_ENV__\0PATH=/opt/homebrew/bin:/usr/bin\0FOO=bar baz\0_=/usr/bin/env\0SHLVL=2\0" }; };
  const got = RUN.loginShellEnv({ shell: "/bin/zsh", platform: "darwin", home: "/Users/ana", run });
  assert.deepEqual(got, { PATH: "/opt/homebrew/bin:/usr/bin", FOO: "bar baz" });
  assert.equal(asked.file, "/bin/zsh");
  assert.deepEqual(asked.args.slice(0, 3), ["-l", "-i", "-c"]);
  assert.equal(asked.o.timeout, 5000);
  assert.deepEqual(RUN.loginShellEnv({ shell: "/bin/zsh", platform: "win32", run }), {});
  assert.deepEqual(RUN.loginShellEnv({ shell: "/bin/zsh", platform: "darwin", run: () => ({ status: 1, stdout: "" }) }), {});
});

test("LL1c LL2 LL3 LL4 a local turn: commands see the person's environment, no NETWORK line, the local framing, the person's ~/.coder files and @~/ imports", async () => {
  const c = computer();
  try {
    const { r, sent } = await runner(c, [callTool("bash", { command: "env | LC_ALL=C sort; echo PWD=$(pwd)" }), say("Done.")]);
    const st = await turn(r, { text: "show env", mode: "auto" });
    assert.ok(st.result, "the turn ended");
    const out = st.events.filter((e) => e.type === "result").map((e) => String(e.output || "")).join("\n");
    assert.match(out, new RegExp("^HOME=" + c.home + "$", "m"), "the real home");
    assert.match(out, /^PATH=(.*:)?\/opt\/homebrew\/bin:\/usr\/bin:\/bin/m, "the login shell's PATH: " + (out.match(/^PATH=.*$/m) || [""])[0]);
    assert.match(out, /^SSH_AUTH_SOCK=\/tmp\/ssh-agent\.sock$/m);
    assert.match(out, /^FROM_USER_SETTINGS=yes$/m, "~/.coder/settings.json env");
    assert.match(out, /^CODER_LOCAL=1$/m);
    for (const bad of ["CODER_CONTROL_KEY", "XAI_API_KEY", "secret-xai", "ELECTRON_RUN_AS_NODE", "IS_SANDBOX=", "proxy-injected", "GIT_CONFIG_COUNT", "GIT_TERMINAL_PROMPT", "CLAUDE_CODE_REMOTE", "TERM=linux", "/opt/node22", "HTTPS_PROXY"]) assert.equal(out.includes(bad), false, bad);
    // The hook from ~/.claude/settings.json ran, without the cloud's mark.
    assert.equal(readFileSync(join(c.home, "hook-ran.txt"), "utf8").trim(), "remote=unset");
    // What Coder was told.
    const prompt = sent[0];
    assert.equal(/NETWORK:/.test(prompt), false, "no network line");
    assert.equal(prompt.includes("own Linux machine"), false);
    assert.equal(prompt.includes("NO REPOSITORY"), false);
    assert.equal(prompt.includes("Your GitHub connector"), false);
    assert.equal(prompt.includes("Pushing: when you finish"), false);
    assert.match(prompt, /THIS COMPUTER: this chat runs on the owner's own computer/);
    assert.ok(prompt.includes("Working directory: " + c.proj));
    assert.match(prompt, /Is directory a git repo: Yes/);
    assert.match(prompt, /Platform: linux/);
    assert.match(prompt, /Shell: bash/);
    assert.match(prompt, /Only create a commit when the owner asks you to; never push unless they ask/);
    assert.match(prompt, /USER-LEVEL-INSTRUCTION-7781/, "~/.coder/CODER.md");
    assert.match(prompt, /USER-RULE-5521/, "~/.coder/rules");
    // (From the project's CODER.md it is a file outside the folder: only once the folder's settings are trusted. 2026-12-22.)
    assert.equal(prompt.includes("HOME-IMPORT-9932"), false, "@~/notes.md from the project's CODER.md, not trusted yet");
    assert.match(prompt, /my-helper/, "~/.coder/skills");
    // Tools: no cloud-only GitHub or environment tools; worktrees stay.
    // (Most tools are offered through tool_search, named in a message: the whole request is looked at.)
    for (const n of ["pull_request", "push_branch", "auto_fix", "get_environment", "update_environment"]) assert.equal(prompt.includes(n), false, n);
    assert.ok(prompt.includes("enter_worktree") && prompt.includes("exit_worktree"), "worktrees work in the person's own git folder");
    // The project's lasting folder: ~/.coder/projects/<project>, memory included; nothing in a temporary folder.
    assert.equal(r.roots.memRoot, join(c.home, ".coder", "projects", RUN.projectKey(c.proj)));
    assert.ok(existsSync(r.roots.bgRoot));
  } finally { c.done(); }
});

test("LL2b nothing of a gate in a local chat: no proxy started, no firewall, the turn's network is Full without a note", () => {
  assert.match(SERVER, /if \(!LOCAL && \(\(body\.repo && body\.egress/, "the gate is never started early");
  assert.match(SERVER, /const nn = LOCAL \? normNetwork\(\{ limited: false \}\)/);
  assert.match(SERVER, /if \(LOCAL\) netNote = "";/);
  for (const s of [RUNNER]) assert.equal(/\.listen\(|createServer|node:net|WebSocketServer/.test(s), false, "nothing listens");
});

test("LL3b localSystem: the person's computer, its system and shell, git as theirs; the cloud lines out", () => {
  const s = localSystem(CODER_SYSTEM, { folder: "/Users/ana/shop", platform: "darwin", os: "macOS (Darwin 24.1.0)", shell: "/bin/zsh", git: true });
  assert.match(s, /You are working on the owner's own Mac, in their project folder/);
  assert.match(s, /Working directory: \/Users\/ana\/shop\nIs directory a git repo: Yes\nPlatform: darwin\nShell: zsh\nOS Version: macOS \(Darwin 24\.1\.0\)/);
  for (const gone of ["own Linux machine", "- Your GitHub connector", "- Git history is read-only", "- Pushing:", "- Pull requests:", "- After you open a pull request", "- THIS CHAT'S ENVIRONMENT", "pull_request (only when asked)"]) assert.equal(s.includes(gone), false, gone);
  assert.match(localSystem(CODER_SYSTEM, { platform: "win32", git: false }), /owner's own Windows computer[\s\S]*Is directory a git repo: No/);
  // Only the cloud-only tools are off; NO_REPO_OFF (a scheduled task with no repository) is unchanged.
  assert.ok(!LOCAL_OFF_TOOLS.includes("enter_worktree") && NO_REPO_OFF.includes("enter_worktree"));
  for (const n of ["pull_request", "push_branch", "pr_read", "undo_last_job", "request_secret"]) assert.ok(LOCAL_OFF_TOOLS.includes(n), n);
});

test("LL4b user-level rules, agents and hook marks", () => {
  // Permission rules from ~/.claude/settings.json join the turn's.
  assert.deepEqual(RUN.withUserRules({ allow: ["Bash(ls)"] }, { permissions: { allow: ["Bash(ls)", "Bash(npm test)"], deny: ["Read(./.env)"], additionalDirectories: ["~/shared"] } }), { allow: ["Bash(ls)", "Bash(npm test)"], deny: ["Read(./.env)"], dirs: ["~/shared"] });
  assert.equal(RUN.bypassAllowed(true, {}), true);
  assert.equal(RUN.bypassAllowed(true, { permissions: { disableBypassPermissionsMode: "disable" } }), false, "the person's settings can lock it out");
  assert.equal(RUN.bypassAllowed(false, {}), false);
  assert.equal(RUN.projectKey("/Users/ana/my shop"), "-Users-ana-my-shop");
  // ~/.claude/agents after the project's, only in a local chat's commands.
  const c = computer();
  try {
    mkdirSync(join(c.home, ".coder", "agents"), { recursive: true });
    writeFileSync(join(c.home, ".coder", "agents", "helper.md"), "---\nname: home-helper\ndescription: from home\n---\nHi.\n");
    const run = (local) => agentFilesOf(spawnSync("bash", ["-c", agentFilesScript()], { cwd: c.proj, env: { PATH: process.env.PATH, HOME: c.home, ...(local ? { CODER_LOCAL: "1" } : {}) }, encoding: "utf8" }).stdout);
    assert.ok(run(true).some((f) => /home-helper/.test(f.text)), "a local chat reads ~/.coder/agents");
    assert.equal(run(false).length, 0, "the cloud doesn't");
  } finally { c.done(); }
  // A hook in a local chat has no CLAUDE_CODE_REMOTE; in the cloud it still has it.
  const sh = hookShell({ command: "echo ${CLAUDE_CODE_REMOTE:-unset}", event: "Stop" }, "MARK", "/p");
  const go = (local) => spawnSync("bash", ["-c", sh.replace("@REQUEST", "/dev/null")], { env: { PATH: process.env.PATH, ...(local ? { CODER_LOCAL: "1" } : {}) }, encoding: "utf8" }).stdout.split("\n")[0];
  assert.equal(go(true), "unset");
  assert.equal(go(false), "true");
});

test("LL6 modes: Manual asks, Bypass permissions runs without asking only when allowed (else Manual), and the runner refuses it unasked", async () => {
  const c = computer();
  try {
    // Manual: the command waits on a card.
    { const { r } = await runner(c, [callTool("bash", { command: "echo ran > ran-manual.txt" }), say("Done.")]);
      const st = await turn(r, { project: "local-ll6a", text: "go", mode: "default" }, { until: (s) => s && (s.result || (s.events || []).some((e) => e.type === "permission")) });
      assert.ok(st.events.some((e) => e.type === "permission"), "Manual asks");
      await r.call("POST", "/stop", { project: "local-ll6a" }); }
    // Bypass permissions, allowed: no card, it runs.
    { const { r } = await runner(c, [callTool("bash", { command: "echo ran > ran-bypass.txt" }), say("Done.")]);
      const st = await turn(r, { project: "local-ll6b", text: "go", mode: "bypassPermissions", allowBypass: true });
      assert.equal(st.events.some((e) => e.type === "permission"), false);
      assert.ok(existsSync(join(c.proj, "ran-bypass.txt"))); }
    // Not allowed: Manual, never Auto.
    { const { r } = await runner(c, [callTool("bash", { command: "echo ran > ran-no.txt" }), say("Done.")]);
      const st = await turn(r, { project: "local-ll6c", text: "go", mode: "bypassPermissions" }, { until: (s) => s && (s.result || (s.events || []).some((e) => e.type === "permission")) });
      assert.ok(st.events.some((e) => e.type === "permission"), "asked");
      assert.equal(existsSync(join(c.proj, "ran-no.txt")), false);
      await r.call("POST", "/stop", { project: "local-ll6c" });
      assert.equal((await r.call("POST", "/mode", { project: "local-ll6c", mode: "bypassPermissions" })).status, 400); }
  } finally { c.done(); }
});

test("LL6b the page: a local chat has one switch, Manual, Plan or Auto (owner 2026-12-04; Auto back 2026-12-07), not the four-mode menu", () => {
  assert.match(PUBLIC, /if \(isLocalChat\(\)\) \{ const lm = localChatMode\(\); return lm === 'plan' \? 'plan' : lm === 'auto' && !S\.autoOff \? 'auto' : schedModeOf\(S\.project\) \|\| 'default'; \}/);
  assert.match(PUBLIC, /if \(!GLOOPY\) return planSwitchHTML\(\);/);
  assert.match(PUBLIC, /localSwitchHTML\('cdNlPlan'/, "the same switch on the new chat");
  assert.equal(/Claude|Anthropic/.test(PUBLIC), false, "no vendor names on the page");
});

test("LL5 the runner no longer forces noRepo, and keeps its folders out of the temporary folder", () => {
  assert.equal(/noRepo: true/.test(RUNNER), false);
  assert.match(RUNNER, /noRepo: false/);
  // (Only a private chat keeps its working files in the temporary folder, 2026-12-19: private-chat-1219. Its default, `tmp = tmpdir()`.)
  assert.equal(/mkdtempSync|tmpdir\(\)/.test(RUNNER.replace("tmp = tmpdir() }", "")), false);
  assert.match(SERVER, /worktree: LOCAL \? undefined : async \(a\) =>/, "worktrees by the person's own git");
  assert.match(SERVER, /\.\.\.\(body\.readOnly === true \|\| body\.noRepo === true \|\| LOCAL \? \{\} : \{ pushNow:/, "no push by Coder");
});

test("LL7 GitHub as in Claude Code on the person's computer: gh pr create runs through bash (not refused), and Coder is told so", async () => {
  const c = computer();
  try {
    const { r, sent } = await runner(c, [callTool("bash", { command: "echo ran-it; gh api -X POST repos/a/b/issues -f title=x 2>/dev/null; true" }), say("Done.")]);
    const st = await turn(r, { text: "open a pr", mode: "auto" });
    assert.ok(st.result, "the turn ended");
    const out = st.events.filter((e) => e.type === "result").map((e) => String(e.output || "")).join("\n");
    assert.match(out, /ran-it/, "the command ran: " + out.slice(0, 300));
    assert.equal(/Use pull_request|is not run/.test(out), false, "no cloud refusal");
    assert.match(sent[0], /GitHub work goes through the owner's own gh with bash \(gh pr create/);
    // (Since 2026-12-10, the owner's plan D: gh pr create and a push ask first in every mode, Auto too: gh-flow-1210.)
    const { r: ra } = await runner(c, [callTool("bash", { command: "echo ran-auto; gh pr create --title T --body B 2>/dev/null; true" }), say("Done.")]);
    const wa = await turn(ra, { project: "local-ll7a", text: "open a pr", mode: "auto" }, { until: (s) => s && (s.result || (s.events || []).some((e) => e.type === "permission")) });
    const ca = wa.events.find((e) => e.type === "permission");
    assert.ok(ca, "Auto asks before gh pr create");
    await ra.call("POST", "/answer", { project: "local-ll7a", pid: ca.pid, choice: "no" });
    for (let k = 0; k < 400; k++) { const s = (await ra.call("GET", "/state?project=local-ll7a&since=0")).body; if (s && s.result) break; await new Promise((ok) => setTimeout(ok, 25)); }
    assert.equal(wa.events.some((e) => e.type === "result" && /ran-auto/.test(String(e.output || ""))), false, "nothing ran");
    // IN MANUAL, the mode a local chat is really in (the turn above is Auto, which only a scheduled task's chat can be: the
    // audit, 2026-12-04): the same command asks first, nothing runs before the answer, and after Yes it runs through bash,
    // still not refused.
    const { r: r2 } = await runner(c, [callTool("bash", { command: "echo ran-manual; gh pr create --title T --body B 2>/dev/null; true" }), say("Done.")]);
    const waiting = await turn(r2, { project: "local-ll7m", text: "open a pr", mode: "default" }, { until: (s) => s && (s.result || (s.events || []).some((e) => e.type === "permission")) });
    const card = waiting.events.find((e) => e.type === "permission");
    assert.ok(card, "Manual asks before gh pr create");
    assert.match(JSON.stringify(card), /gh pr create/);
    assert.equal(waiting.events.some((e) => e.type === "result"), false, "nothing ran before the answer");
    assert.equal((await r2.call("POST", "/answer", { project: "local-ll7m", pid: card.pid, choice: "yes" })).status, 200);
    let st2 = null;
    for (let k = 0; k < 400 && !(st2 && st2.result); k++) { st2 = (await r2.call("GET", "/state?project=local-ll7m&since=0")).body; await new Promise((ok) => setTimeout(ok, 25)); }
    const out2 = st2.events.filter((e) => e.type === "result").map((e) => String(e.output || "")).join("\n");
    assert.match(out2, /ran-manual/, "after Yes it ran: " + out2.slice(0, 300));
    assert.equal(/Use pull_request|is not run/.test(out2), false, "no cloud refusal in Manual either");
  } finally { c.done(); }
});

test("LL8 Claude Code's commit and pull request steps are in a local chat's instructions, and not in a cloud chat's", async () => {
  const { localSystem, LOCAL_GIT_RECIPES } = await import("../container/coder-agent.mjs");
  const s = localSystem("base", { folder: "/p", platform: "darwin", git: true });
  assert.ok(s.endsWith(LOCAL_GIT_RECIPES));
  for (const w of ["COMMITTING CHANGES WITH GIT", "never use -uall", "create a NEW commit (never --amend", "HEREDOC", "never skip hooks (--no-verify", "CREATING PULL REQUESTS", "git diff [base-branch]...HEAD", "gh pr create --title", "## Summary", "## Test plan", "give the owner the pull request's address"]) assert.ok(s.includes(w), w);
  assert.equal("base".includes("COMMITTING"), false);
});

test("LL9 a local chat's question card waits until answered: past the old pause time it is still live, and the answer takes the turn on", async () => {
  const c = computer();
  try {
    const Q = { question: "What to delete?", header: "Delete", multiSelect: false, options: [{ label: "Caches", description: "safe" }, { label: "Nothing", description: "leave it" }] };
    const { r } = await runner(c, [callTool("ask_user", { questions: [Q] }), say("Okay, caches.")], { parkMs: 60 });
    const project = "local-ll9";
    const t = await r.call("POST", "/turn", { project, messages: [], rules: { allow: [] }, text: "clean my disk", mode: "default" });
    assert.equal(t.status, 200);
    let card = null;
    for (let k = 0; k < 200 && !card; k++) { const st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; card = st.events.find((e) => e.type === "question" && e.pid); await new Promise((ok) => setTimeout(ok, 25)); }
    assert.ok(card, "the card shows");
    await new Promise((ok) => setTimeout(ok, 600)); // ten times the pause time
    let st = (await r.call("GET", "/state?project=" + project + "&since=0")).body;
    assert.ok(!st.result, "still waiting, not paused: " + JSON.stringify(st.result || {}).slice(0, 200));
    const a = await r.call("POST", "/answer", { project, pid: card.pid, choice: "answers", answers: [{ options: [0] }] });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    for (let k = 0; k < 200 && !(st && st.result); k++) { st = (await r.call("GET", "/state?project=" + project + "&since=0")).body; await new Promise((ok) => setTimeout(ok, 25)); }
    assert.equal(st.result.status, "done", JSON.stringify(st.result).slice(0, 300));
    assert.match(JSON.stringify(st.events) + JSON.stringify(st.result), /Okay, caches/, "the turn went on");
  } finally { c.done(); }
});
