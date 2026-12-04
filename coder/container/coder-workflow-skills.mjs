/**
 * CODER'S BUILT-IN WORKFLOW SKILLS (2026-12-02; /simplify and /batch's second pass 2026-12-04): /batch (the reference commands docs: "Orchestrate large-scale changes across a
 * codebase in parallel. Researches the codebase, decomposes the work into 5 to 30 independent units, and presents a plan. Once
 * approved, spawns one background subagent per unit in an isolated worktree. Each subagent implements its unit, runs tests, and
 * opens a PR or reports what happened. Requires a git repository or a WorktreeCreate hook that creates the worktrees"), and
 * workflow-authoring (the reference for writing workflow scripts, "Load the reference for writing dynamic workflow scripts: the
 * script API, resume behavior, quality patterns, and worked examples"; available when workflows are on). In Coder's own words:
 * nothing here names another product, since it is sent to the AI and listed in the page's / menu.
 * A skill of the same name from the repository, the owner or a connector wins (withWorkflowSkills).
 */
import { skillFrom } from "./coder-skills.mjs";

/** /batch's menu line (the page's / list has the same words: public/coder.js BUILTIN_SKILLS). */
export const BATCH_DESCRIPTION = "Make a large change across the codebase in parallel. Researches the codebase, splits the work into 5 to 30 independent units of similar size, and presents a plan for approval; once approved, starts one background agent per unit in its own worktree. Each agent implements its unit, simplifies it, runs the tests, and opens a pull request or reports what happened.";
/** The fixed last line of a /batch agent's report, which /batch reads for its table. */
export const PR_LINE = /^PR: (?:(https?:\/\/\S+)|none, (.+))$/;
/** A report's last line as /batch reads it: { url } | { none: reason } | null when the line is not there. */
export function prLineOf(report) {
  const lines = String(report || "").split("\n").map((l) => l.trim()).filter(Boolean);
  const m = lines.length ? PR_LINE.exec(lines[lines.length - 1]) : null;
  return m ? (m[1] ? { url: m[1] } : { none: m[2].trim() }) : null;
}
// (THE PULL REQUEST STEP, 2026-12-04. On Coder's own machine a pull request goes through the pull_request tool; in a local chat
// that tool does not exist: git and gh are the owner's own, so the agent commits, pushes and runs gh pr create with bash.)
const PR_STEP_CLOUD = "in a git repository: commit on its worktree's branch, push it, and open a pull request with the pull_request tool, its title naming the unit; if it can't open one, it leaves its branch as it is and says why";
const PR_STEP_LOCAL = "in a git repository: commit on its worktree's branch (the files by name, a message that says why), push it with the owner's own git (git push -u origin <its branch>), and open a pull request with gh through bash (gh pr create --title \"<the unit's title>\" --body \"<what changed and how it was checked>\"); there is no pull request tool here. The owner's approval of this plan is their OK to commit, push and open these pull requests. Before pushing it checks git remote get-url origin and gh auth status: with no remote, without gh, or with gh not signed in, it pushes nothing it can't, leaves its branch as it is, and ends with PR: none and that reason";
/** /batch's instructions (2026-12-04, brought up to the reference's: Plan mode, the shared check, /simplify, the PR line, the table). */
export const batchText = ({ local = false } = {}) => `---
name: batch
description: ${BATCH_DESCRIPTION}
argument-hint: "<instruction>"
disable-model-invocation: true
---
Make this change across the codebase, in parallel: $ARGUMENTS

If no instruction was given, ask the owner what change to make, and stop.

1. **Check where you are.** Run \`git rev-parse --show-toplevel\`. Outside a git repository, go on only when a WorktreeCreate hook is configured (it makes each agent's worktree); otherwise tell the owner that /batch needs a git repository, or a WorktreeCreate hook that creates the worktrees, and stop.
2. **Enter Plan mode.** Call enter_plan_mode now, unless the chat is already in Plan mode (when it is not among your tools, load it with tool_search first). Steps 3 to 6 are the plan: change nothing while you make it.
3. **Research.** Explore the code the change touches (glob, grep, read; Explore agents for a large tree) until you know every place it applies and how the project is built and tested.
4. **Split the work** into 5 to 30 independent units. Each unit: a short title, the files or folders it owns, and what to change. The units must be of similar size (split a large one, join small ones), each must be mergeable on its own, in any order, without the others, and no two units may change the same file. A change that can't be split that way is not for /batch: say so and offer to do it in this chat instead.
5. **Work out ONE end-to-end check** that proves a unit's change really works, the same for every unit: the project's test command, a build plus a run of the changed command, a dev server and a request to it, or the browser on the changed page. Look for it in the project's own files (its scripts, its CI setup, its README). If you find no real way to check the change, ask the owner how to verify it with ask_user before you finish the plan; never invent one.
6. **Present the plan with exit_plan_mode**, so the owner sees the plan card and approves it: what the change is, the numbered units (title, files, what changes), the end-to-end check written out as the exact steps or commands, and that each unit ends as its own pull request. Change the plan as they say; start nothing until they approve.
7. **Once approved, start one agent per unit**, all in one message: the agent tool with isolation "worktree" and run_in_background true, a description naming the unit, and a complete prompt (the agent knows nothing else): the overall change, this unit's title, files and instructions, that it must not touch files outside its unit, the end-to-end check word for word, and its finishing steps, in this order:
   - simplify: load the simplify skill (the skill tool, skill "simplify") and apply it to its own change, without starting agents of its own;
   - run the end-to-end check, and the project's tests when the check is something else, and fix what its change broke;
   - ${local ? PR_STEP_LOCAL : PR_STEP_CLOUD};
   - outside git: publish its change with the project's own version-control commands, and when it can't open a pull request, report what it published instead;
   - end with a short report (what changed, the check's result) whose LAST line is exactly \`PR: <the pull request's address>\`, or \`PR: none, <the reason>\` when there is none. Nothing after that line.
   A call past the job's cap of agents is refused: if that happens, say how many units did not start, and offer to run them after these finish.
8. **Right after starting them, show a status table**: | # | Unit | Status | PR |, one row per unit, every status "running". Each time an agent reports, read its last line (PR: ...) and show the table again with that row changed: "done" and its pull request's link, or "failed" and the reason in a few words. Don't wait in silence and don't poll: you are told when each agent finishes.
9. **When every agent has reported**, show the final table with every pull request link, then one line with how many units landed as pull requests out of how many, then the units that failed or opened none, each with what the owner can do next.
`;
const BATCH_CMD = batchText();
const BATCH_LOCAL = batchText({ local: true });

