// /BATCH BROUGHT UP TO THE REFERENCE APP'S, FOR LOCAL CHATS (2026-12-04; the owner approved every gap in the comparison).
// 1 pull requests with the owner's own git and gh; 2 up to 30 helpers for a /batch run; 3 no helper time or step limit in a
// local chat; 4 the status table; 5 Plan mode and its plan card; 6 /simplify; 7 one end-to-end check; 8 the local sweep of
// old helper worktrees; 9 a fresh base before helper worktrees; 10 the fixed PR line; 11 unit sizing.
// Real git in temp folders; `gh` is a stub script on PATH; the model is a fake: no paid call is made.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, chmodSync, mkdirSync, rmSync, existsSync, utimesSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const A = await import("../container/coder-agent.mjs");
const G = await import("../container/coder-agents.mjs");
const W = await import("../container/coder-worktree.mjs");
const WL = await import("../container/coder-worktree-local.mjs");
const WS = await import("../container/coder-workflow-skills.mjs");

const here = new URL(".", import.meta.url).pathname;
const src = (p) => readFileSync(join(here, "..", p), "utf8");
const VENDOR = /(?<!\.)claude|anthropic/i;
const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim();
const call = (name, args, id = name + "-" + Math.random().toString(36).slice(2, 8)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const sysOf = (req) => (req.messages || []).filter((m) => m.role === "system").map((m) => String(m.content)).join("\n");
const isSub = (req) => /You are an agent for Coder|You run as a subagent of Coder/.test(sysOf(req));
const usersOf = (req) => (req.messages || []).filter((m) => m.role === "user").map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
const toolsOf = (req) => (req.messages || []).filter((m) => m.role === "tool").map((m) => String(m.content));
const LOCAL = (folder) => ({ folder, platform: "darwin", os: "Darwin 24.0", shell: "/bin/zsh", git: true });

/** A work checkout with a bare remote beside it (origin), one commit on main, pushed. */
function repo({ remote = true } = {}) {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "batch1204-")));
  const bare = join(d, "remote.git"), w = join(d, "work");
  git(d, "init", "-q", "-b", "main", w);
  git(w, "config", "user.email", "t@example.com"); git(w, "config", "user.name", "T");
  writeFileSync(join(w, "a.txt"), "one\n");
  git(w, "add", "-A"); git(w, "commit", "-qm", "first");
  if (remote) {
    git(d, "init", "-q", "--bare", "-b", "main", bare);
    git(w, "remote", "add", "origin", bare); git(w, "push", "-q", "-u", "origin", "main");
    git(w, "remote", "set-head", "origin", "main");
  }
  return { d, w, bare };
}
/** A stand-in `gh` on PATH: logs its arguments; `pr create` prints a pull request address naming the pushed branch. */
function fakeGh(d, { signedIn = true } = {}) {
  const bin = join(d, "bin"); mkdirSync(bin, { recursive: true });
  const log = join(d, "gh.log");
  writeFileSync(join(bin, "gh"), "#!/bin/sh\necho \"$*\" >> " + JSON.stringify(log) + "\n" +
    "case \"$1 $2\" in\n" +
    "  \"auth status\") " + (signedIn ? "exit 0" : "echo 'You are not logged into any GitHub hosts.' >&2; exit 1") + " ;;\n" +
    "  \"pr create\") echo \"https://github.com/me/app/pull/$(git rev-parse --abbrev-ref HEAD | cksum | cut -c1-4)\" ;;\n" +
    "esac\n");
  chmodSync(join(bin, "gh"), 0o755);
  return { path: bin + ":" + process.env.PATH, log };
}
/** The chat's commands: bash in `cwd`, each on its own (a helper's start in its worktree by the loop's own cd). */
const shellIn = (cwd, path = process.env.PATH) => async ({ command }) => { const r = spawnSync("bash", ["-c", command], { cwd, encoding: "utf8", env: { ...process.env, PATH: path, GIT_TERMINAL_PROMPT: "0" } }); return { code: r.status, output: (r.stdout || "") + (r.stderr || "") }; };
const old = (p, days) => { const t = new Date(Date.now() - days * 86400000); utimesSync(p, t, t); };

