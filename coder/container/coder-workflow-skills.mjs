/**
 * CODER'S BUILT-IN WORKFLOW SKILLS (2026-12-02): /batch (the reference commands docs: "Orchestrate large-scale changes across a
 * codebase in parallel. Researches the codebase, decomposes the work into 5 to 30 independent units, and presents a plan. Once
 * approved, spawns one background subagent per unit in an isolated worktree. Each subagent implements its unit, runs tests, and
 * opens a PR or reports what happened. Requires a git repository or a WorktreeCreate hook that creates the worktrees"), and
 * workflow-authoring (the reference for writing workflow scripts, "Load the reference for writing dynamic workflow scripts: the
 * script API, resume behavior, quality patterns, and worked examples"; available when workflows are on). In Coder's own words:
 * nothing here names another product, since it is sent to the AI and listed in the page's / menu.
 * A skill of the same name from the repository, the owner or a connector wins (withWorkflowSkills).
 */
import { skillFrom } from "./coder-skills.mjs";

const BATCH_CMD = `---
name: batch
description: Make a large change across the codebase in parallel. Researches the codebase, splits the work into 5 to 30 independent units, and presents a plan; once approved, starts one background agent per unit in its own worktree. Each agent implements its unit, runs the tests, and opens a pull request or reports what happened.
argument-hint: "<instruction>"
disable-model-invocation: true
---
Make this change across the codebase, in parallel: $ARGUMENTS

If no instruction was given, ask the owner what change to make, and stop.

1. **Check where you are.** Run \`git rev-parse --show-toplevel\`. Outside a git repository, go on only when a WorktreeCreate hook is configured (it makes each agent's worktree); otherwise tell the owner that /batch needs a git repository, or a WorktreeCreate hook that creates the worktrees, and stop.
2. **Research.** Explore the code the change touches (glob, grep, read; Explore agents for a large tree) until you know every place it applies and how the tests run.
3. **Split the work** into 5 to 30 independent units. Each unit: a short title, the files or folders it owns, what to change, and how to check it. No two units may change the same file. A change that can't be split that way is not for /batch: say so and offer to do it in this chat instead.
4. **Present the plan** to the owner as a numbered list of units (title, files, check), and ask for approval with ask_user. Change the plan as they say; start nothing until they approve.
5. **Once approved, start one agent per unit**, all in one message: the agent tool with isolation "worktree" and run_in_background true, a description naming the unit, and a complete prompt: the overall change, this unit's title, files and instructions, that it must not touch files outside its unit, and its finishing steps:
   - run the project's tests (or the unit's check) and fix what its change broke;
   - in a git repository: commit on its worktree's branch, push it, and open a pull request with the pull_request tool, its title naming the unit; if it can't open one, say why;
   - outside git: publish its change with the project's own version-control commands, and when it can't open a pull request, report what it published instead;
   - end with a short report: what changed, the test result, and the pull request's link (or what happened instead).
   Agents beyond the job's limit of agents running at once wait for a free slot: start the rest as earlier ones finish.
6. **When every agent has reported**, answer with one line per unit: its title, done or failed, the test result, and its pull request link or what happened. Then the units that failed, with what the owner can do next.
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

export const WORKFLOW_SKILL_TEXTS = Object.freeze({ batch: BATCH_CMD, "workflow-authoring": WORKFLOW_AUTHORING });
export const WORKFLOW_SKILLS = Object.freeze(Object.keys(WORKFLOW_SKILL_TEXTS).map((n) => Object.freeze({ ...skillFrom(WORKFLOW_SKILL_TEXTS[n], n, null), builtin: true })));
/** The chat's skills with /batch and workflow-authoring after them (workflow-authoring only while workflows are on). */
export function withWorkflowSkills(skills, { workflowsOff = false } = {}) {
  const out = Array.isArray(skills) ? skills.slice() : [];
  const have = new Set(out.map((s) => String(s.name).toLowerCase()));
  for (const s of WORKFLOW_SKILLS) if (!have.has(s.name) && !(workflowsOff && s.name === "workflow-authoring")) out.push({ ...s });
  return out;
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