// /simplify (2026-12-04; the reference commands docs: "Review the changed code for reuse, simplification, efficiency, and
// altitude cleanups, then apply the fixes. Quality only: it does not hunt for bugs"). Coder may load it itself, and /batch's
// agents do, before they test.
export const SIMPLIFY_DESCRIPTION = "Review the changed code for reuse, simplification and efficiency, then apply the fixes. Quality only: it does not hunt for bugs.";
const SIMPLIFY = `---
name: simplify
description: ${SIMPLIFY_DESCRIPTION}
argument-hint: "[what to focus on]"
---
# Simplify the changed code

Review the code that was just changed for reuse, simplification and efficiency, then fix what you find. This is about quality only: don't hunt for bugs and don't change what the code does. $ARGUMENTS

## 1. Find the changes
Run \`git diff\` (and \`git diff HEAD\` when changes are staged) to see what changed. On a branch whose changes are already committed, use \`git diff <base branch>...HEAD\`. Outside git, or with no diff, review the files you changed or the owner named in this conversation.

## 2. Review them three ways
In the main chat, start three agents in one message (the agent tool), each with the whole diff and one of the reviews below, and wait for their reports. When you are an agent yourself, or the agent tool is not available, do the three reviews yourself, one after the other.

- **Reuse.** Search the codebase for helpers, utilities and shared modules that already do what the new code does. Flag a new function that repeats an existing one, and hand-written logic (string handling, path handling, environment checks, type guards) that an existing utility covers.
- **Quality.** Flag state that repeats other state or could be derived; parameters added where restructuring was the right answer; near-copies that should be one piece; abstractions that leak their internals; raw strings where the code already has constants or a typed set; wrappers that add nothing; nested conditions that hide a simple rule; and comments that say what the code does, or tell the story of the change, where only a comment on a non-obvious why should stay.
- **Efficiency.** Flag work done twice, repeated reads of the same file or the same request, and N+1 patterns; independent steps run one after the other that could run together; new blocking work on a startup path or a hot path; a state update in a loop or a poll that fires when nothing changed; an existence check before an operation that could just run and handle the error; unbounded data structures, missing cleanup and listeners never removed; and reading a whole file or list where a part would do.

## 3. Fix
Gather the findings and fix each one in the code. Skip a finding that is wrong or not worth the change, without arguing it. Keep the behavior the same: when the project has tests, run the ones that cover what you touched. End with a short summary of what you fixed, or say the code was already clean.
`;

