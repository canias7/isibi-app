// LIVE TEST FIXES, 2026-12-02 (f): a finished workflow run's Save as command / Save as personal command on its own block, and
// the instructions point to them; exit_worktree for the chat's worktree when its commands left it (and a worktree whose folder
// is already gone: its registration and branch cleared by Coder's service); a worktree's own files are not ".claude" protected
// files; a card no longer waiting is drawn done; a helper's unanswered card denies that one call and the helper goes on;
// /agents closes on the next message; the built-in skills in the / menu before the machine has named any.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, realpathSync, existsSync } from "node:fs";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { execFileSync, spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as W from "../container/coder-worktree.mjs";
import { worktreeNow } from "../container/server.mjs";
import { protectedFile, HELPER_CARD_EXPIRED } from "../container/coder-agent.mjs";
import { WORKFLOW_TOOL } from "../container/coder-agents.mjs";
import { WORKFLOW_SKILLS } from "../container/coder-workflow-skills.mjs";

const page = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
const agents = readFileSync(new URL("../container/coder-agents.mjs", import.meta.url), "utf8");
const server = readFileSync(new URL("../container/server.mjs", import.meta.url), "utf8");
const VENDOR = /(?<!\.)claude|anthropic/i;
const quiet = async () => () => {};

async function coderRepo() {
  const t = realpathSync(await mkdtemp(join(tmpdir(), "coder-lf2f-")));
  const root = join(t, "proj"), gitRoot = join(t, "git"), d = join(root, "chat1");
  await mkdir(d, { recursive: true }); await mkdir(gitRoot, { recursive: true });
  const g = (...a) => execFileSync("git", ["-C", d, ...a], { encoding: "utf8" });
  execFileSync("git", ["init", "-q", "-b", "main", "--separate-git-dir=" + join(gitRoot, "chat1"), d]);
  g("config", "user.email", "t@t"); g("config", "user.name", "t");
  await writeFile(join(d, "a.txt"), "one\n"); g("add", "."); g("commit", "-q", "-m", "one");
  return { t, d, g, root, gitRoot };
}