test("BL1 pull requests: a local chat's /batch tells helpers to commit, push with the owner's git and run gh pr create; the cloud text keeps the pull_request tool", () => {
  const cloud = WS.WORKFLOW_SKILLS.find((s) => s.name === "batch").body;
  const local = WS.withWorkflowSkills([], { local: true }).find((s) => s.name === "batch").body;
  assert.match(local, /push it with the owner's own git \(git push -u origin <its branch>\), and open a pull request with gh through bash \(gh pr create /);
  assert.match(local, /there is no pull request tool here/);
  assert.doesNotMatch(local, /with the pull_request tool/);
  assert.match(local, /with no remote, without gh, or with gh not signed in, it pushes nothing it can't, leaves its branch as it is, and ends with PR: none and that reason/);
  assert.match(local, /The owner's approval of this plan is their OK to commit, push and open these pull requests/);
  assert.match(cloud, /open a pull request with the pull_request tool/);
  assert.doesNotMatch(cloud, /gh pr create/);
  assert.equal(WS.withWorkflowSkills([]).find((s) => s.name === "batch").body, cloud, "not local: as before");
  assert.equal(WS.withWorkflowSkills([{ name: "batch", body: "mine" }], { local: true }).find((s) => s.name === "batch").body, "mine", "the project's own /batch still wins");
  // (The runner hands `local` to the skills, at a job's start and at /reload-skills.)
  assert.equal(src("container/server.mjs").split("workflowsOffFor(rawVars, repoSet), local: !!LOCAL }").length, 2);
  assert.equal(src("container/server.mjs").split("workflowsOffFor(rawVars, (t && t.repoSet) || {}), local: !!LOCAL }").length, 2);
  for (const t of [local, cloud, G.LOCAL_HELPER_HEAD, A.LOCAL_GIT_RECIPES]) assert.doesNotMatch(t, VENDOR, "Coder's own names only");
});

test("BL1b a helper's instructions in a local chat carry the commit and gh pr create steps; a read-only type and a cloud chat's helper don't", () => {
  const k = { localGit: A.LOCAL_GIT_RECIPES };
  const note = G.localGitFor(k, "general-purpose");
  assert.ok(note.startsWith(G.LOCAL_HELPER_HEAD));
  assert.match(note, /there is no pull request tool: a pull request is opened with gh pr create through bash/);
  assert.match(note, /Commit, push or open a pull request only when your task tells you to/);
  assert.match(note, /With no remote, without gh, or with gh not signed in: don't push what can't be pushed, leave your branch as it is, and end your report with the line "PR: none, <the reason>"/);
  assert.match(note, /CREATING PULL REQUESTS/);
  assert.match(note, /gh pr create --title "the pr title" --body/);
  assert.equal(G.localGitFor(k, "Explore"), "");
  assert.equal(G.localGitFor(k, "Plan"), "");
  assert.equal(G.localGitFor(k, "web-fetch"), "");
  assert.equal(G.localGitFor({}, "general-purpose"), "", "Coder's own machine: nothing added");
  assert.equal(G.localGitFor(k, "x", { name: "x", tools: ["Read", "Grep"] }), "", "a custom agent with no bash");
  assert.ok(G.localGitFor(k, "x", { name: "x", tools: ["Read", "Bash"] }));
});

test("BL2 the number of helpers: 30 in all for a /batch run in a local chat, 10 otherwise; the variable still decides; the refusal says the real numbers", () => {
  assert.deepEqual(G.subagentCaps({}), { atOnce: 20, total: 10 });
  assert.deepEqual(G.subagentCaps({}, { batch: true }), { atOnce: 20, total: 30 });
  assert.equal(G.SUBAGENTS_TOTAL_BATCH, 30);
  assert.equal(G.subagentCaps({ CODER_MAX_SUBAGENTS_TOTAL: "12" }, { batch: true }).total, 12, "the owner's variable wins");
  assert.equal(G.subagentCaps({ CODER_MAX_SUBAGENTS_TOTAL: "99" }, { batch: true }).total, 50);
  const b = G.subagentBudget(G.subagentCaps({}, { batch: true }));
  for (let i = 0; i < 30; i++) assert.equal(b.take(), true);
  assert.equal(b.take(), false);
  assert.equal(G.capNote({ budget: b }), "error: this job's cap of subagents is reached (30 started of 30 in all; CODER_MAX_SUBAGENTS_TOTAL changes it, up to 50). This agent was not started. Do the rest yourself, or tell the owner which work is left.");
  for (const t of [G.AGENT_TOOL, G.SEND_MESSAGE_TOOL]) assert.match(t.function.description, /at most 10 in all for one job, 30 in all for the owner's \/batch in a chat on their own computer/);
  const note = { role: "user", appNote: true, content: "<command-name>/batch</command-name>\nThis skill has no folder of its own.\n\n" + WS.BATCH_LOCAL_SKILL.body.replace("$ARGUMENTS", "x") };
  assert.ok(WS.batchRunIn([{ role: "user", content: "/batch x" }, note]));
  // (A later turn of the same run: the helpers' notifications and the app's notes don't end it; the owner's next message does.)
  assert.ok(WS.batchRunIn([{ role: "user", content: "/batch x" }, note, { role: "assistant", content: "table" }, { role: "user", content: "<task-notification>\n<task-id>a1</task-id>" }, { role: "user", appNote: true, content: "(Note from Coder's app: x)" }]));
  assert.equal(WS.batchRunIn([{ role: "user", content: "/batch x" }, note, { role: "assistant", content: "table" }, { role: "user", content: "now start eleven helpers for something else" }]), false);
  assert.equal(WS.batchRunIn([{ role: "user", content: "please run /batch for me" }]), false);
  assert.equal(WS.batchRunIn([{ role: "user", content: "<command-name>/batch</command-name>\nmy own batch skill" }]), false, "only the built-in one");
});

/** One job whose main answer starts `n` quick background helpers in one message; → { refused, started, events }. */
async function manyHelpers({ n, text, local, skills = [] }) {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "batch1204-n-")));
  try {
    let mainN = 0;
    const send = async (req) => {
      if (isSub(req)) return say("ok");
      mainN++;
      if (mainN === 1) return say("", Array.from({ length: n }, (_, i) => call("agent", { description: "unit " + (i + 1), prompt: "do unit " + (i + 1), run_in_background: true }, "ag" + (i + 1))));
      return say("All started.");
    };
    const r = await A.runCoder({ send, exec: shellIn(d), emit: () => {}, ask: async () => ({ choice: "yes" }), root: d, here: () => d, subagentEnv: {} }, { text, mode: "default", skills, ...(local ? { local: LOCAL(d) } : {}) });
    const answers = r.messages.filter((m) => m.role === "tool" && /^ag\d+$/.test(m.tool_call_id || "")).map((m) => String(m.content));
    return { refused: answers.filter((t) => /cap of subagents is reached/.test(t)), started: answers.filter((t) => !/cap of subagents is reached/.test(t)).length };
  } finally { rmSync(d, { recursive: true, force: true }); }
}

test("BL2b live loop: /batch in a local chat starts 30 helpers and refuses the 31st; an ordinary local message and a cloud /batch stop at 10", async () => {
  const skills = WS.withWorkflowSkills([], { local: true });
  const batch = await manyHelpers({ n: 31, text: "/batch rename every util", local: true, skills });
  assert.equal(batch.started, 30);
  assert.equal(batch.refused.length, 1);
  assert.match(batch.refused[0], /30 started of 30 in all/);
  const plain = await manyHelpers({ n: 11, text: "start eleven helpers", local: true, skills });
  assert.equal(plain.started, 10, "not a /batch run: the usual 10");
  assert.match(plain.refused[0], /10 started of 10 in all/);
  const cloud = await manyHelpers({ n: 11, text: "/batch rename every util", local: false, skills: WS.withWorkflowSkills([]) });
  assert.equal(cloud.started, 10, "Coder's own machine: the usual 10");
});

test("BL3 helper limits: none in a local chat (a custom agent's own maxTurns stays), 40 steps and 10 minutes elsewhere; a timer never gets Infinity", () => {
  assert.deepEqual(A.helperLimits({ local: true, rounds: 40, left: Infinity }), { maxRounds: Infinity, maxMs: Infinity });
  assert.deepEqual(A.helperLimits({ local: true, rounds: 40, turns: 7, left: Infinity }), { maxRounds: 7, maxMs: Infinity });
  assert.deepEqual(A.helperLimits({ local: false, rounds: 0, left: 30 * 60_000 }), { maxRounds: G.SUBAGENT_ROUNDS, maxMs: G.SUBAGENT_MS });
  assert.deepEqual(A.helperLimits({ local: false, rounds: 12, left: 60_000 }), { maxRounds: 12, maxMs: 60_000 }, "never past the job's own time");
  assert.equal(G.SUBAGENT_ROUNDS, 40); assert.equal(G.SUBAGENT_MS, 600_000);
  assert.equal(A.timerMs(Infinity), 2 ** 31 - 1);
  assert.equal(A.timerMs(Infinity - 5), 2 ** 31 - 1);
  assert.equal(A.timerMs(5000), 5000);
  assert.equal(A.timerMs(-3), 1000);
  assert.equal(A.timerMs(NaN), 1000);
  const agent = src("container/coder-agent.mjs");
  assert.match(agent, /\.\.\.helperLimits\(\{ local: onLocal, rounds: mr, turns: agentDef && agentDef\.maxTurns, left \}\)/);
  assert.doesNotMatch(agent, /setTimeout\(r, (?:maxMs|left0|Infinity)/);
  assert.equal(agent.split("const left = timerMs(maxMs - (now() - started));").length, 3, "both waits for background work are capped");
});

test("BL3c a command handed \"no time limit\" runs: its timer is capped, so it is not stopped the moment it starts", async () => {
  const S = await import("../container/server.mjs");
  const d = realpathSync(mkdtempSync(join(tmpdir(), "batch1204-x-")));
  try {
    const r = await S.execIn(d, "sleep 0.3; echo finished", Infinity, { uid: null, gid: null, bgDir: join(d, "bg") });
    assert.equal(r.code, 0, JSON.stringify(r).slice(0, 300));
    assert.match(r.output, /finished/);
    assert.equal(r.timedOut === true, false);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

/** One helper that takes `steps` commands, on a clock that jumps a minute at every look; → the helper's end and the events. */
async function longHelper({ steps, local }) {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "batch1204-t-")));
  try {
    let t = 1_700_000_000_000, mainN = 0, subN = 0;
    const events = [];
    const send = async (req) => {
      if (isSub(req)) { subN++; return subN <= steps ? say("", [call("bash", { command: "true" })]) : say("All " + steps + " steps done."); }
      mainN++;
      return mainN === 1 ? say("", [call("agent", { description: "long unit", prompt: "take your time", run_in_background: false }, "long1")]) : say("Done.");
    };
    const r = await A.runCoder({ send, exec: shellIn(d), emit: (e) => events.push(e), ask: async () => ({ choice: "yes" }), root: d, here: () => d, now: () => (t += 60_000), subagentEnv: {} }, { text: "go", mode: "bypassPermissions", ...(local ? { local: LOCAL(d) } : {}) });
    return { answer: String((r.messages.find((m) => m.role === "tool" && m.tool_call_id === "long1") || {}).content || ""), events, subN };
  } finally { rmSync(d, { recursive: true, force: true }); }
}

test("BL3b live loop: a local chat's helper works past 40 steps and past 10 minutes; on Coder's machine it stops at its limit", async () => {
  const local = await longHelper({ steps: 45, local: true });
  assert.match(local.answer, /All 45 steps done\./, local.answer.slice(0, 400));
  assert.equal(local.events.some((e) => e.type === "error" && /ran out of time|reached its limit/.test(e.text || "")), false);
  const cloud = await longHelper({ steps: 45, local: false });
  assert.doesNotMatch(cloud.answer, /All 45 steps done\./);
  assert.ok(cloud.subN < 45, "stopped early: " + cloud.subN);
});

test("BL4 BL5 BL7 BL10 BL11 the instructions: Plan mode and its card, one end-to-end check, the status table, the PR line, unit sizing", () => {
  for (const b of [WS.BATCH_LOCAL_SKILL.body, WS.WORKFLOW_SKILLS.find((s) => s.name === "batch").body]) {
    // 5: Plan mode, not a question card.
    assert.match(b, /\*\*Enter Plan mode\.\*\* Call enter_plan_mode now, unless the chat is already in Plan mode \(when it is not among your tools, load it with tool_search first\)/);
    assert.match(b, /\*\*Present the plan with exit_plan_mode\*\*, so the owner sees the plan card and approves it/);
    assert.match(b, /start nothing until they approve/);
    assert.doesNotMatch(b, /ask for approval with ask_user/);
    // 7: one real check, in the plan and in every helper's prompt; asks when there is none.
    assert.match(b, /\*\*Work out ONE end-to-end check\*\* that proves a unit's change really works, the same for every unit/);
    assert.match(b, /If you find no real way to check the change, ask the owner how to verify it with ask_user before you finish the plan; never invent one/);
    assert.match(b, /the end-to-end check written out as the exact steps or commands/);
    assert.match(b, /the end-to-end check word for word, and its finishing steps/);
    // 4: the table, right after the launch, redrawn at each report, final with every link.
    assert.match(b, /\*\*Right after starting them, show a status table\*\*: \| # \| Unit \| Status \| PR \|, one row per unit, every status "running"/);
    assert.match(b, /Each time an agent reports, read its last line \(PR: \.\.\.\) and show the table again with that row changed/);
    assert.match(b, /show the final table with every pull request link/);
    // 10: the fixed last line.
    assert.match(b, /whose LAST line is exactly `PR: <the pull request's address>`, or `PR: none, <the reason>` when there is none\. Nothing after that line/);
    // 11: sizing.
    assert.match(b, /into 5 to 30 independent units/);
    assert.match(b, /The units must be of similar size \(split a large one, join small ones\), each must be mergeable on its own, in any order, without the others, and no two units may change the same file/);
    // 6: simplify before testing.
    assert.ok(b.indexOf("load the simplify skill") > 0 && b.indexOf("load the simplify skill") < b.indexOf("run the end-to-end check"), "simplify comes before the check");
    assert.match(b, /isolation "worktree" and run_in_background true/);
    assert.match(b, /A call past the job's cap of agents is refused: if that happens, say how many units did not start/);
  }
  assert.deepEqual(WS.prLineOf("Renamed 4 files. Tests pass.\nPR: https://github.com/me/app/pull/12\n"), { url: "https://github.com/me/app/pull/12" });
  assert.deepEqual(WS.prLineOf("Done.\n\nPR: none, gh is not signed in"), { none: "gh is not signed in" });
  assert.equal(WS.prLineOf("PR: https://github.com/me/app/pull/12\nand then some more"), null, "it must be the last line");
  assert.equal(WS.prLineOf("I opened a pull request."), null);
  // The menu line, on the machine and on the page, word for word.
  const b = WS.WORKFLOW_SKILLS.find((s) => s.name === "batch");
  assert.equal(b.description, WS.BATCH_DESCRIPTION);
  assert.equal(b.model, false, "only the owner starts it");
  assert.ok(src("public/coder.js").includes("{ name: 'batch', hint: '<instruction>', description: '" + WS.BATCH_DESCRIPTION + "' }"));
});

test("BL6 /simplify: a built-in skill Coder and its helpers may load, in the / menu; quality only", () => {
  const s = WS.WORKFLOW_SKILLS.find((x) => x.name === "simplify");
  assert.ok(s && s.builtin);
  assert.equal(s.model, true, "Coder and its helpers may load it");
  assert.equal(s.description, WS.SIMPLIFY_DESCRIPTION);
  assert.match(s.body, /for reuse, simplification and efficiency, then fix what you find\. This is about quality only: don't hunt for bugs and don't change what the code does/);
  assert.match(s.body, /\*\*Reuse\.\*\*/); assert.match(s.body, /\*\*Quality\.\*\*/); assert.match(s.body, /\*\*Efficiency\.\*\*/);
  assert.match(s.body, /When you are an agent yourself, or the agent tool is not available, do the three reviews yourself/);
  assert.match(s.body, /Run `git diff`/);
  assert.doesNotMatch(s.body, VENDOR);
  assert.deepEqual(WS.withWorkflowSkills([], { workflowsOff: true }).map((x) => x.name), ["batch", "simplify"]);
  assert.equal(WS.withWorkflowSkills([{ name: "simplify", body: "mine" }]).find((x) => x.name === "simplify").body, "mine", "the project's own wins");
  assert.ok(src("public/coder.js").includes("{ name: 'simplify', hint: '[what to focus on]', description: '" + WS.SIMPLIFY_DESCRIPTION + "' }"));
  for (const l of src("public/coder.js").split("\n").filter((x) => /name: '(batch|simplify)'/.test(x))) assert.doesNotMatch(l, /claude|anthropic/i);
  assert.match(src("container/Dockerfile"), / coder-worktree-local\.mjs /);
});

test("BL9 a fresh base: the default branch is fetched when the last fetch is over a day old or never happened; quietly skipped with no remote or offline", async () => {
  const { d, w, bare } = repo();
  try {
    const sh = shellIn(w);
    // Someone else pushes a new commit to the remote.
    const other = join(d, "other");
    git(d, "clone", "-q", bare, other); git(other, "config", "user.email", "o@example.com"); git(other, "config", "user.name", "O");
    writeFileSync(join(other, "b.txt"), "two\n"); git(other, "add", "-A"); git(other, "commit", "-qm", "second"); git(other, "push", "-q", "origin", "main");
    const tip = git(other, "rev-parse", "HEAD");
    assert.notEqual(git(w, "rev-parse", "origin/main"), tip, "the work checkout has not seen it");
    rmSync(join(w, ".git", "FETCH_HEAD"), { force: true });
    let m = W.markOf((await sh({ command: W.freshFetchScript("main") })).output);
    assert.deepEqual(m, { kind: "FETCHED", rest: "main" });
    assert.equal(git(w, "rev-parse", "origin/main"), tip, "the cached default branch is the remote's now");
    // Fetched a moment ago: not again.
    m = W.markOf((await sh({ command: W.freshFetchScript("main") })).output);
    assert.deepEqual(m, { kind: "FRESH", rest: "main" });
    // 25 hours later: again.
    old(join(w, ".git", "FETCH_HEAD"), 25 / 24);
    assert.equal(W.markOf((await sh({ command: W.freshFetchScript("main") })).output).kind, "FETCHED");
    old(join(w, ".git", "FETCH_HEAD"), 23 / 24);
    assert.equal(W.markOf((await sh({ command: W.freshFetchScript("main") })).output).kind, "FRESH");
    // From inside a helper's worktree the main checkout's git folder is the one looked at.
    git(w, "worktree", "add", "-q", "-b", "worktree-agent-x", join(w, ".claude", "worktrees", "agent-x"));
    old(join(w, ".git", "FETCH_HEAD"), 2);
    assert.equal(W.markOf((await shellIn(join(w, ".claude", "worktrees", "agent-x"))({ command: W.freshFetchScript("") })).output).kind, "FETCHED");
    // Offline (the remote can't be reached): skipped, nothing thrown, the old ref stays.
    git(w, "remote", "set-url", "origin", join(d, "gone.git"));
    old(join(w, ".git", "FETCH_HEAD"), 2);
    assert.deepEqual(W.markOf((await sh({ command: W.freshFetchScript("main") })).output), { kind: "SKIP", rest: "failed" });
    assert.equal(git(w, "rev-parse", "origin/main"), tip);
    // No remote at all.
    const lone = repo({ remote: false });
    try { assert.deepEqual(W.markOf((await shellIn(lone.w)({ command: W.freshFetchScript("main") })).output), { kind: "SKIP", rest: "no-remote" }); } finally { rmSync(lone.d, { recursive: true, force: true }); }
    assert.equal(W.FRESH_FETCH_HOURS, 24);
    assert.doesNotMatch(W.freshFetchScript("x; rm -rf /"), /rm -rf/, "a strange branch name never reaches the shell");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

/** A helper's worktree as Coder makes it, `days` old; → its path. */
function helperWt(w, name, days) {
  const p = join(w, ".claude", "worktrees", name);
  git(w, "worktree", "add", "-q", "-b", "worktree-" + name, p, "origin/main");
  return { p, age: () => { old(p, days); old(join(w, ".git", "worktrees", name), days); } };
}

test("BL8 the local sweep: old, clean, finished helper worktrees and their branches go; anything with uncommitted or unpushed work, locked or recent stays", async () => {
  const { d, w } = repo();
  try {
    const all = {};
    all.clean = helperWt(w, "agent-clean", 40);
    all.wf = helperWt(w, "wf-clean", 40);
    all.dirty = helperWt(w, "agent-dirty", 40); writeFileSync(join(all.dirty.p, "new.txt"), "x\n");
    all.unpushed = helperWt(w, "agent-unpushed", 40); writeFileSync(join(all.unpushed.p, "c.txt"), "c\n"); git(all.unpushed.p, "add", "-A"); git(all.unpushed.p, "commit", "-qm", "work");
    all.pushed = helperWt(w, "agent-pushed", 40); writeFileSync(join(all.pushed.p, "p.txt"), "p\n"); git(all.pushed.p, "add", "-A"); git(all.pushed.p, "commit", "-qm", "work"); git(all.pushed.p, "push", "-q", "-u", "origin", "worktree-agent-pushed");
    all.recent = helperWt(w, "agent-recent", 2);
    all.mine = helperWt(w, "agent-mine", 40); git(w, "worktree", "lock", "--reason", "keep this", all.mine.p);
    all.live = helperWt(w, "agent-live", 40); git(w, "worktree", "lock", "--reason", W.lockReason({ chat: "c1", job: "job-running", host: "h", start: 1 }), all.live.p);
    all.dead = helperWt(w, "agent-dead", 40); git(w, "worktree", "lock", "--reason", W.lockReason({ chat: "c1", job: "job-ended", host: "h", start: 1 }), all.dead.p);
    all.own = helperWt(w, "feature-x", 40);
    for (const x of Object.values(all)) x.age();
    const live = { runningJobs: new Set(["job-running"]), currentJobOf: () => "job-running" };
    const r = await WL.localWorktreeSweep({ dir: w, days: 30, live });
    assert.equal(r.ok, true);
    assert.deepEqual(r.removed.map((x) => x.path.split("/").pop()).sort(), ["agent-clean", "agent-pushed", "wf-clean"]);
    for (const n of ["clean", "wf", "pushed"]) assert.equal(existsSync(all[n].p), false, n + " is gone");
    for (const n of ["dirty", "unpushed", "recent", "mine", "live", "own", "dead"]) assert.equal(existsSync(all[n].p), true, n + " stays");
    // (A lock of Coder's whose job has ended is released; its worktree then counts as touched now, and goes at a later sweep once old.)
    const locked = git(w, "worktree", "list", "--porcelain").split("\n\n").filter((b) => /^locked/m.test(b)).map((b) => b.split("\n")[0].split("/").pop()).sort();
    assert.deepEqual(locked, ["agent-live", "agent-mine"], "the owner's lock and a running job's lock stay; the ended job's is released");
    const branches = git(w, "branch", "--format=%(refname:short)").split("\n");
    for (const b of ["worktree-agent-clean", "worktree-wf-clean", "worktree-agent-pushed"]) assert.equal(branches.includes(b), false, b + " went with its worktree");
    for (const b of ["worktree-agent-dirty", "worktree-agent-unpushed", "worktree-agent-recent", "worktree-agent-mine", "worktree-agent-live", "worktree-feature-x", "main"]) assert.ok(branches.includes(b), b + " stays");
    assert.equal(readFileSync(join(all.dirty.p, "new.txt"), "utf8"), "x\n", "uncommitted work untouched");
    assert.equal(git(all.unpushed.p, "log", "-1", "--format=%s"), "work", "unpushed work untouched");
    assert.equal(git(d, "--git-dir", join(d, "remote.git"), "rev-parse", "--verify", "worktree-agent-pushed").length, 40, "the pushed branch is still on the remote");
    // Without the runner's word on which jobs run, a lock of Coder's is never taken for stale.
    const again = helperWt(w, "agent-dead2", 40); git(w, "worktree", "lock", "--reason", W.lockReason({ chat: "c1", job: "job-ended", host: "h", start: 1 }), again.p); again.age();
    assert.deepEqual((await WL.localWorktreeSweep({ dir: w, days: 30 })).removed, []);
    assert.match(git(w, "worktree", "list", "--porcelain"), /agent-dead2\n[^]*?locked coder-agent chat=c1 job=job-ended/, "still locked");
    // The released one, a month on: gone. From a subfolder of the project; and a folder outside git breaks nothing.
    all.dead.age();
    mkdirSync(join(w, "sub"), { recursive: true });
    assert.deepEqual((await WL.localWorktreeSweep({ dir: join(w, "sub"), days: 30 })).removed.map((x) => x.branch), ["worktree-agent-dead"]);
    assert.deepEqual(await WL.localWorktreeSweep({ dir: tmpdir(), days: 30 }), { ok: true, removed: [] });
    assert.deepEqual(await WL.localWorktreeSweep({ dir: w, bin: "no-such-git-here" }), { ok: true, removed: [] });
    assert.equal(await WL.mainCheckoutOf(all.dirty.p), w, "from inside a worktree: the main checkout");
    // The runner gives it to a local chat's job, never to the cloud's service path.
    const server = src("container/server.mjs");
    assert.match(server, /\.\.\.\(LOCAL && !gloopy \? \{ worktreeSweep: \(a\) => localWorktreeSweep\(\{ dir, days: a && a\.days, env: commandBase\(home, dir\), live: \{ runningJobs: /);
    assert.match(server, /worktree: LOCAL \? undefined : async \(a\) =>/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("BL8b live loop: a local chat's job runs the sweep at its start and says what went, quietly; a helper's loop and a cloud job don't call it", async () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "batch1204-s-")));
  try {
    const calls = [], events = [];
    const deps = { send: async () => say("Hello."), exec: shellIn(d), emit: (e) => events.push(e), root: d, here: () => d, worktreeSweep: async (a) => { calls.push(a); return { ok: true, removed: [{ path: d + "/.claude/worktrees/agent-old1", branch: "worktree-agent-old1" }] }; } };
    await A.runCoder(deps, { text: "hi", mode: "default", local: LOCAL(d), cleanupDays: 14 });
    assert.deepEqual(calls, [{ days: 14 }]);
    const note = events.find((e) => e.type === "note" && /old helper worktree/.test(e.text || ""));
    assert.ok(note && note.quiet === true);
    assert.equal(note.text, W.sweptText([{ path: "x/agent-old1" }]));
    calls.length = 0;
    await A.runCoder(deps, { text: "hi", mode: "default" });
    assert.deepEqual(calls, [], "not local: the service's own sweep, not this one");
    await A.runCoder(deps, { text: "hi", mode: "default", local: LOCAL(d) });
    assert.deepEqual(calls, [{ days: 30 }], "30 days when the settings name none");
    await A.runCoder({ ...deps, worktreeSweep: async () => { throw new Error("git broke"); } }, { text: "hi", mode: "default", local: LOCAL(d) });
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("BL5b Plan mode in a local chat: from Manual the chat can reach enter_plan_mode (listed for tool_search when not sent), and from the Plan switch it has exit_plan_mode", async () => {
  const d = realpathSync(mkdtempSync(join(tmpdir(), "batch1204-p-")));
  try {
    const first = async (mode, toolSearch) => { let req = null; await A.runCoder({ send: async (q) => { req = req || q; return say("ok"); }, exec: shellIn(d), emit: () => {}, root: d, here: () => d, ...(toolSearch ? { toolSearch } : {}) }, { text: "/batch tidy the utils", mode, local: LOCAL(d), skills: WS.withWorkflowSkills([], { local: true }) }); return req; };
    const names = (req) => (req.tools || []).map((t) => t.function.name);
    const manual = await first("default", "false");
    assert.ok(names(manual).includes("enter_plan_mode"));
    assert.ok(names(manual).includes("ask_user"), "to ask how to verify when it finds no check");
    assert.ok(names(manual).includes("agent") && names(manual).includes("skill"));
    const plan = await first("plan", "false");
    assert.ok(names(plan).includes("exit_plan_mode"), "started from the Plan switch: the plan card's tool is there");
    // (By default some tools are listed for tool_search instead of sent: /batch says to load enter_plan_mode that way.)
    const deferred = await first("default", "");
    assert.ok(names(deferred).includes("enter_plan_mode") || (names(deferred).includes("tool_search") && /enter_plan_mode/.test(usersOf(deferred))), "reachable: " + names(deferred).join(","));
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("BL-flow a /batch run in a local chat, end to end: Plan mode and its card, helpers in fresh worktrees, /simplify, the owner's git and gh, the PR lines back to the chat", async () => {
  const { d, w, bare } = repo();
  try {
    const gh = fakeGh(d);
    // The remote moved on since the last fetch, more than a day ago: helpers must start from the new commit.
    const other = join(d, "other");
    git(d, "clone", "-q", bare, other); git(other, "config", "user.email", "o@example.com"); git(other, "config", "user.name", "O");
    writeFileSync(join(other, "fresh.txt"), "new on the remote\n"); git(other, "add", "-A"); git(other, "commit", "-qm", "second"); git(other, "push", "-q", "origin", "main");
    writeFileSync(join(w, ".git", "FETCH_HEAD"), ""); old(join(w, ".git", "FETCH_HEAD"), 3);
    const events = [], cards = [], subSystems = [], subSeen = {};
    let mainN = 0;
    const subStep = {};
    const send = async (req) => {
      if (isSub(req)) {
        subSystems.push(sysOf(req));
        const unit = /UNIT-(\w+)/.exec(usersOf(req))[1];
        const n = (subStep[unit] = (subStep[unit] || 0) + 1);
        subSeen[unit] = req;
        if (unit === "A") {
          if (n === 1) return say("", [call("skill", { skill: "simplify" })]);
          if (n === 2) return say("", [call("bash", { command: "cat fresh.txt && echo A > unit-a.txt && git add unit-a.txt && git commit -qm 'Unit A' && git remote get-url origin && gh auth status && git push -q -u origin HEAD && gh pr create --title 'Unit A' --body 'Checked with npm test'" })]);
          return say("Added unit-a.txt. The check passes.\nPR: https://github.com/me/app/pull/7");
        }
        if (n === 1) return say("", [call("bash", { command: "echo B > unit-b.txt && git add unit-b.txt && git commit -qm 'Unit B'" })]);
        return say("Added unit-b.txt, committed on my branch.\nPR: none, the owner asked for no push in this unit");
      }
      mainN++;
      if (mainN === 1) return say("", [call("enter_plan_mode", {})]);
      if (mainN === 2) return say("", [call("exit_plan_mode", { plan: "# Add the unit files\n\n1. Unit A: unit-a.txt\n2. Unit B: unit-b.txt\n\nEnd-to-end check: npm test\n\nEach unit ends as its own pull request." }, "plan1")]);
      if (mainN === 3) return say("", [
        call("agent", { description: "Unit A", prompt: "UNIT-A: add unit-a.txt. Check: npm test. Simplify, then commit, push and gh pr create. End with the PR line.", isolation: "worktree", run_in_background: true }, "agA"),
        call("agent", { description: "Unit B", prompt: "UNIT-B: add unit-b.txt. Check: npm test. Commit only. End with the PR line.", isolation: "worktree", run_in_background: true }, "agB"),
      ]);
      return say("| # | Unit | Status | PR |\n|---|---|---|---|\n| 1 | Unit A | running | |\n| 2 | Unit B | running | |");
    };
    const mainSeen = [];
    const r = await A.runCoder({
      send: async (req) => { if (!isSub(req)) mainSeen.push(req); return send(req); },
      exec: shellIn(w, gh.path), emit: (e) => events.push(e), root: w, here: () => w, subagentEnv: {}, toolSearch: "false",
      // (The page's plan card: "Yes, approve the plan" sends acceptEdits; any other card, Yes.)
      ask: async (id) => { cards.push(id); const card = events.filter((e) => e.type === "permission").at(-1); return { choice: card && card.tool === "plan" ? "acceptEdits" : "yes" }; },
    }, { text: "/batch add the unit files", mode: "default", local: LOCAL(w), skills: WS.withWorkflowSkills([], { local: true }) });

    // 5: the chat was offered Plan mode's tools, entered it, and the plan went to the owner as a card before any helper started.
    const names = (req) => (req.tools || []).map((t) => t.function.name);
    assert.ok(names(mainSeen[0]).includes("enter_plan_mode"), "a local chat has enter_plan_mode");
    assert.ok(names(mainSeen[1]).includes("exit_plan_mode"), "and exit_plan_mode once in Plan mode");
    assert.equal(names(mainSeen[0]).includes("pull_request"), false, "no pull request tool in a local chat");
    const planCard = events.find((e) => e.type === "permission" && e.tool === "plan") || events.find((e) => e.type === "plan" || (e.type === "permission" && /plan/i.test(JSON.stringify(e).slice(0, 400))));
    assert.ok(planCard, "the plan card was shown: " + JSON.stringify(events.filter((e) => e.type === "permission").map((e) => e.tool || e.what)).slice(0, 400));
    const agentAt = events.findIndex((e) => e.type === "agent"), planAt = events.indexOf(planCard);
    assert.ok(planAt >= 0 && agentAt > planAt, "no helper before the plan was approved: " + JSON.stringify(events.map((e) => e.type + (e.tool ? ":" + e.tool : ""))).slice(0, 600));
    assert.equal(events.find((e) => e.type === "mode").mode, "plan", "enter_plan_mode moved the chat into Plan mode");
    // The /batch instructions the chat got are the local ones.
    assert.match(usersOf(mainSeen[0]), /<command-name>\/batch<\/command-name>\n[^\n]*\n\nMake this change across the codebase, in parallel: add the unit files/);
    assert.match(usersOf(mainSeen[0]), /open a pull request with gh through bash/);
    // 1: each helper was told how git and pull requests work here.
    assert.equal(subSystems.length > 0 && subSystems.every((s) => s.includes(G.LOCAL_HELPER_HEAD) && s.includes("CREATING PULL REQUESTS")), true);
    // 6: the helper loaded /simplify with the skill tool.
    assert.ok(toolsOf(subSeen.A).some((t) => /Simplify the changed code/.test(t)), "the simplify skill's text reached the helper: " + toolsOf(subSeen.A).join("\n").slice(0, 600));
    // 1, 9: unit A ran in a worktree that started from the freshly fetched default branch, pushed with the owner's git, and gh opened the pull request.
    const aOut = toolsOf(subSeen.A).join("\n");
    assert.match(aOut, /new on the remote/, "the worktree had the remote's newest commit: " + aOut.slice(0, 800));
    assert.match(aOut, /https:\/\/github\.com\/me\/app\/pull\/\d+/, "gh pr create ran, not refused: " + aOut.slice(0, 800));
    const log = readFileSync(gh.log, "utf8");
    assert.match(log, /^auth status$/m);
    assert.match(log, /^pr create --title Unit A --body Checked with npm test$/m);
    const remoteBranches = git(d, "--git-dir", bare, "branch", "--format=%(refname:short)").split("\n");
    const aBranch = remoteBranches.find((b) => /^worktree-agent-/.test(b));
    assert.ok(aBranch, "unit A's branch is on the remote: " + remoteBranches.join(","));
    assert.equal(git(d, "--git-dir", bare, "log", "-1", "--format=%s", aBranch), "Unit A");
    assert.equal(git(d, "--git-dir", bare, "log", "-1", "--format=%s", aBranch + "~1"), "second", "on top of the fetched commit");
    assert.equal(existsSync(join(w, "unit-a.txt")), false, "the main checkout was not touched");
    // 10: both reports, with their fixed last lines, came back to the chat.
    const back = mainSeen.at(-1).messages.map((m) => (typeof m.content === "string" ? m.content : "")).join("\n");
    assert.match(back, /PR: https:\/\/github\.com\/me\/app\/pull\/7/);
    assert.match(back, /PR: none, the owner asked for no push in this unit/);
    // 8 (the other half): pushed and clean, unit A's worktree is gone at once; unit B's unpushed commit keeps its worktree and branch.
    const left = git(w, "worktree", "list", "--porcelain").split("\n").filter((l) => l.startsWith("branch refs/heads/worktree-agent-")).map((l) => l.slice(18));
    assert.equal(left.length, 1, "only unit B's worktree is left: " + left.join(","));
    assert.notEqual(left[0], aBranch);
    assert.equal(git(w, "log", "-1", "--format=%s", left[0]), "Unit B");
    assert.equal(r.outcome === "error", false);
  } finally { rmSync(d, { recursive: true, force: true }); }
});