const WORKFLOW_AUTHORING = `---
name: workflow-authoring
description: The reference for writing workflow scripts for the workflow tool: the script API, resume behavior, quality patterns and worked examples. Load it before writing a workflow script, and before editing a saved one.
---
# Writing workflow scripts

A workflow is a JavaScript script the workflow tool runs in the background. The script holds the plan (the loop, the branching, the intermediate results); agents do the work. Only the script's return value comes back to you.

## The file
- First statement: \`export const meta = { name: 'audit-routes', description: 'Audit every route handler for missing auth checks', phases: ['Find', 'Audit'] }\`. A plain object literal of literal values only (no variables, calls or spreads), with a name (letters, digits, - and _) and a description. Each entry of phases is exactly a title you pass to phase().
- Then the body: plain JavaScript with top-level await. No import() or require: work that needs a library goes in an agent's task. No file or shell access from the script itself: agents read, write and run commands.
- Date.now(), Math.random() and new Date() with no argument throw (a relaunch must repeat the same agent() calls): pass a timestamp in through args.

## The API
- \`await agent(prompt, opts)\`: starts one agent and resolves to its final answer (text), or to null when it was stopped or hit an unrecoverable error. opts: label (shown in the progress view), phase, agentType (a custom agent's name, Explore, Plan), model, effort, isolation: 'worktree' (its own worktree, so parallel edits don't collide), stallMs (a longer wait for output before it restarts), and schema (a JSON Schema: the agent then answers JSON matching it, checked and retried up to five times).
- A schema is checked before the agent starts: one that provably contradicts itself (such as a required key that additionalProperties: false rules out) fails the call with an error naming the contradiction, and the agent never starts.
- \`await pipeline(items, (item) => agent(...))\`: one agent per item, results in the items' order, null kept for each one that failed: end with .filter(Boolean).
- \`await parallel([() => agent(...), () => agent(...)])\`: runs a set of tasks at once and waits for all.
- \`phase(title)\` groups the agents that follow in the progress view; \`log(message)\` shows a line above the phases; \`args\` is the input the run was given (undefined when none).
- Limits: up to 16 agents at once by default, at most 4,096 items in one parallel() or pipeline() call, at most 1,000 agents in a run.

## Resume
Runs keep each agent's result. Relaunching a run (resumeFromRunId) replays the script in the order agents start: each completed agent returns its saved result until the first agent whose prompt differs, or that failed or was stopped; that one and every agent after it run again. So keep prompts deterministic, put the cheap discovery steps first, and don't reorder agents in an edited script unless you mean to rerun them. The run's results are kept with the chat's history, so a relaunch works after a fresh machine too; when none are found the relaunch fails with "nothing to resume": start the workflow over as a new run.

## Quality patterns
- **Fan out, then verify**: one agent per file or item, then independent agents adversarially check each finding before it is reported; drop what doesn't survive.
- **Several angles**: draft a plan or answer from several independent agents, then one agent weighs them against each other.
- **Until it passes**: run a check, fix what failed, repeat until it passes or two rounds in a row make no progress.
- **Until the list stops growing**: search in rounds and stop when a round finds nothing new.
- Ask for structured answers with schema whenever the script uses the result; keep each agent's prompt complete on its own (it sees nothing else).
- Size to the task: a small slice first for a large job; the size guideline says how many agents to aim for.

## Worked example
\`\`\`javascript
export const meta = { name: 'audit-routes', description: 'Audit every route handler for missing auth checks', phases: ['Find', 'Audit', 'Verify'] }
phase('Find')
const found = await agent('List every .ts file under src/routes/.', { schema: { type: 'object', required: ['files'], properties: { files: { type: 'array', items: { type: 'string' } } } } })
phase('Audit')
const audits = await pipeline(found.files, (file) => agent('Audit ' + file + ' for missing authentication checks. Answer with each finding, or none.', { label: file }))
phase('Verify')
const checked = await pipeline(audits.filter(Boolean), (a) => agent('Check this finding against the code and say CONFIRMED or REFUTED with one line why:\\n' + a))
return checked.filter(Boolean)
\`\`\`

## Saving and editing
A run's script can be saved as a command from the workflow's progress view (Save as command: the repository's .claude/workflows/, shared with everyone who clones it; or the owner's personal workflows, in every repository). It then runs as /<name>; a project workflow wins over a personal one of the same name, and in a repository with several .claude/workflows/ folders the one nearest the working folder wins. After editing a saved script, run /reload-skills, then /<name> again.
`;