test("LF2F-1 a finished workflow run's block has Save as command and Save as personal command; a running one doesn't", () => {
  // (The old block's own drawing, wfHTML, was unused and left on 2026-12-13; the chat's line and the panel use these buttons.)
  assert.doesNotMatch(page, /function wfHTML\(v\)/);
  assert.match(page, /const WF_SAVES = \[\['project', [^\n]*'Save as command'\], \['personal', [^\n]*'Save as personal command'\]\];/); assert.match(page, /const wfSaveButtons = \(run\) => WF_SAVES\.map\(/);
  // (The panel's transcript uses the same buttons.)
  assert.match(page, /data-wf-filter="1">Filter: ' \+ esc\(WF_FILTER_NAMES\[S\.wfFilter \|\| 'all'\]\) \+ '<\/button> ' \+ wfSaveButtons\(o\.run\)/);
  assert.match(page, /on\('\[data-wf-save\]', 'click'/);
});

test("LF2F-2 the workflow tool's instructions: saving is the run's Save buttons, never a file written by hand", () => {
  const d = WORKFLOW_TOOL.function.description;
  assert.match(d, /Save as command \(\.coder\/workflows\/<name>\.js/);
  assert.match(d, /Save as personal command/);
  assert.match(d, /never write it by hand under ~\/\.coder\/commands or ~\/\.coder\/workflows/);
  const said = d.slice(d.indexOf("Saving a run for reuse"), d.indexOf("Limits: "));
  assert.doesNotMatch(said, VENDOR);
});

test("LF2F-3 a worktree's own files are not protected for being under .coder/worktrees/; its own .git, .coder and .husky are", () => {
  assert.equal(protectedFile(".coder/worktrees/lt-wt/count.txt"), "");
  assert.equal(protectedFile("repo/.coder/worktrees/lt-wt/src/app.js"), "");
  assert.equal(protectedFile(".coder/worktrees/lt-wt/.coder/settings.json"), ".coder/");
  assert.equal(protectedFile(".coder/worktrees/lt-wt/.husky/pre-commit"), ".husky/");
  assert.equal(protectedFile(".coder/worktrees/lt-wt/.bashrc"), ".bashrc");
  assert.equal(protectedFile(".coder/settings.json"), ".coder/");
  assert.equal(protectedFile(".coder/worktrees/lt-wt"), ".coder/", "the worktree's folder itself stays .coder's");
  assert.equal(protectedFile(".coder/skills/x/SKILL.md"), ".coder/");
});

test("LF2F-4 worktreeAgainScript: the chat's worktree is checked again from outside it; GONE when its folder is gone", async () => {
  const { t, d, g } = await coderRepo();
  g("worktree", "add", "-q", "-b", "worktree-lt-wt", join(d, ".coder/worktrees/lt-wt"));
  const wt = join(d, ".coder/worktrees/lt-wt");
  const run = (s) => { const r = spawnSync("bash", ["-c", s], { cwd: d, encoding: "utf8" }); return (r.stdout || "") + (r.stderr || ""); };
  const m = W.markOf(run(W.worktreeAgainScript(wt)));
  assert.equal(m.kind, "STATE", JSON.stringify(m));
  const st = W.exitState(m.rest);
  assert.equal(st.top, wt); assert.equal(st.main, d); assert.equal(st.own, "worktree-lt-wt");
  await rm(wt, { recursive: true, force: true });
  assert.equal(W.markOf(run(W.worktreeAgainScript(wt))).kind, "GONE");
  await rm(t, { recursive: true, force: true });
});

test("LF2F-5 Coder's service removes a worktree whose folder was already deleted: registration pruned, branch deleted", async () => {
  const { t, d, g, root, gitRoot } = await coderRepo();
  const o = { dirs: [d], gitRoot, root, owner: null, quiet };
  const r = await worktreeNow({ ...o, op: "add", main: d, name: "lt-wt", cfg: { baseRef: "head" } });
  assert.equal(r.ok, true, JSON.stringify(r));
  await rm(r.path, { recursive: true, force: true });
  assert.match(g("worktree", "list", "--porcelain"), /lt-wt/);
  const x = await worktreeNow({ ...o, op: "remove", main: d, path: r.path, branch: r.branch });
  assert.equal(x.ok, true, JSON.stringify(x));
  assert.doesNotMatch(g("worktree", "list", "--porcelain"), /lt-wt/);
  assert.doesNotMatch(g("branch", "--list"), /worktree-lt-wt/);
  // (A present one is still removed as before.)
  const y = await worktreeNow({ ...o, op: "add", main: d, name: "b2", cfg: { baseRef: "head" } });
  assert.equal((await worktreeNow({ ...o, op: "remove", main: d, path: y.path, branch: y.branch })).ok, true);
  assert.ok(!existsSync(y.path));
  await rm(t, { recursive: true, force: true });
});

test("LF2F-6 exit_worktree acts on the chat's worktree when its commands left it, through Coder's service", () => {
  const i = agent.indexOf("let f = markOf((await run(exitFactsScript(");
  assert.ok(i > 0);
  const s = agent.slice(i, i + 4600);
  assert.match(s, /\(!f \|\| f\.kind !== "STATE"\) && chatIso && chatIso\.wt/);
  assert.match(s, /worktreeAgainScript\(chatIso\.wt, \{ base: wtBase, main: wtMain0 \}\)/);
  assert.match(s, /deps\.worktree\(\{ op: "remove", main: main0, path: wt0, branch: own0 \}\)/);
  // (The service's remove and the sweep prune a registration whose folder is gone.)
  assert.match(server, /const r = gone \? await gitIn\(top, \["worktree", "prune"\], o\)/);
  assert.match(server, /gone \? \["worktree", "prune"\] : \["worktree", "remove", "--force", w\]/);
});

test("LF2F-7 a card the machine says no longer waits is drawn done, its buttons gone", () => {
  assert.match(page, /const permGoneSaid = \(r\) => [^\n]*no longer waiting for an answer/);
  assert.match(page, /if \(permGoneSaid\(r\)\) S\.permGone = \{ \.\.\.\(S\.permGone \|\| \{\}\), \[pid\]: true \}/);
  assert.match(page, /\|\| \(S\.permGone && S\.permGone\[e\.pid\] \? \{ choice: 'gone' \} : null\);\n\s+const live = /);
  assert.equal((page.match(/if \(c === 'gone'\) return '<span class="cd-perm-no">No longer waiting<\/span>/g) || []).length, 2, "both card kinds");
});

test("LF2F-8 a helper's card with no answer denies that one call and the helper goes on", () => {
  assert.match(agent, /if \(!a && subagent && typeof subagent === "object" && card && card\.tool !== "plan"\) \{ emit\(\{ type: "permanswer", pid, choice: "none" \}\); return \{ choice: "no", comment: HELPER_CARD_EXPIRED, unseen: true \}; \}/);
  assert.match(HELPER_CARD_EXPIRED, /^Permission to use this tool was denied/);
  assert.match(HELPER_CARD_EXPIRED, /say in your report what you could not do/);
  assert.doesNotMatch(HELPER_CARD_EXPIRED, VENDOR);
});

test("LF2F-9 /agents closes on the next message; the / menu has the built-in skills before the machine named any", () => {
  const i = page.indexOf("async function send(text, opts) {");
  assert.match(page.slice(i, i + 1200), /if \(text && S\.agentsView\) S\.agentsView = false;/);
  assert.match(page, /const base = ev \? ev\.list : BUILTIN_SKILLS;/);
  for (const s of WORKFLOW_SKILLS) {
    assert.ok(page.includes("{ name: '" + s.name + "', " + (s.argHint ? "hint: '" + s.argHint + "', " : "") + "description: '" + s.description + "' }"), s.name + " as the machine names it");
  }
});
