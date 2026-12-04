// WORKTREES AND WORKFLOWS, THE 13 GAPS OF 2026-12-02, against the reference worktrees and workflows docs: a worktree from a
// PR/MR, /batch, the read-through of untracked skills/agents/commands, a worktree subagent's instruction files, the sweep and
// submodules, approvals in a worktree, personal workflows, the monorepo lookup, the schema pre-check, the symlink refusal, the
// plugin manifest's workflows field, run results kept with the chat, and the workflow-authoring skill with /reload-skills.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, mkdirSync, writeFileSync, symlinkSync, lstatSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import * as W from "../container/coder-worktree.mjs";
import * as G from "../container/coder-agents.mjs";
import { readSkills, readThroughRoot, mainCheckoutOf, READ_THROUGH_DIRS } from "../container/coder-skills.mjs";
import { WORKFLOW_SKILLS, withWorkflowSkills, isReloadSkills, reloadSkillsReport, WORKFLOW_SKILL_TEXTS } from "../container/coder-workflow-skills.mjs";
import * as P from "../src/coder-workflows-personal.mjs";
import * as S from "../container/server.mjs";

const src = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const server = src("container/server.mjs"), agent = src("container/coder-agent.mjs"), routes = src("src/coder-routes.mjs"), page = src("public/coder.js");
const VENDOR = /(?<!\.)claude|anthropic/i;
const git = (cwd, ...a) => spawnSync("git", ["-C", cwd, ...a], { encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } });

test("WW1 a worktree from a PR/MR: #1234, a GitHub pull request URL and a GitLab merge request URL become pr-<number>", () => {
  assert.deepEqual(W.prRefOf("#1234"), { number: 1234, kind: "any" });
  assert.deepEqual(W.prRefOf("https://github.com/acme/app/pull/77"), { number: 77, kind: "pr" });
  assert.deepEqual(W.prRefOf("https://github.com/acme/app/pull/77/files"), { number: 77, kind: "pr" });
  assert.deepEqual(W.prRefOf("https://gitlab.com/group/repo/-/merge_requests/123"), { number: 123, kind: "mr" });
  assert.equal(W.prRefOf("feature-auth"), null);
  assert.equal(W.prRefOf("#12a"), null);
  assert.deepEqual(W.checkEnterWorktree({ name: "#5" }), { args: { name: "pr-5", pr: { number: 5, kind: "any" } } });
  // (By origin's host: github.com pull/, gitlab.com merge-requests/, else by the URL's kind, and both for a # number.)
  assert.deepEqual(W.prFetchRefs({ number: 5, kind: "mr" }, "https://github.com/a/b.git"), ["pull/5/head"], "the host and repository in a URL are ignored");
  assert.deepEqual(W.prFetchRefs({ number: 5, kind: "pr" }, "git@gitlab.com:g/r.git"), ["merge-requests/5/head"]);
  assert.deepEqual(W.prFetchRefs({ number: 5, kind: "any" }, "https://git.example.com/r.git"), ["pull/5/head", "merge-requests/5/head"]);
  assert.match(W.prFetchFailedText(5), /^Error creating worktree: Failed to fetch PR\/MR #5/);
  assert.match(W.prAmbiguousText(5), /^Cannot use PR\/MR #5/);
  assert.match(W.ENTER_WORKTREE_DESCRIPTION, /pr-<number>/);
  assert.doesNotMatch(W.ENTER_WORKTREE_DESCRIPTION.replace(/CLAUDE\.md/g, ""), /(?<!\.)\bClaude\b|Anthropic/);
});

test("WW1b the PR worktree is made at the change's head, on branch pr-<n> (a real repository with an origin)", () => {
  const d = mkdtempSync(join(tmpdir(), "ww1-"));
  try {
    const o = join(d, "origin"), c = join(d, "clone");
    mkdirSync(o); git(o, "init", "-q", "-b", "main"); writeFileSync(join(o, "a.txt"), "1\n"); git(o, "add", "."); git(o, "commit", "-qm", "one");
    writeFileSync(join(o, "a.txt"), "pr\n"); git(o, "commit", "-qam", "the pr");
    const head = git(o, "rev-parse", "HEAD").stdout.trim();
    git(o, "update-ref", "refs/pull/9/head", head); git(o, "reset", "-q", "--hard", "HEAD~1");
    spawnSync("git", ["clone", "-q", o, c]);
    const r = spawnSync("bash", ["-c", W.enterNewScript("ignored", { pr: { number: 9, kind: "any" } })], { cwd: c, encoding: "utf8" });
    assert.match(r.stdout, /@@CODER-WT OK .*\.claude\/worktrees\/pr-9\|pr-9\|/, r.stdout + r.stderr);
    assert.equal(git(join(c, ".claude/worktrees/pr-9"), "rev-parse", "HEAD").stdout.trim(), head);
    const bad = spawnSync("bash", ["-c", W.enterNewScript("x", { pr: { number: 10, kind: "any" } })], { cwd: c, encoding: "utf8" });
    assert.match(bad.stdout, /Failed to fetch PR\/MR #10/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("WW1c the service path: worktreeNow takes pr, fetches its head through the chat's git address, and never resets a reopened PR worktree", () => {
  assert.match(server, /prN \? prWorktreeName\(pr\) : String\(name \|\| ""\)/);
  assert.match(server, /if \(from !== "HEAD" && onBranch === br && !prN\)/);
  assert.match(server, /const fetchPr = async \(top, ref\) =>/);
  assert.match(agent, /makeWorktreeByService\(deps, run, name, \{ pr: v\.args\.pr \|\| null \}\)/);
});

test("WW2 /batch: a built-in command that plans 5 to 30 units, asks first, then starts one background agent per unit in its own worktree; outside git only with a WorktreeCreate hook", () => {
  const b = WORKFLOW_SKILLS.find((s) => s.name === "batch");
  assert.ok(b && b.builtin);
  assert.match(b.body, /5 to 30 independent units/);
  assert.match(b.body, /isolation "worktree" and run_in_background true/);
  assert.match(b.body, /WorktreeCreate hook/);
  assert.match(b.body, /when it can't open a pull request, report what it published instead/);
  assert.match(b.body, /Present the plan with exit_plan_mode\*\*, so the owner sees the plan card and approves it/); // (Plan mode and its card since 2026-12-04, not a question: batch-local-1204.)
  assert.match(b.body, /start nothing until they approve/);
  for (const t of Object.values(WORKFLOW_SKILL_TEXTS)) assert.doesNotMatch(t, VENDOR);
  assert.match(src("container/Dockerfile"), / coder-workflow-skills\.mjs /);
});

test("WW3 a worktree with no .claude/skills (or commands, agents) of its own reads the main checkout's; one with its own reads only that", () => {
  const d = mkdtempSync(join(tmpdir(), "ww3-"));
  try {
    const wt = join(d, ".claude/worktrees/agent-1");
    mkdirSync(join(d, ".claude/skills/hello"), { recursive: true }); writeFileSync(join(d, ".claude/skills/hello/SKILL.md"), "---\nname: hello\ndescription: hi\n---\nbody");
    mkdirSync(join(d, ".claude/commands"), { recursive: true }); writeFileSync(join(d, ".claude/commands/ship.md"), "ship it");
    mkdirSync(wt, { recursive: true });
    assert.equal(mainCheckoutOf(wt), d);
    assert.deepEqual(readSkills(wt).map((s) => s.name).sort(), ["hello", "ship"]);
    mkdirSync(join(wt, ".claude/skills/own"), { recursive: true }); writeFileSync(join(wt, ".claude/skills/own/SKILL.md"), "---\nname: own\ndescription: x\n---\nb");
    assert.deepEqual(readSkills(wt).map((s) => s.name).sort(), ["own", "ship"], "its own skills only; commands still read through");
    assert.equal(readThroughRoot(wt, ".claude/agents"), d);
    assert.equal(readThroughRoot(wt, ".claude/skills"), wt);
    assert.ok(READ_THROUGH_DIRS.includes(".coder/skills"));
    assert.match(G.agentFilesScript(), /\.claude\/worktrees\/\*\) __mn=/);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("WW4 a subagent working in a worktree under .claude/worktrees/ doesn't load the worktree root's CODER.md or AGENTS.md as it reads files there", async () => {
  const d = mkdtempSync(join(tmpdir(), "ww4-"));
  try {
    mkdirSync(join(d, ".claude/worktrees/agent-1/src"), { recursive: true });
    writeFileSync(join(d, ".claude/worktrees/agent-1/CODER.md"), "worktree branch instructions");
    writeFileSync(join(d, ".claude/worktrees/agent-1/AGENTS.md"), "other");
    writeFileSync(join(d, ".claude/worktrees/agent-1/src/a.js"), "x");
    assert.deepEqual(await S.folderNotes(d, ".claude/worktrees/agent-1/src/a.js", new Set(), {}), []);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("WW5 the old-worktree sweep keeps one whose submodule has uncommitted or unpushed work", async () => {
  const calls = [];
  const fake = (subOut, subCode = 0) => async (args) => {
    calls.push(args.join(" "));
    if (args[0] === "worktree") return { code: 0, stdout: "worktree /r\n\nworktree /r/.claude/worktrees/agent-a\nbranch refs/heads/worktree-agent-a\n" };
    if (args[0] === "ls-files") return { code: 0, stdout: ".gitmodules\n" };
    if (args.includes("submodule")) return { code: subCode, stdout: subOut };
    if (args[0] === "status") return { code: 0, stdout: "" };
    if (args[0] === "rev-parse") return { code: 0, stdout: "abc\n" };
    if (args[0] === "rev-list") return { code: 0, stdout: "0\n" };
    return { code: 0, stdout: "" };
  };
  const run = (g) => W.sweepStaleWorktrees({ main: "/r", git: g, age: async () => 0, remove: async () => true, days: 30, now: 100 * 86400000 });
  assert.deepEqual(await run(fake("libs/x: changed\n")), [], "changed submodule files keep it");
  assert.deepEqual(await run(fake("libs/x: unpushed\n")), [], "unpushed submodule commits keep it");
  assert.deepEqual(await run(fake("", 128)), [], "a submodule git can't inspect keeps it");
  assert.equal((await run(fake(""))).length, 1, "clean submodules: swept");
  assert.match(W.SUBMODULE_WORK, /--not --remotes/);
});

test("WW6 an approval given in a worktree is saved for the repository (the main checkout's rules), so it applies in every worktree and outlives it", () => {
  // (Coder keeps "Yes, and don't ask again" rules per repository on the owner's account, not per folder.)
  const live = src("src/coder-live.mjs");
  assert.match(live, /changeRules\(bucket, uid, meta\.repo, "allow", rules, \{ add: true \}\)/);
  assert.match(agent, /if \(!github\) emit\(\{ type: "rule", rule: r \}\)/);
});

test("WW7 personal workflows: kept on the account, listed and run as /<name>, the project's winning a clash; Save as command chooses where", async () => {
  const store = new Map();
  const bucket = { get: async (k) => (store.has(k) ? { text: async () => store.get(k) } : null), put: async (k, v) => { store.set(k, v); }, delete: async (k) => { store.delete(k); } };
  const script = "export const meta = { name: 'triage', description: 'x' }\nreturn 1\n";
  assert.deepEqual((await P.savePersonalWorkflow(bucket, "u1", "triage", script)).workflows, { triage: script });
  assert.match((await P.savePersonalWorkflow(bucket, "u1", "deep-research", script)).error, /built-in/);
  assert.match((await P.savePersonalWorkflow(bucket, "u1", "../x", script)).error, /name/);
  const res = await P.personalWorkflowsRoute(new Request("https://x/", { method: "GET" }), bucket, "u1");
  assert.deepEqual((await res.json()).workflows, { triage: script });
  assert.equal(store.has(P.personalWorkflowsKey("u1")), true);
  await P.savePersonalWorkflow(bucket, "u1", "triage", "");
  assert.equal(store.has(P.personalWorkflowsKey("u1")), false, "the last one removed: nothing stored");
  // (The machine: names for the / list, the script by name, the save check.)
  assert.deepEqual(G.personalWorkflowNames({ triage: script, "deep-research": script, "bad name": "x" }), ["triage"]);
  assert.equal(G.personalWorkflow({ triage: script }, "triage"), script);
  assert.deepEqual(G.personalWorkflowFrom(script.trim()), { name: "triage", script });
  assert.match(routes, /parts\[0\] === "personal-workflows"/);
  assert.match(routes, /personalWorkflows: await readPersonalWorkflows\(bucket, uid\)/);
  assert.match(routes, /body\.where === "personal"/);
  assert.match(server, /if \(body\.personal === true\) \{ const pw = personalWorkflowFrom\(script\)/);
  assert.match(agent, /personalWorkflowNames\(personalWorkflows\)/);
  assert.match(page, /data-wf-where="personal"/);
  assert.match(page, /data-wf-where="project"/);
});

test("WW8 the monorepo lookup: the nearest .claude/workflows (or .coder/workflows) from the working folder up wins; project before personal", async () => {
  assert.deepEqual(G.workflowSearchDirs("/r/packages/a", "/r"), ["/r/packages/a/.claude/workflows", "/r/packages/a/.coder/workflows", "/r/packages/.claude/workflows", "/r/packages/.coder/workflows", "/r/.claude/workflows", "/r/.coder/workflows"]);
  const d = mkdtempSync(join(tmpdir(), "ww8-"));
  try {
    git(d, "init", "-q");
    mkdirSync(join(d, ".claude/workflows"), { recursive: true }); writeFileSync(join(d, ".claude/workflows/rel.js"), "top");
    mkdirSync(join(d, "packages/a/.claude/workflows"), { recursive: true }); writeFileSync(join(d, "packages/a/.claude/workflows/rel.js"), "near");
    mkdirSync(join(d, "packages/a/src"), { recursive: true });
    const r = spawnSync("bash", ["-c", G.workflowFindScript("rel")], { cwd: join(d, "packages/a/src"), encoding: "utf8" });
    assert.equal(r.stdout.trim().endsWith("packages/a/.claude/workflows/rel.js"), true, r.stdout);
    const top = spawnSync("bash", ["-c", G.workflowFindScript("rel")], { cwd: d, encoding: "utf8" });
    assert.ok(top.stdout.trim().endsWith("/.claude/workflows/rel.js") && !top.stdout.includes("packages"));
  } finally { rmSync(d, { recursive: true, force: true }); }
  const agents = src("container/coder-agents.mjs");
  assert.ok(agents.indexOf("k.findWorkflow(nm)") < agents.indexOf("personalWorkflow(k.personalWorkflows, nm)"), "project before personal");
});

test("WW9 the schema pre-check: a provable contradiction fails the call before the agent starts, naming it", () => {
  assert.match(G.schemaContradiction({ type: "object", required: ["b"], additionalProperties: false, properties: { a: {} } }), /requires the key “b”, but its additionalProperties: false rules that key out/);
  assert.match(src("container/coder-agents.mjs"), /schema contradicts itself, so the subagent never started/);
});

test("WW10 saving a workflow through a symlink is refused (.claude, .claude/workflows or the file)", () => {
  const d = mkdtempSync(join(tmpdir(), "ww10-"));
  try {
    const other = join(d, "elsewhere"); mkdirSync(other);
    const repo = join(d, "repo"); mkdirSync(repo);
    symlinkSync(other, join(repo, ".claude"));
    const fsx = { lstat: (f) => { try { return { symlink: lstatSync(f).isSymbolicLink() }; } catch { return null; } }, mkdir: (f) => mkdirSync(f, { recursive: true }), write: (f, t) => writeFileSync(f, t) };
    const r = G.saveWorkflowScript(repo, "export const meta = { name: 'x1', description: 'y' }\n", fsx);
    assert.match(r.error, /\.claude is a symlink, so the workflow was not saved through it/);
    assert.equal(existsSync(join(other, "workflows")), false);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("WW11 the plugin manifest's workflows field points to other locations; without it, workflows/", () => {
  assert.deepEqual(G.pluginWorkflowPaths(null), ["workflows"]);
  assert.deepEqual(G.pluginWorkflowPaths({ workflows: "./flows" }), ["flows"]);
  assert.deepEqual(G.pluginWorkflowPaths({ workflows: ["./a/b.js", "../out", "/abs"] }), ["a/b.js"]);
  const d = mkdtempSync(join(tmpdir(), "ww11-"));
  try {
    const root = join(d, "p");
    mkdirSync(join(root, ".claude-plugin"), { recursive: true }); mkdirSync(join(root, "flows"));
    writeFileSync(join(root, ".claude-plugin/plugin.json"), JSON.stringify({ name: "acme", workflows: "./flows" }));
    writeFileSync(join(root, "flows/r.js"), "export const meta = { name: 'release-audit', description: 'x' }\nreturn 1\n");
    const fsx = { read: (f) => readFileSync(f, "utf8"), list: (x) => (existsSync(x) ? readdirSync(x) : []) };
    assert.deepEqual(G.pluginWorkflowFiles(root, fsx), [root + "/flows/r.js"]);
    // (pluginWorkflow / pluginWorkflowNames only take roots under /opt/coder-plugins/, so the listing is checked through the files helper.)
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("WW12 a finished run's results are kept with the chat's history and given back to the next job; a fresh machine relaunches from them", async () => {
  const text = JSON.stringify({ runId: "wf-3", script: "s", scriptPath: "", args: null, done: [["k#0", { ok: 1 }]] });
  const kept = [];
  const k = { writeText: async () => {}, readText: async () => ({ error: "no" }), keepRun: (st) => kept.push(st), wfRuns: [] };
  await G.saveRun(k, { runId: "wf-3", script: "s", status: "running", done: new Map() });
  assert.equal(kept.length, 0, "not while it runs");
  await G.saveRun(k, { runId: "wf-3", script: "s", status: "done", done: new Map([["k#0", { ok: 1 }]]) });
  assert.equal(kept.length, 1); assert.equal(kept[0].type, "wfrun");
  const back = P.wfRunsFrom([{ type: "note" }, kept[0], { ...kept[0], data: text }]);
  assert.deepEqual(back, [{ run: "wf-3", data: text }], "the newest of each run");
  const fresh = { readText: async () => ({ error: "not on this machine" }), writeText: async () => {}, wfRuns: back };
  const run = await G.loadRun(fresh, "wf-3");
  assert.equal(run.script, "s"); assert.deepEqual([...run.done], [["k#0", { ok: 1 }]]);
  assert.equal(await G.lastRunNo(fresh), 3, "a new run's id is new");
  assert.equal(await G.loadRun({ readText: async () => ({ error: "x" }), wfRuns: [] }, "wf-9"), null, "nothing to resume");
  assert.match(routes, /wfRuns: wfRunsFrom\(await getJson\(bucket, keyOf\(uid, id, "events\.json"\), \[\]\)/);
  assert.match(server, /wfRuns: gloopy \? \[\] : cleanWfRuns\(body\.wfRuns\)/);
});

test("WW13 the workflow-authoring skill (only while workflows are on) and /reload-skills", () => {
  const wa = WORKFLOW_SKILLS.find((s) => s.name === "workflow-authoring");
  assert.ok(wa);
  assert.match(wa.body, /pipeline\(/); assert.match(wa.body, /Resume/); assert.match(wa.body, /Quality patterns/); assert.match(wa.body, /Worked example/);
  assert.deepEqual(withWorkflowSkills([], { workflowsOff: true }).map((s) => s.name), ["batch", "simplify"]); // (/simplify since 2026-12-04)
  assert.deepEqual(withWorkflowSkills([{ name: "batch", body: "mine" }]).map((s) => s.body)[0], "mine", "the repository's own wins");
  assert.equal(isReloadSkills("/reload-skills"), true); assert.equal(isReloadSkills("/reload-skills now"), false);
  const rep = reloadSkillsReport([{ name: "a" }, { name: "b" }], [{ name: "b" }, { name: "c" }, { name: "d" }]);
  assert.equal(rep.text, "Reloaded skills: 3 available, 2 added, 1 removed. Added: c, d. Removed: a.");
  assert.match(agent, /isReloadSkills\(text\) && typeof deps\.reloadSkills === "function"/);
  assert.match(page, /\['\/reload-skills', /);
  assert.match(server, /withWorkflowSkills\(withPageSkills\(/);
});