export const WORKFLOW_SKILL_TEXTS = Object.freeze({ batch: BATCH_CMD, simplify: SIMPLIFY, "workflow-authoring": WORKFLOW_AUTHORING });
export const WORKFLOW_SKILLS = Object.freeze(Object.keys(WORKFLOW_SKILL_TEXTS).map((n) => Object.freeze({ ...skillFrom(WORKFLOW_SKILL_TEXTS[n], n, null), builtin: true })));
/** /batch as a local chat gets it: the pull request through the owner's own git and gh. */
export const BATCH_LOCAL_SKILL = Object.freeze({ ...skillFrom(BATCH_LOCAL, "batch", null), builtin: true });
/** The chat's skills with /batch, /simplify and workflow-authoring after them (workflow-authoring only while workflows are on;
 * `local`: a local chat's /batch, whose agents open their pull requests with the owner's own git and gh). */
export function withWorkflowSkills(skills, { workflowsOff = false, local = false } = {}) {
  const out = Array.isArray(skills) ? skills.slice() : [];
  const have = new Set(out.map((s) => String(s.name).toLowerCase()));
  for (const s of WORKFLOW_SKILLS) if (!have.has(s.name) && !(workflowsOff && s.name === "workflow-authoring")) out.push({ ...(local && s.name === "batch" ? BATCH_LOCAL_SKILL : s) });
  return out;
}
/**
 * Whether the conversation is in a run of the built-in /batch: its command note (as runCoder adds it) is there, and the owner
 * has typed nothing since. The app's own notes and the helpers' notifications don't end the run; the owner's next message
 * does, so an ordinary message later in the same chat is back to the ordinary cap.
 */
export const BATCH_MARK = "<command-name>/batch</command-name>\n", BATCH_FIRST_LINE = "Make this change across the codebase, in parallel:";
const isBatchNote = (m) => !!m && m.role === "user" && typeof m.content === "string" && m.content.startsWith(BATCH_MARK) && m.content.slice(0, 600).includes("\n" + BATCH_FIRST_LINE);
const ownerTyped = (m) => !!m && m.role === "user" && m.appNote !== true && !(typeof m.content === "string" && /^(<task-notification>|<command-name>|\(Note from Coder's app)/.test(m.content));
export function batchRunIn(messages) {
  const list = Array.isArray(messages) ? messages : [];
  let at = -1;
  for (let i = list.length - 1; i >= 0; i--) if (isBatchNote(list[i])) { at = i; break; }
  return at >= 0 && !list.slice(at + 1).some(ownerTyped);
}
/**
 * /reload-skills (the reference commands docs: "Re-scan skill and command directories so skills added or changed on disk during
 * the session become available without restarting. Reports how many skills are available and how many were added or removed").
 */
export const isReloadSkills = (text) => /^\/reload-skills\s*$/i.test(String(text || "").trim());
export function reloadSkillsReport(before, after) {
  const a = new Set((Array.isArray(before) ? before : []).map((s) => s && s.name).filter(Boolean));
  const b = new Set((Array.isArray(after) ? after : []).map((s) => s && s.name).filter(Boolean));
  const added = [...b].filter((n) => !a.has(n)), removed = [...a].filter((n) => !b.has(n));
  return { count: b.size, added, removed, text: "Reloaded skills: " + b.size + " available, " + added.length + " added, " + removed.length + " removed." + (added.length ? " Added: " + added.slice(0, 20).join(", ") + "." : "") + (removed.length ? " Removed: " + removed.slice(0, 20).join(", ") + "." : "") };
}
