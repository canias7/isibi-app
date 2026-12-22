import { readFileSync, writeFileSync, renameSync, mkdirSync, realpathSync } from "node:fs";
import { dirname, basename, join } from "node:path";
import { driveMsys, winShown } from "./coder-winpath.mjs";
// CLAUDE CODE'S EnterWorktree, ExitWorktree, SendFeedback AND ReportFindings, AS CODER'S enter_worktree,
// exit_worktree, send_feedback AND report_findings (2026-11-23).
//
// From Claude Code's docs (tools-reference.md: "EnterWorktree tool behavior", "SendFeedback
// tool behavior", the table rows for ExitWorktree and ReportFindings; worktrees.md; the Agent SDK's TypeScript reference for
// each tool's input and output). Coder's differences, said plainly:
//   - Worktrees live on the chat's machine, under the repository's .claude/worktrees/ (Claude Code's own place), on a branch
//     named worktree-<name>. The chat's commands then start there, as after a cd.
//   - ExitWorktree with action "remove" refuses work at risk (uncommitted files, commits not pushed or not on the original
//     branch) unless discard_changes is true, and then asks the owner on a card first (Claude Code 2.1.327 asks too).
//   - SendFeedback: Coder has no Anthropic feedback service. The draft is a card for the owner, kept with the chat, with Copy;
//     nothing is sent anywhere by itself.
//   - EndConversation: Coder has none (the owner, 2026-12-08, removed it on purpose: Grok isn't trained for it, and a misfire
//     would lock the owner's chat).
//   - ReportFindings: the findings as a list card in the chat; Coder's /code-review uses it.
// No Node module here, so the page's tests and the Worker can read the same words.

/** Coder's names and Claude Code's (hooks, rules and permission texts use Claude Code's). */
export const CC_NAMES = Object.freeze({ enter_worktree: "EnterWorktree", exit_worktree: "ExitWorktree", send_feedback: "SendFeedback", report_findings: "ReportFindings" });

/** Where the worktrees go, inside the repository (Claude Code's). */
export const WORKTREE_DIR = ".coder/worktrees";
/** A save's nested repository that is one of Coder's own worktrees (under .claude/worktrees/): kept out of the save without a
 * "Not saved" line, as Claude Code shows none for its worktrees (live test, 2026-11-24). Other nested repositories are still named. */
export const ownWorktreePath = (p) => { const x = String(p || "").replace(/^\.\//, ""); return x.startsWith(WORKTREE_DIR + "/") && x.length > WORKTREE_DIR.length + 1 && !x.split("/").includes(".."); };
/** At most this many draft cards a chat; after that only a count of queued drafts (Claude Code: "at most three cards in a session"). */
export const FEEDBACK_MAX = 3;
/** The owner's queue (src/coder-plugins.mjs): 10 drafts across all chats, the oldest dropped; each expires after 30 days. */
export const FEEDBACK_QUEUE_MAX = 10, FEEDBACK_TTL_DAYS = 30;
/** At most this many findings a call (Claude Code's). */
export const FINDINGS_MAX = 32;
export const LEVELS = Object.freeze(["low", "medium", "high", "xhigh", "max"]);
export const VERDICTS = Object.freeze(["CONFIRMED", "PLAUSIBLE"]);
export const OUTCOMES = Object.freeze(["fixed", "skipped", "no_change_needed"]);
/** Each finding's severity (Claude Code's /code-review marks each finding Important, Pre-existing or Nit; 2026-12-09). */
export const SEVERITIES = Object.freeze(["important", "nit", "pre_existing"]);

// ── WHAT CODER IS TOLD ─────────────────────────────────────────────────────────────────────────────────────────────────
// (Claude Code's own descriptions, word for word where they fit; "the user" is the owner, "session" the chat, and Coder's
// names for its tools. Since 2026-11-30 Coder reads Claude Code's worktree.baseRef, symlinkDirectories and sparsePaths settings. Since
// 2026-11-27 Coder has Claude Code's WorktreeCreate and WorktreeRemove hooks: a WorktreeCreate hook replaces the git step
// and gives the path, and WorktreeRemove hooks remove that worktree; coder-hookevents.mjs and coder-agent.mjs.)
export const ENTER_WORKTREE_DESCRIPTION = `Use this tool ONLY when explicitly instructed to work in a worktree — either by the owner directly, or by project instructions (CODER.md / memory). This tool creates an isolated git worktree and switches the current chat into it.

## When to Use

- The owner explicitly says "worktree" (e.g., "start a worktree", "work in a worktree", "create a worktree", "use a worktree")
- CODER.md or memory instructions direct you to work in a worktree for the current task

## When NOT to Use

- The owner asks to create a branch, switch branches, or work on a different branch — use git commands instead
- The owner asks to fix a bug or work on a feature — use normal git workflow unless worktrees are explicitly requested by the owner or project instructions
- Never use this tool unless "worktree" is explicitly mentioned by the owner or in CODER.md / memory instructions

## Requirements

- Must be in a git repository
- Must not already be in a worktree session when creating a new worktree (\`name\`); switching into another existing worktree via \`path\` is allowed

## Behavior

- In a git repository: creates a new git worktree inside \`${WORKTREE_DIR}/\` on a new branch worktree-<name>. The base ref is governed by the \`worktree.baseRef\` setting: \`fresh\` (default) branches from origin/<default-branch>; \`head\` branches from your current local HEAD
- With a WorktreeCreate hook configured, the hook makes the worktree instead and gives its path (no branch, and .worktreeinclude is not processed)
- Copies the gitignored files that the repository's \`.worktreeinclude\` names (in .gitignore syntax: such as .env) into the new worktree
- Switches the chat's working directory to the new worktree
- Use exit_worktree to leave the worktree mid-chat (keep or remove)

## Entering an existing worktree

Pass \`path\` instead of \`name\` to switch the chat into a worktree that already exists (e.g., one you just created with \`git worktree add\`). On first entry from the launch directory, the path must appear in \`git worktree list\` for this repository, or for a repository nested inside it; other paths are rejected. A path outside \`${WORKTREE_DIR}/\` asks the owner first. exit_worktree will not remove a worktree entered this way outside \`${WORKTREE_DIR}/\`; use \`action: "keep"\` to return to the original directory.

Switching with \`path\` also works when the chat is already in a worktree (the previous worktree is left on disk, untouched, and only the new one is tracked for exit). In that case the target must be a worktree under \`${WORKTREE_DIR}/\` of the same repository.

## Parameters

- \`name\` (optional): A name for a new worktree. To branch from a pull request or merge request, pass its number prefixed with # (such as "#1234"), a GitHub pull request URL, or a GitLab merge request URL: Coder fetches that change's head commit from origin and creates the worktree at \`${WORKTREE_DIR}/pr-<number>\` on the branch pr-<number>. If neither \`name\` nor \`path\` is provided, a random name is generated.
- \`path\` (optional): Path to an existing worktree to enter instead of creating one, of the current repository or of a repository nested inside it. Mutually exclusive with \`name\`.
`;
export const ENTER_WORKTREE_PARAMS = Object.freeze({ type: "object", properties: {
  name: { type: "string", description: "Optional name for a new worktree. Each \"/\"-separated segment may contain only letters, digits, dots, underscores, and dashes; max 64 chars total. A random name is generated if not provided. Or \"#<number>\", a GitHub pull request URL or a GitLab merge request URL, for a worktree pr-<number> at that change's head. Mutually exclusive with `path`." },
  path: { type: "string", description: "Path to an existing worktree to switch into instead of creating a new one. Must appear in `git worktree list` for the current repo. Mutually exclusive with `name`." },
}, additionalProperties: false });

export const EXIT_WORKTREE_DESCRIPTION = `Exit a worktree session created by enter_worktree and return the chat to the original working directory.

## Scope

This tool ONLY operates on worktrees under \`${WORKTREE_DIR}/\` that the chat is in. It will NOT touch:
- Worktrees outside \`${WORKTREE_DIR}/\` (such as ones you created manually with \`git worktree add\` elsewhere)
- The directory you're in if enter_worktree was never called

If called outside a worktree session, the tool is a **no-op**: it reports that no worktree session is active and takes no action. Filesystem state is unchanged.

## When to Use

- The owner explicitly asks to "exit the worktree", "leave the worktree", "go back", or otherwise end the worktree session
- Do NOT call this proactively — only when the owner asks

## Parameters

- \`action\` (required): \`"keep"\` or \`"remove"\`
  - \`"keep"\` — leave the worktree directory and branch intact on disk. Use this if the owner wants to come back to the work later, or if there are changes to preserve.
  - \`"remove"\` — delete the worktree directory, and its branch too unless git refuses the delete. Use this for a clean exit when the work is done or abandoned.
- \`discard_changes\` (optional, default false): only meaningful with \`action: "remove"\`. If the worktree has uncommitted files or commits not on the original branch, the owner is asked on a card to keep or remove it, and their answer decides. Where no card can be shown (auto mode, or an allow rule for it), the tool will REFUSE to remove it unless this is set to \`true\`; if the tool returns an error listing changes, confirm with the owner before re-invoking with \`discard_changes: true\`.

## Behavior

- Restores the chat's working directory to where it was before enter_worktree
- Once exited, enter_worktree can be called again to create a fresh worktree
`;
export const EXIT_WORKTREE_PARAMS = Object.freeze({ type: "object", properties: {
  action: { type: "string", enum: ["keep", "remove"], description: "\"keep\" leaves the worktree and branch on disk; \"remove\" deletes the worktree and, unless git refuses, its branch." },
  discard_changes: { type: "boolean", description: "Required true when action is \"remove\" and the worktree has uncommitted files or unmerged commits. Otherwise the owner is asked on a card; where no card can be shown, the tool refuses and lists them. Set it only after the owner has confirmed." },
}, required: ["action"], additionalProperties: false });


export const SEND_FEEDBACK_DESCRIPTION = "Drafts a feedback report about Coder, covering a product problem or your own behavior in the chat, and queues it for the owner to review. Nothing is sent by you: the draft shows as a card in the chat (1 to review, 2 twice to send it to Coder's makers, 0 to dismiss; it stays queued), and Send transcript decides whether this conversation goes with it. Draft one when a tool or command keeps failing, when you can't help with something the owner asked for, when the owner points out a mistake you made or you notice one, or when the owner asks you to file feedback. Draft less often for a small slip that cost the owner nothing (a typo you fixed at once, a command that worked when run again): those need no report. title: one short line. area: what it is about (a tool's name, \"commands\", \"the page\"…). details: what happened, what was expected, and the steps, plainly; no secrets or keys. Each draft joins the owner's queue (at most " + FEEDBACK_QUEUE_MAX + " across all chats, the oldest dropped; a draft expires after " + FEEDBACK_TTL_DAYS + " days); the owner sees at most " + FEEDBACK_MAX + " draft cards a chat, then only a count of queued drafts.";
export const SEND_FEEDBACK_PARAMS = Object.freeze({ type: "object", properties: {
  title: { type: "string", description: "One short line naming the problem." },
  area: { type: "string", description: "What it is about, e.g. a tool's name." },
  details: { type: "string", description: "What happened, what was expected, and how to make it happen again." },
}, required: ["title", "details"], additionalProperties: false });

export const REPORT_FINDINGS_DESCRIPTION = "Reports code-review findings as a structured list, so the owner sees them as a list card instead of text. Call it when code-review instructions tell you to (the owner's /code-review or /review), once, after you have checked each finding. Order findings most severe first, at most " + FINDINGS_MAX + "; pass an empty array when none survived. Each finding: file (repo-relative path), line (optional, 1-indexed), summary (one sentence stating the defect), failure_scenario (the concrete inputs and state that lead to the wrong output or crash), and optionally short_summary (at most 60 characters), category (a short kebab-case slug such as correctness or test-coverage), severity (important, nit or pre_existing: a defect the change brings in, a minor point, or a problem that was there before the change), verdict (CONFIRMED or PLAUSIBLE, when a verify pass ran) and outcome (fixed, skipped or no_change_needed, only when re-reporting after applying fixes: after you fix reported findings, call report_findings again with every finding and its outcome). level: optional, the effort level of the review. After it, answer in a sentence or two; don't repeat the list.";
export const REPORT_FINDINGS_PARAMS = Object.freeze({ type: "object", properties: {
  level: { type: "string", enum: LEVELS.slice() },
  findings: { type: "array", maxItems: FINDINGS_MAX, items: { type: "object", properties: {
    file: { type: "string" }, line: { type: "integer", minimum: 1 }, summary: { type: "string" }, failure_scenario: { type: "string" },
    short_summary: { type: "string", maxLength: 60 }, category: { type: "string" }, severity: { type: "string", enum: SEVERITIES.slice() },
    verdict: { type: "string", enum: VERDICTS.slice() }, outcome: { type: "string", enum: OUTCOMES.slice() },
  }, required: ["file", "summary", "failure_scenario"], additionalProperties: false } },
}, required: ["findings"], additionalProperties: false });

const fn = (name, description, parameters) => Object.freeze({ type: "function", function: { name, description, parameters } });
export const ENTER_WORKTREE_TOOL = fn("enter_worktree", ENTER_WORKTREE_DESCRIPTION, ENTER_WORKTREE_PARAMS);
export const EXIT_WORKTREE_TOOL = fn("exit_worktree", EXIT_WORKTREE_DESCRIPTION, EXIT_WORKTREE_PARAMS);
export const SEND_FEEDBACK_TOOL = fn("send_feedback", SEND_FEEDBACK_DESCRIPTION, SEND_FEEDBACK_PARAMS);
export const REPORT_FINDINGS_TOOL = fn("report_findings", REPORT_FINDINGS_DESCRIPTION, REPORT_FINDINGS_PARAMS);
export const CC_TOOLS = Object.freeze([REPORT_FINDINGS_TOOL, ENTER_WORKTREE_TOOL, EXIT_WORKTREE_TOOL, SEND_FEEDBACK_TOOL]);

// ── INPUT CHECKS (before any hook, as Claude Code's validation) ────────────────────────────────────────────────────────
const str = (v) => (typeof v === "string" ? v : "");
const oneLine = (v, n) => str(v).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const unknownKeys = (args, keys) => Object.keys(args || {}).filter((k) => !keys.includes(k));

/** A worktree name as Claude Code takes it: segments of [A-Za-z0-9._-], joined by /, at most 64 characters, no . or .. part. */
export function worktreeNameOk(name) {
  const n = String(name || "");
  if (!n || n.length > 64) return false;
  return n.split("/").every((s) => /^[A-Za-z0-9._-]+$/.test(s) && s !== "." && s !== "..");
}
/**
 * A WORKTREE FROM A PULL REQUEST OR MERGE REQUEST (worktrees.md, "Branch from a pull request": "pass --worktree the number
 * prefixed with #, a GitHub pull request URL, or a GitLab merge request URL such as
 * https://gitlab.com/group/repo/-/merge_requests/123. Claude Code fetches that change's head commit from origin and creates the
 * worktree at .claude/worktrees/pr-<number>"; "ignores the host and repository in a URL you pass"). → { number, kind } with
 * kind "pr" (a pull request URL), "mr" (a merge request URL) or "any" (#<n>), or null. 2026-12-02.
 */
export function prRefOf(text) {
  const t = String(text || "").trim();
  let m = /^#(\d{1,9})$/.exec(t);
  if (m) return { number: Number(m[1]), kind: "any" };
  m = /^https?:\/\/[^\s/]+\/[^\s]+?\/pull\/(\d{1,9})(?:[/?#][^\s]*)?$/.exec(t);
  if (m) return { number: Number(m[1]), kind: "pr" };
  m = /^https?:\/\/[^\s/]+\/[^\s]+?\/-\/merge_requests\/(\d{1,9})(?:[/?#][^\s]*)?$/.exec(t);
  if (m) return { number: Number(m[1]), kind: "mr" };
  return null;
}
/** The worktree's (and its branch's) name for a PR/MR: pr-<number>. */
export const prWorktreeName = (pr) => "pr-" + pr.number;
/**
 * Which refs to fetch for a PR/MR, by origin's host (worktrees.md): github.com → pull/<n>/head; gitlab.com →
 * merge-requests/<n>/head; any other host: pull/ for a pull request URL, merge-requests/ for a merge request URL, and
 * whichever exists for a # number.
 */
export function prFetchRefs(pr, originUrl = "") {
  const host = (/^(?:[a-z+]+:\/\/)?(?:[^@/\s]+@)?([^:/\s]+)/i.exec(String(originUrl || "").trim()) || [])[1] || "";
  const h = host.toLowerCase(), n = pr.number;
  const gh = "pull/" + n + "/head", gl = "merge-requests/" + n + "/head";
  if (h === "github.com") return [gh];
  if (h === "gitlab.com") return [gl];
  return pr.kind === "pr" ? [gh] : pr.kind === "mr" ? [gl] : [gh, gl];
}
export const prFetchFailedText = (n) => "Error creating worktree: Failed to fetch PR/MR #" + n + " from origin. The fetch never waits for input: if git would ask for a password or a key, it fails instead.";
export const prAmbiguousText = (n) => "Cannot use PR/MR #" + n + ": origin has both pull/" + n + "/head and merge-requests/" + n + "/head at different commits. Pass the pull request URL or the merge request URL instead of the number.";
/** Shell (in enterNewScript) that fetches a PR/MR's head from origin with no prompt and sets $__from to its commit. */
export function prFetchShell(pr) {
  const n = pr.number;
  // (Each ref a quoted word of its own, never a list in a variable split by the shell: zsh does not split one. 2026-12-14.)
  const each = (refs) => refs.map((r) => "__prf " + shq(r)).join("; ");
  return [
    "__ou=$(git -C \"$__main\" remote get-url origin 2>/dev/null || true); __pf=''; __amb=0",
    "__prf() { if __s=$(GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND='ssh -oBatchMode=yes' git -C \"$__main\" fetch -q origin \"$1\" 2>/dev/null && git -C \"$__main\" rev-parse -q --verify 'FETCH_HEAD^{commit}' 2>/dev/null); then if [ -z \"$__pf\" ]; then __pf=$__s; elif [ \"$__s\" != \"$__pf\" ]; then __amb=1; fi; fi; }",
    "case \"$__ou\" in *github.com[:/]*) " + each(prFetchRefs(pr, "https://github.com/")) + ";; *gitlab.com[:/]*) " + each(prFetchRefs(pr, "https://gitlab.com/")) + ";; *) " + each(prFetchRefs(pr, "")) + ";; esac",
    "if [ \"$__amb\" = 1 ]; then echo \"" + MARK + " ERR " + prAmbiguousText(n) + "\"; exit 3; fi",
    "if [ -z \"$__pf\" ]; then echo \"" + MARK + " ERR " + prFetchFailedText(n) + "\"; exit 3; fi",
    "__from=$__pf",
  ].join("\n");
}
/** A random name for a new worktree. */
export const randomWorktreeName = (rand = Math.random) => "wt-" + Math.floor(rand() * 0xffffff).toString(16).padStart(6, "0");

/**
 * CLAUDE CODE'S worktree SETTINGS (settings-reference "worktree", worktrees.md "Customize worktree creation"; 2026-11-30):
 * `baseRef` "fresh" (default: branch from origin/<default-branch>) or "head" (the current local HEAD); `symlinkDirectories`
 * (folders of the main checkout linked into each new worktree instead of copied); `sparsePaths` (git sparse-checkout: only
 * these folders plus the root's files). "Any file"; lists merge across the settings files, the later file's baseRef wins.
 * bgIsolation and location are not read: Coder has no background sessions or desktop SSH sessions.
 */
export const WORKTREE_LIST_MAX = 50;
export const relDirOk = (d) => typeof d === "string" && d.length > 0 && d.length <= 400 && !d.startsWith("/") && !/[\u0000-\u001f\u007f]/.test(d)
  && d.replace(/\/+$/, "").split("/").every((s) => s && s !== "." && s !== "..");
export function worktreeSettingsFrom(j, prev = null) {
  const out = { baseRef: (prev && prev.baseRef) || "", symlinkDirectories: [...((prev && prev.symlinkDirectories) || [])], sparsePaths: [...((prev && prev.sparsePaths) || [])] };
  const w = j && typeof j.worktree === "object" && j.worktree && !Array.isArray(j.worktree) ? j.worktree : null;
  if (!w) return out;
  if (w.baseRef === "fresh" || w.baseRef === "head") out.baseRef = w.baseRef;
  for (const k of ["symlinkDirectories", "sparsePaths"]) if (Array.isArray(w[k])) for (const d of w[k]) { const v = typeof d === "string" ? d.trim().replace(/^\.\//, "").replace(/\/+$/, "") : ""; if (relDirOk(v) && !out[k].includes(v) && out[k].length < WORKTREE_LIST_MAX) out[k].push(v); }
  return out;
}
/**
 * A `git status --porcelain` filter (stdin to stdout) that drops each untracked entry that is a link from the worktree
 * (`top`, a shell expression) to the same path in the main checkout (`$__main`): a folder worktree.symlinkDirectories linked
 * in is never work at risk, even when .gitignore's `node_modules/` (a folder pattern) doesn't match the link.
 */
// (The pattern opens with its own "(": the Mac's own bash, 3.2, can't read a case pattern's lone ")" inside $( ), where this
// filter runs, and the whole cleanup script failed there ("syntax error near unexpected token `;;'"), so a helper's worktree
// that changed nothing was always kept. POSIX allows the "(", and every shell takes it. HL10, 2026-12-21.)
export const dropLinked = (top) => "while IFS= read -r __l; do case \"$__l\" in ('?? '*) __p=${__l#?? }; __p=${__p%/}; if [ -L \"" + top + "/$__p\" ] && [ \"$(readlink -- \"" + top + "/$__p\")\" = \"$__main/$__p\" ]; then continue; fi;; esac; printf '%s\\n' \"$__l\"; done";
/** Whether a new worktree branches from the remote's default branch (Claude Code's default) rather than the local HEAD. */
export const freshBase = (cfg) => !(cfg && cfg.baseRef === "head");
/** The refs a "fresh" worktree tries, in order: origin/HEAD, then origin/<the chat's base branch>, origin/main, origin/master; else HEAD. */
export const freshRefs = (defaultBranch = "") => [...new Set(["refs/remotes/origin/HEAD", ...(/^[A-Za-z0-9._/-]{1,200}$/.test(defaultBranch) && !defaultBranch.includes("..") ? ["refs/remotes/origin/" + defaultBranch] : []), "refs/remotes/origin/main", "refs/remotes/origin/master"])];

export function checkEnterWorktree(args) {
  const a = args && typeof args === "object" ? args : {};
  const extra = unknownKeys(a, ["name", "path"]);
  if (extra.length) return { error: "error: unknown parameter " + extra.map((k) => "`" + k + "`").join(", ") };
  if (a.name !== undefined && typeof a.name !== "string") return { error: "error: name must be a string" };
  if (a.path !== undefined && typeof a.path !== "string") return { error: "error: path must be a string" };
  if (str(a.name).trim() && str(a.path).trim()) return { error: "error: name and path are mutually exclusive" };
  // (#1234, a pull request URL or a merge request URL: the worktree pr-<number>, from that change's head. 2026-12-02.)
  const pr = str(a.name).trim() ? prRefOf(a.name) : null;
  if (pr) return { args: { name: prWorktreeName(pr), pr } };
  if (str(a.name).trim() && !worktreeNameOk(a.name.trim())) return { error: "error: Invalid worktree name: use letters, digits, dots, underscores and dashes, with / between parts, at most 64 characters" };
  return { args: { ...(str(a.name).trim() ? { name: a.name.trim() } : {}), ...(str(a.path).trim() ? { path: a.path.trim() } : {}) } };
}
export function checkExitWorktree(args) {
  const a = args && typeof args === "object" ? args : {};
  const extra = unknownKeys(a, ["action", "discard_changes"]);
  if (extra.length) return { error: "error: unknown parameter " + extra.map((k) => "`" + k + "`").join(", ") };
  if (a.action !== "keep" && a.action !== "remove") return { error: "error: action must be \"keep\" or \"remove\"" };
  if (a.discard_changes !== undefined && typeof a.discard_changes !== "boolean") return { error: "error: discard_changes must be true or false" };
  return { args: { action: a.action, ...(a.discard_changes === true ? { discard_changes: true } : {}) } };
}
export function checkSendFeedback(args) {
  const a = args && typeof args === "object" ? args : {};
  const title = oneLine(a.title, 200), details = str(a.details).replace(/\r\n?/g, "\n").trim().slice(0, 8000), area = oneLine(a.area, 80);
  if (!title) return { error: "error: give a title" };
  if (!details) return { error: "error: give the details" };
  return { args: { title, details, ...(area ? { area } : {}) } };
}
/** One finding as the card and Coder's answer take it, or a string saying what is wrong with it. */
export function cleanFinding(f, i = 0) {
  if (!f || typeof f !== "object" || Array.isArray(f)) return "finding " + (i + 1) + " is not an object";
  const file = oneLine(f.file, 500).replace(/^\.\//, ""), summary = oneLine(f.summary, 1000), scenario = str(f.failure_scenario).replace(/\s+/g, " ").trim().slice(0, 3000);
  if (!file) return "finding " + (i + 1) + " needs file";
  if (!summary) return "finding " + (i + 1) + " needs summary";
  if (!scenario) return "finding " + (i + 1) + " needs failure_scenario";
  const line = Number(f.line);
  const out = { file, summary, failure_scenario: scenario };
  if (f.line !== undefined && f.line !== null) { if (!Number.isInteger(line) || line < 1) return "finding " + (i + 1) + ": line must be a whole number from 1"; out.line = line; }
  const short = oneLine(f.short_summary, 200); if (short) out.short_summary = short.slice(0, 60);
  const cat = oneLine(f.category, 60).toLowerCase(); if (cat) { if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cat)) return "finding " + (i + 1) + ": category must be a short kebab-case slug"; out.category = cat; }
  if (f.severity !== undefined) { if (!SEVERITIES.includes(f.severity)) return "finding " + (i + 1) + ": severity must be important, nit or pre_existing"; out.severity = f.severity; }
  if (f.verdict !== undefined) { if (!VERDICTS.includes(f.verdict)) return "finding " + (i + 1) + ": verdict must be CONFIRMED or PLAUSIBLE"; out.verdict = f.verdict; }
  if (f.outcome !== undefined) { if (!OUTCOMES.includes(f.outcome)) return "finding " + (i + 1) + ": outcome must be fixed, skipped or no_change_needed"; out.outcome = f.outcome; }
  return out;
}
export function checkReportFindings(args) {
  const a = args && typeof args === "object" ? args : {};
  if (!Array.isArray(a.findings)) return { error: "error: findings must be an array (empty when none survived)" };
  if (a.findings.length > FINDINGS_MAX) return { error: "error: at most " + FINDINGS_MAX + " findings a call" };
  if (a.level !== undefined && !LEVELS.includes(a.level)) return { error: "error: level must be one of " + LEVELS.join(", ") };
  const findings = [];
  for (let i = 0; i < a.findings.length; i++) { const f = cleanFinding(a.findings[i], i); if (typeof f === "string") return { error: "error: " + f }; findings.push(f); }
  return { args: { findings, ...(a.level ? { level: a.level } : {}) } };
}
export const CC_INPUT_CHECKS = Object.freeze({ enter_worktree: checkEnterWorktree, exit_worktree: checkExitWorktree, send_feedback: checkSendFeedback, report_findings: checkReportFindings });

// ── WHAT THE TOOLS ANSWER ──────────────────────────────────────────────────────────────────────────────────────────────
/** report_findings' answer to Coder (Claude Code's output carries the count and the findings back). */
export function findingsResult(args) {
  const n = args.findings.length;
  // (Claude Code's ReportFindingsOutput: { count, level?, findings }, then Coder's line.)
  return JSON.stringify({ count: n, ...(args.level ? { level: args.level } : {}), findings: args.findings }) + "\n" + (n ? "Reported " + n + " finding" + (n === 1 ? "" : "s") + " to the owner as a list card. Don't repeat the list in your answer." : "Reported no findings to the owner. Say so in a sentence.");
}
/** The findings as plain text (the card's Copy, and the hooks' tool_response). */
export function findingsText(findings) {
  return findings.map((f, i) => (i + 1) + ". " + f.file + (f.line ? ":" + f.line : "") + (f.category ? " [" + f.category + "]" : "") + (f.severity ? " (" + f.severity + ")" : "") + " — " + f.summary + "\n   " + f.failure_scenario).join("\n");
}
/** send_feedback's answer when the chat already showed its three cards (the draft is queued, shown only as a count). */
export const feedbackQuietText = (queued) => "Draft queued for the owner's review (" + queued + " in the queue). This chat already showed " + FEEDBACK_MAX + " draft cards, so the owner sees only the count. Nothing has been sent.";
/** send_feedback's answer to Coder. */
export const FEEDBACK_QUEUED = "Draft saved for the owner's review as a card in the chat. Nothing has been sent; the owner decides whether to send it.";

// ── WORKTREES, ON THE CHAT'S MACHINE ───────────────────────────────────────────────────────────────────────────────────
/** A shell word, single-quoted. */
export const shq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
/**
 * CODER'S OWN WORKTREE SCRIPTS RUN IN sh, NEVER IN THE PERSON'S SHELL (2026-12-14, the tool audit's RED-5). They are sent
 * through the chat's shell, which on a Mac is zsh, and zsh reads a script differently from sh: it does not split an unquoted
 * variable into words (git got `--no-track -b <branch>` as one argument, so enter_worktree could never make a worktree
 * there), and a pattern that matches no file stops the command. Claude Code runs its own scripts with `sh -c` on macOS and
 * Linux, whatever `$SHELL` is (hooks reference: "The command string is passed to a shell: sh -c on macOS and Linux"). So each
 * script's text is one quoted argument to /bin/sh (plain `sh` where there is no /bin/sh), and the person's shell only starts
 * it. `move`: the script may change the chat's folder (entering or leaving a worktree), so sh says where it ended
 * (SH_PWD_MARK, by a trap, on any way out) and the person's shell goes there; that line is taken out of the output. The
 * few words the person's shell reads itself are quoted and start with a backslash, so no alias of theirs stands in.
 */
export const SH_PWD_MARK = "@@CODER-WTPWD";
export function viaSh(body, { move = false } = {}) {
  const pick = "__cws=/bin/sh; [ -x \"$__cws\" ] || __cws=sh";
  if (!move) return "{ " + pick + "; \"$__cws\" -c " + shq(body) + "; }";
  const inner = "trap 'printf \"%s\\n\" \"" + SH_PWD_MARK + " $(pwd -P 2>/dev/null || pwd 2>/dev/null)\"' EXIT\n" + body;
  return [
    pick + "; __cwo=$(\"$__cws\" -c " + shq(inner) + "); __cwc=$?",
    "__cwd=$(\\printf '%s\\n' \"$__cwo\" | \\sed -n 's/^" + SH_PWD_MARK + " //p')",
    "\\printf '%s\\n' \"$__cwo\" | \\sed '/^" + SH_PWD_MARK + " /d'",
    "if [ -n \"$__cwd\" ] && [ \"$__cwd\" != \"$(\\pwd -P 2>/dev/null)\" ]; then \\cd -- \"$__cwd\" || __cwc=3; fi",
    "[ \"$__cwc\" = 0 ] || exit \"$__cwc\"",
  ].join("\n");
}
/**
 * GIT'S OWN REASON, FROM ITS BEGINNING (2026-12-14, the audit's YELLOW-10; Claude Code 2.1.321: a worktree that couldn't be
 * set up "now shows the error from its beginning, not an internal tag or its last 200 characters"; the desktop app: "Fix the
 * cause that the card shows in its details"). A shell function for the scripts: `__why "<what git printed>"` prints it on
 * one line, at most WHY_MAX characters, or "git gave no reason" when it printed nothing. `__err "<what failed>" "<output>"`
 * prints the ERR mark with it (printf, so a backslash in git's words stays as it is).
 */
export const WHY_MAX = 500;
const WHY_FN = "__why() { __w=$(printf '%s' \"$1\" | tr '\\r\\n\\t' '   ' | sed 's/  */ /g; s/^ //; s/ $//' | cut -c1-" + WHY_MAX + "); printf '%s' \"${__w:-git gave no reason}\"; }\n"
  + "__err() { printf '%s\\n' \"" + "@@CODER-WT" + " ERR $1: $(__why \"$2\")\"; }\n";
/**
 * THE MAIN CHECKOUTS A WORKTREE SUBAGENT'S COMMANDS MUST STAY OUT OF (Claude Code: "This working-directory check covers the whole
 * repository containing the directory you launched Claude Code from. When your session runs in a linked worktree of its own,
 * the check also covers the main checkout that worktree is linked from"): the chat's checkout, and, when that is itself under
 * <main>/.claude/worktrees/, that main checkout too. 2026-11-28.
 */
export function protectedCheckouts(top) {
  const t = String(top || "").replace(/[\\/]+$/, "");
  if (!t) return [];
  // (A GitHub chat's own folder, ~/.coder/worktrees/<owner>__<repo>/<id>, is a worktree of the copy in ~/.coder/repos: that copy is
  // its main checkout, not the home folder above it. GH17, 2026-12-22.)
  const gh = /^(.*)[\\/]\.coder[\\/]worktrees[\\/]([A-Za-z0-9-]+__[A-Za-z0-9_.-]+)[\\/][^\\/]+$/.exec(t);
  if (gh) return [t, gh[1] + "/.coder/repos/" + gh[2]];
  const at = t.replace(/\\/g, "/").lastIndexOf("/" + WORKTREE_DIR + "/");
  return at > 0 ? [t, t.slice(0, at)] : [t];
}
const normAbs = (p) => { const out = []; for (const part of String(p).split("/")) { if (!part || part === ".") continue; if (part === "..") out.pop(); else out.push(part); } return "/" + out.join("/"); };
/**
 * ONE SPELLING FOR A FOLDER, SO TWO OF THEM CAN BE COMPARED (GH26, 2026-12-22). On Windows git says D:/a/proj, the tools D:\a\proj
 * and Git Bash /d/a/proj, in any case of letters: all are read as /d/a/proj, as the file rules read them (coder-winpath.mjs
 * driveMsys). A chat is on Windows when any of the folders compared is a drive path; elsewhere nothing changes.
 */
const place = (p, win) => { const v = normAbs(driveMsys(p) || (win ? String(p).replace(/\\/g, "/").replace(/^\/cygdrive\/(?=[A-Za-z](?:\/|$))/i, "/") : p)); return win ? v.toLowerCase() : v; };
const anyDrive = (...ps) => ps.some((p) => !!driveMsys(p));
export const samePlace = (a, b) => { if (!a || !b) return false; const win = anyDrive(a, b); return place(a, win) === place(b, win); };
/** Whether `p` is the folder `dir` or inside it, in any spelling. */
export const placeIn = (p, dir) => { if (!p || !dir) return false; const win = anyDrive(p, dir), a = place(p, win), d = place(dir, win); return a === d || a.startsWith(d === "/" ? d : d + "/"); };
/** Where a path really is (links followed, Windows' short names written out); the part that isn't there yet stays as it is. "" when it can't be told. */
export function realPlace(p) {
  const win = process.platform === "win32", m = win ? /^\/([A-Za-z])(\/.*)?$/.exec(p) : null;
  if (win && !m) return "";
  let at = m ? m[1].toUpperCase() + ":" + (m[2] || "/") : p, rest = [];
  for (let i = 0; i < 100; i++) {
    try { const r = realpathSync.native(at); return rest.length ? join(r, ...rest) : r; } catch { /* its parent */ }
    const up = dirname(at); if (up === at) return "";
    rest = [basename(at), ...rest]; at = up;
  }
  return "";
}
/** What the isolation checks ask of a path: is it in one of the main checkouts (and not in the worktree), and which. */
function placesOf(wt, mains, { home = "", real = realPlace } = {}) {
  const win = anyDrive(wt, ...mains);
  const w = place(wt, win), ms = mains.map((m) => ({ m, p: place(m, win) })).filter((x) => x.p !== "/" && x.p !== w);
  const isIn = (a, d) => a === d || a.startsWith(d + "/");
  let reals = null;
  const realOf = (p) => { try { const r = real(p); return r ? place(r, win) : ""; } catch { return ""; } };
  const mainAt = (p) => {
    const a = place(p, win);
    if (isIn(a, w)) return null;
    const hit = ms.find((x) => isIn(a, x.p));
    if (hit) return hit;
    // (By another name of the same folder: a link, /tmp for a Mac's /private/tmp, a Windows short name.)
    const r = realOf(win ? driveMsys(p) || p : a);
    if (!r || r === a) return null;
    reals = reals || { w: realOf(win ? driveMsys(wt) || wt : w) || w, ms: ms.map((x) => realOf(win ? driveMsys(x.m) || x.m : x.p) || x.p) };
    if (isIn(r, w) || isIn(r, reals.w)) return null;
    const k = reals.ms.findIndex((x) => isIn(r, x));
    return k < 0 ? null : ms[k];
  };
  const homeDir = (driveMsys(home) || home || "/root").replace(/\/+$/, "");
  return {
    any: ms.length > 0,
    inMain: (p) => !!mainAt(p),
    mainOf: (p) => shownPlace((mainAt(p) || ms[0]).m, win),
    shown: (p) => shownPlace(p, win),
    abs: (p, here) => { let v = String(p || "").trim().replace(/^["']|["']$/g, "").replace(/^~(?=[\\/]|$)/, () => homeDir); v = driveMsys(v) || (win ? v.replace(/\\/g, "/") : v); return normAbs(v.startsWith("/") ? v : (driveMsys(here) || here) + "/" + v); },
  };
}
const shownPlace = (p, win) => (win ? winShown(driveMsys(p) || String(p), ["C:/"]) : normAbs(p));
/**
 * CLAUDE CODE'S ISOLATION CHECKS FOR A COMMAND OF A SUBAGENT IN ITS OWN WORKTREE (worktrees.md "How Claude Code enforces
 * isolation"): "Git redirects: ... blocks a Bash or Monitor command that redirects git into the main checkout. The redirect can
 * come through git -C, --git-dir, a GIT_DIR or GIT_WORK_TREE variable, or a cd into the main checkout before running git";
 * "Command shape: ... blocks a Bash or Monitor command when it can't verify from the command text that any git the command runs
 * stays inside the worktree ... when the command name is computed at runtime ... or when an expansion such as ${!name} or
 * ${ command; } could run a command the text doesn't spell out". `wt`: the worktree, `mains`: protectedCheckouts. → null (it
 * may run) or the refusal's text. Commands that write files without git (cp, a redirect) are not its business, as in Claude Code.
 */
export function worktreeCommandCheck(command, { wt = "", mains = [], who = "subagent", home = "", cwd = "", real = realPlace } = {}) {
  const cmd = String(command || "");
  const w0 = String(wt || "").replace(/\/+$/, "");
  if (!w0 || !Array.isArray(mains) || !mains.length) return null;
  const at = placesOf(w0, mains, { home, real }), { inMain, mainOf } = at, w = at.shown(w0);
  if (!at.any) return null;
  const head = "This " + (who === "session" ? "session" : "subagent") + " is isolated in the worktree " + w + ", but ";
  const tail = " Run git on your worktree only, from " + w + ".";
  // (Command shape: a command name computed at runtime, an indirect or command-running expansion, eval, or a shell run on text.)
  const starts = "(?:^|[;&|(){}\\n]|\\b(?:then|do|else|elif|exec|command|builtin|xargs|time|nohup|env|sudo)\\s)\\s*";
  const shape = [
    [new RegExp(starts + "(?:[A-Za-z_][A-Za-z0-9_]*=\\S*\\s+)*[\"']?(?:\\$[A-Za-z_{(]|`)"), "its command name is computed at runtime"],
    [/\$\{!/, "it uses an indirect expansion (${!name})"],
    [/\$\{[ \t\n|]/, "it uses a ${ command; } expansion"],
    [new RegExp(starts + "eval\\b"), "it runs text through eval"],
  ];
  if (/\bgit\b|\$|`|\beval\b/.test(cmd)) for (const [re, why] of shape) if (re.test(cmd)) return head + "this command is too complex to verify that its git stays inside the worktree: " + why + ". Refusing to run it. Split it into plain, separate commands without computed command names, and run them from " + w + ".";
  // (Changelog: "an isolated worktree session or agent is now refused git bisect run, git maintenance register|start and
  // scalar's set-up commands, and is told what still works"; "Changed subagents isolated in a worktree to refuse, in any
  // repository, some git commands in Bash that can rewrite branches shared with your checkout; sessions are not affected".)
  const blocked = isolationBlockedGit(cmd, who === "session" ? "session" : "subagent");
  if (blocked) return head + "this command " + blocked.why + ". Refusing to run it — " + blocked.works + " Run it from " + w + ".";
  if (!/\bgit\b/.test(cmd) && !/\bGIT_(?:DIR|WORK_TREE)\b/.test(cmd)) return null;
  // (Git redirects: the folder each part names, read from the command text; relative ones from the folder a cd left it in.)
  let here = cwd && !inMain(cwd) ? cwd : w0;
  const abs = (p) => at.abs(p, here);
  const parts = cmd.split(/(?:&&|\|\||;|\||\n)/);
  for (const raw of parts) {
    const part = raw.trim();
    const cd = /^[({\s]*(?:cd|pushd)\s+(?:--\s+)?("[^"]*"|'[^']*'|[^\s)]+)/.exec(part);
    if (cd) { here = abs(cd[1]); continue; }
    for (const m of part.matchAll(/\b(GIT_DIR|GIT_WORK_TREE)=("[^"]*"|'[^']*'|\S+)/g)) if (inMain(abs(m[2]))) return head + "this command points git at the main checkout " + mainOf(abs(m[2])) + " through " + m[1] + "." + tail;
    if (!/\bgit\b/.test(part)) continue;
    for (const m of part.matchAll(/\bgit\b((?:\s+-[^\s]+(?:\s+(?!-)("[^"]*"|'[^']*'|\S+))?)*)/g)) {
      const opts = m[1] || "";
      for (const o of opts.matchAll(/(?:^|\s)(-C|--git-dir|--work-tree)(?:=|\s+)("[^"]*"|'[^']*'|\S+)/g)) if (inMain(abs(o[2]))) return head + "this command points git at the main checkout " + mainOf(abs(o[2])) + " with " + o[1] + "." + tail;
    }
    if (inMain(here)) return head + "this command runs git in the main checkout " + mainOf(here) + " (a cd into it before git)." + tail;
  }
  return null;
}
/**
 * THE GIT AN ISOLATED WORKTREE MAY NOT RUN (changelog, 2026-12-01 worktree parity): for a session or an agent, `git bisect
 * run`, `git maintenance register|start` and scalar's set-up commands (register, clone, reconfigure), each told what still
 * works; for a subagent in its own worktree only ("sessions are not affected"), the commands that can rewrite branches shared
 * with the checkout: `git branch` deleting, moving, copying or forcing one, `git update-ref`, `git symbolic-ref <name> <ref>`,
 * `git checkout -B`, `git switch -C`, `git rebase --update-refs`, and `git push` / `git fetch` into this repository (`.`).
 * → { why, works } or null.
 */
const GIT_OPT_WITH_VALUE = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace", "--super-prefix", "--config-env"]);
const WORKS_MAINT = "a worktree-isolated agent doesn't set up scheduled work for the whole repository. Plain git commands in your worktree still work, and `git maintenance run` does a one-off pass.";
const WORKS_BRANCH = "a worktree-isolated subagent doesn't rewrite branches shared with the checkout. Commit, reset or rebase your worktree's own branch; leave other branches as they are.";
export function isolationBlockedGit(command, who = "subagent") {
  for (const raw of String(command || "").split(/(?:&&|\|\||;|\||\n|\(|\))/)) {
    const toks = raw.trim().split(/\s+/).filter(Boolean).map((t) => t.replace(/^["']|["']$/g, ""));
    const i = toks.findIndex((t) => /(?:^|\/)(?:git|scalar)$/.test(t));
    if (i < 0) continue;
    if (/scalar$/.test(toks[i])) {
      const sub = toks.slice(i + 1).find((t) => !t.startsWith("-")) || "";
      if (["register", "clone", "reconfigure"].includes(sub)) return { why: "runs scalar " + sub + ", which sets up scheduled maintenance for the repository", works: WORKS_MAINT };
      continue;
    }
    let j = i + 1;
    while (j < toks.length && toks[j].startsWith("-")) { if (GIT_OPT_WITH_VALUE.has(toks[j])) j++; j++; }
    const sub = toks[j] || "", rest = toks.slice(j + 1);
    const plain = rest.filter((t) => !t.startsWith("-"));
    if (sub === "bisect" && plain[0] === "run") return { why: "runs git bisect run, which runs a command at each commit it checks out", works: "a worktree-isolated agent steps through a bisect itself. git bisect start, good, bad, skip and reset still work: check each commit yourself between steps." };
    if (sub === "maintenance" && (plain[0] === "register" || plain[0] === "start")) return { why: "runs git maintenance " + plain[0] + ", which sets up scheduled maintenance for the repository", works: WORKS_MAINT };
    if (who === "session") continue;
    const flag = (re) => rest.find((t) => re.test(t));
    let f = "";
    if (sub === "branch") f = flag(/^(?:--delete|--move|--copy|--force|-[a-zA-Z]*[dDmMcCf][a-zA-Z]*)$/) || "";
    else if (sub === "update-ref") f = "update-ref";
    else if (sub === "symbolic-ref" && plain.length >= 2) f = "symbolic-ref";
    else if (sub === "checkout") f = flag(/^-B$/) || "";
    else if (sub === "switch") f = flag(/^(?:-C|--force-create)$/) || "";
    else if (sub === "rebase") f = flag(/^--update-refs$/) || "";
    else if ((sub === "push" || sub === "fetch") && plain[0] === ".") f = ".";
    if (f) return { why: "can rewrite branches shared with your checkout (git " + sub + (f === sub ? "" : " " + f) + ")", works: WORKS_BRANCH };
  }
  return null;
}
/**
 * CLAUDE CODE'S ISOLATION FOR A SESSION MOVED INTO A WORKTREE (recheck 2, 2026-12-01; worktrees.md "How Claude Code enforces
 * isolation"): "A session becomes isolated when you start it with --worktree but not --tmux, or Claude moves it with
 * EnterWorktree. The same enforcement covers every subagent Claude spawns from the isolated session." Its four checks: "File
 * edits: Claude Code blocks an Edit, Write, or NotebookEdit that targets a path in the main checkout"; "Command working
 * directory: ... blocks a Bash, PowerShell, or Monitor command whose working directory resolves to the main checkout, or whose
 * working directory it can't verify stays outside it"; git redirects and command shape (worktreeCommandCheck). "For PowerShell
 * commands, Claude Code applies only the working-directory check." `name`: Coder's tool (a monitor or PowerShell call is
 * "bash" here, `ps` for PowerShell), `wt`: the worktree, `mains`: the main checkouts. → null (it may run) or the refusal.
 */
export const EDIT_TOOL_NAMES = new Set(["write", "edit", "multi_edit", "notebook_edit"]);
export function sessionIsolationCheck(name, args, { wt = "", mains = [], ps = false, home = "", cwd = "", real = realPlace } = {}) {
  if (!wt || !Array.isArray(mains) || !mains.length || !args || typeof args !== "object") return null;
  const at = placesOf(wt, mains, { home, real }), { inMain, mainOf } = at, w = at.shown(wt);
  if (!at.any) return null;
  // (`cwd`: the folder the chat's commands are in, where a short path counts from; the worktree's own when not given.)
  const from = cwd && !inMain(cwd) ? cwd : wt;
  const head = "This session is isolated in the worktree " + w + ", but ";
  if (EDIT_TOOL_NAMES.has(name)) {
    for (const k of ["file_path", "path", "notebook_path"]) {
      const v = typeof args[k] === "string" && args[k].trim() ? at.abs(args[k], from) : "";
      if (v && inMain(v)) return head + "this edit targets " + at.shown(v) + " in the main checkout " + mainOf(v) + ". Refusing it — a worktree-isolated session edits files in its own worktree. Make the change in " + w + " instead; to change the main checkout's copy, the owner edits it there.";
    }
    return null;
  }
  if (name !== "bash" || typeof args.command !== "string") return null;
  const cmd = args.command;
  let here = from;
  for (const raw of cmd.split(/(?:&&|\|\||;|\||\n)/)) {
    const cd = (ps ? /^[({\s]*(?:cd|chdir|pushd|Set-Location|sl|Push-Location)\s+(?:-(?:Literal)?Path\s+)?("[^"]*"|'[^']*'|[^\s)]+)/i : /^[({\s]*(?:cd|pushd|Set-Location|sl)\s+(?:--\s+|-Path\s+)?("[^"]*"|'[^']*'|[^\s)]+)/).exec(raw);
    if (!cd) continue;
    const t = cd[1].replace(/^["']|["']$/g, "");
    if (/[$`]/.test(t) || /^~[^/]/.test(t)) return head + "this command's working directory can't be verified to stay outside the main checkout (it changes folder to " + t + "). Refusing to run it. Use a literal folder inside " + w + ".";
    here = at.abs(t, here);
    if (inMain(here)) return head + "this command's working directory resolved to the shared checkout " + mainOf(here) + ". Refusing to run it — a worktree-isolated session's commands run in its own worktree. Run it from " + w + ".";
  }
  return ps ? null : worktreeCommandCheck(cmd, { wt, mains, who: "session", home, cwd: from, real });
}
/** The marks the scripts print for Coder's loop (each on its own line). */
export const MARK = "@@CODER-WT";
/**
 * Shared start of the scripts: the repository's top; `__main`, the folder whose .coder/worktrees holds the chat's worktrees;
 * `__repo`, the repository's own main checkout; `__inwt`, whether the commands are in a linked worktree; `__mine`, whether that is
 * one of Coder's, under .coder/worktrees of another checkout of the same repository.
 * A CHAT OPENED IN A LINKED WORKTREE (GH17, 2026-12-22): a chat started on a GitHub repository works in a worktree of its own
 * already (~/.coder/worktrees/<owner>__<repo>/<id>), and a person may open one they made by hand. That folder is the chat's
 * project, not a worktree it entered, so `__main` is that folder itself and a new worktree goes in its own .coder/worktrees, inside
 * the folder the person trusts (Claude Code: "Inside a worktree, "head" resolves to that worktree's HEAD").
 */
const FACTS = [
  "__top=$(git rev-parse --show-toplevel 2>/dev/null) || { echo \"" + MARK + " ERR not in a git repository\"; exit 3; }",
  "__common=$(git -C \"$__top\" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)",
  "__gd=$(git -C \"$__top\" rev-parse --path-format=absolute --git-dir 2>/dev/null)",
  "__inwt=0; __mine=0; [ \"$__common\" != \"$__gd\" ] && __inwt=1",
  // (The main checkout. A repository whose git folder is its own .git: that folder's parent. On Coder's machines the git
  // folder is root's, kept apart from the checkout (/data/git/<chat>, the live test of 2026-11-23), so its parent is not the
  // checkout: there the main checkout is the top itself, or, from a worktree, the folder that holds .claude/worktrees/.)
  "case \"$__common\" in */.git) __main=$(dirname \"$__common\"); __repo=$__main;; *) __main=$__top; __repo='';; esac",
  "if [ \"$__inwt\" = 1 ]; then __hh=${__top%/" + WORKTREE_DIR + "/*}",
  "  if [ \"$__hh\" != \"$__top\" ] && { [ -z \"$__repo\" ] || [ \"$(git -C \"$__hh\" rev-parse --path-format=absolute --git-common-dir 2>/dev/null)\" = \"$__common\" ]; }; then __mine=1; __main=$__hh; else __main=$__top; fi",
  "fi",
  // (The last field of an answer, only when the repository's main checkout is another folder than `__main`: the chat stays out of both.)
  "__more() { [ -z \"$__repo\" ] || [ \"$__repo\" = \"$__main\" ] || printf '|%s' \"$__repo\"; }",
].join("\n") + "\n";
/** The worktree the chat entered (`inside`: { wt, main }), for the scripts run from one that isn't under .coder/worktrees: still there, its main checkout is the one it was entered from. Sets `__sess`. */
const SESSION = (inside) => "__sess=$__mine" + (inside && inside.wt ? "; if [ -d " + shq(inside.wt) + " ]; then __sess=1" + (inside.main ? "; __main=" + shq(inside.main) : "") + "; fi" : "");
/** The worktree's own branch, the one made with it: worktree-<its name under .coder/worktrees>, nested names too; empty when there is none. */
const OWN_BRANCH = "case \"$__top/\" in \"$__main/" + WORKTREE_DIR + "/\"*) __own=worktree-${__top#\"$__main/" + WORKTREE_DIR + "/\"}; git -C \"$__top\" show-ref --verify --quiet \"refs/heads/$__own\" 2>/dev/null || __own='';; *) __own='';; esac";
/**
 * CLAUDE CODE'S WORKTREE CREATION GUARDS (worktrees.md, 2026-12-01): "Claude Code skips the repository's own filter drivers when
 * it creates a worktree because a filter driver is a shell command, and anything that can write to the repository, including
 * Claude, could have put one there"; "Claude Code runs the git commands that check out the worktree's files with
 * GIT_NO_REPLACE_OBJECTS=1". Its errors, word for word: WT_CONFIG_ERRORS. `names`: `git config --file <git folder>/config
 * --null --name-only --list` of the repository's own config (null: it could not be read). → { error } or { args }: the `-c`
 * pairs that turn each of its filter drivers off for the git commands that check the worktree out.
 */
export const WT_CONFIG_ERRORS = Object.freeze({
  unreadable: "Could not read the repository git config to neutralize filter drivers",
  badName: "The repository git config defines a filter driver whose name cannot be neutralized (contains \"=\" or a newline)",
  includeIf: "The repository git config has a conditional include (includeIf)",
  key: (k) => "Git was not run: the repository's own git config sets " + k,
});
export function repoConfigGuard(names) {
  if (names == null) return { error: WT_CONFIG_ERRORS.unreadable };
  const keys = String(names).split("\0").filter(Boolean);
  const filters = new Set();
  for (const k of keys) {
    const low = k.toLowerCase();
    if (low.startsWith("includeif.")) return { error: WT_CONFIG_ERRORS.includeIf };
    if (low === "lfs.standalonetransferagent" || (low.startsWith("lfs.customtransfer.") && low.endsWith(".path"))) return { error: WT_CONFIG_ERRORS.key(k) };
  }
  for (const k of keys) {
    if (!/^filter\./i.test(k)) continue;
    const name = k.slice(7, k.lastIndexOf("."));
    if (k.lastIndexOf(".") <= 7) continue;
    if (/[=\n]/.test(name)) return { error: WT_CONFIG_ERRORS.badName };
    filters.add(name);
  }
  return { args: [...filters].flatMap((n) => ["-c", "filter." + n + ".clean=", "-c", "filter." + n + ".smudge=", "-c", "filter." + n + ".process=", "-c", "filter." + n + ".required=false"]) };
}
/**
 * The same guard in the chat's shell (enterNewScript): reads "$__common/config"; sets the shell's arguments ($@) to the `-c`
 * pairs, or stops with the error. Newlines inside a key show as \001 (tr), so a filter name holding one is caught.
 */
export const CONFIG_GUARD = [
  "__cfg=\"$__common/config\"; set --; __cl=''",
  "if [ -e \"$__cfg\" ]; then if [ -r \"$__cfg\" ]; then __cl=$(git config --file \"$__cfg\" --null --name-only --list 2>/dev/null | tr '\\n\\000' '\\001\\n') || __cl='@@unreadable'; else __cl='@@unreadable'; fi; fi",
  "if [ \"$__cl\" = '@@unreadable' ]; then echo \"@@CODER-WT ERR " + WT_CONFIG_ERRORS.unreadable + "\"; exit 3; fi",
  "if printf '%s\\n' \"$__cl\" | grep -qi '^includeif\\.'; then echo \"@@CODER-WT ERR " + WT_CONFIG_ERRORS.includeIf + "\"; exit 3; fi",
  "__k=$(printf '%s\\n' \"$__cl\" | grep -i -m1 -e '^lfs\\.standalonetransferagent$' -e '^lfs\\.customtransfer\\..*\\.path$' || true); if [ -n \"$__k\" ]; then echo \"@@CODER-WT ERR Git was not run: the repository's own git config sets $__k\"; exit 3; fi",
  "__x=$(printf '\\001')",
  "while IFS= read -r __l; do case \"$__l\" in [Ff][Ii][Ll][Tt][Ee][Rr].*.*) __fn=${__l#*.}; __fn=${__fn%.*}; case \"$__fn\" in *=*|*\"$__x\"*) echo \"@@CODER-WT ERR " + WT_CONFIG_ERRORS.badName.replace(/"/g, "\\\"") + "\"; exit 3;; esac; set -- \"$@\" -c \"filter.$__fn.clean=\" -c \"filter.$__fn.smudge=\" -c \"filter.$__fn.process=\" -c \"filter.$__fn.required=false\";; esac; done <<EOFCFG\n$__cl\nEOFCFG",
].join("\n");
/**
 * CLAUDE CODE'S IDENTITY CHECK BEFORE IT ADOPTS A WORKTREE (worktrees.md "Claude Code refuses to use a worktree"): "An error
 * starting Refusing to use <path> as an isolation worktree means Claude Code checked the directory's git identity before adopting
 * it as a session's or subagent's isolated checkout, and declined it. The check runs whether Claude Code is creating the worktree,
 * entering an existing one, or reusing one from an earlier run." Refused: a .git file that "points at the main repository's own
 * .git directory", git resolving "its working tree to the main checkout through a core.worktree redirect" (with no git metadata,
 * a directory inside a repository is refused "with the git resolves its working tree to message"), "a .git entry it can't read",
 * and a directory that contains the protected checkout. Reads $__p (the directory, physical), $__pc (the protected checkout) and
 * $__mc (the main repository's git folder, may be empty). "Claude Code leaves the refused directory in place."
 */
export const REFUSE_HEAD = "Refusing to use ";
// (Each case pattern opens with its own "(": this also runs inside $( ), where the Mac's own bash, 3.2, can't read a lone ")", so
// the check of a worktree a chat comes back to never answered there. HL10's cause, 2026-12-22.)
export const IDENTITY_CHECK = [
  "__ref() { echo \"@@CODER-WT ERR " + REFUSE_HEAD + "$__p as an isolation worktree: $1\"; exit 3; }",
  "case \"$__pc/\" in (\"$__p/\"*) __ref \"it contains the protected checkout $__pc. Change the worktree path so the worktree doesn't contain the checkout.\";; esac",
  "if [ -e \"$__p/.git\" ] || [ -L \"$__p/.git\" ]; then [ -r \"$__p/.git\" ] || __ref \"it has a .git entry that could not be read. Fix its permissions or recreate the worktree.\"",
  "  if [ -f \"$__p/.git\" ]; then __gd=$(sed -n 's/^gitdir: *//p' \"$__p/.git\" | head -n 1); case \"$__gd\" in (/*|[A-Za-z]:*) ;; (*) __gd=\"$__p/$__gd\";; esac; __gdp=$(cd -- \"$__gd\" 2>/dev/null && pwd -P); if [ -n \"$__gdp\" ] && [ -n \"$__mc\" ] && [ \"$__gdp\" = \"$(cd -- \"$__mc\" 2>/dev/null && pwd -P)\" ]; then __ref \"its .git file points at the main repository's own .git directory $__gdp, so git commands there would act on the main checkout. Recreate the worktree.\"; fi; fi",
  "fi",
  "__tl=$(git -C \"$__p\" rev-parse --show-toplevel 2>/dev/null || true); if [ -n \"$__tl\" ]; then __tlp=$(cd -- \"$__tl\" 2>/dev/null && pwd -P); [ \"$__tlp\" = \"$__p\" ] || __ref \"git resolves its working tree to $__tlp, so git commands there would act on that checkout. Remove the core.worktree redirect, or create the directory outside any repository, or recreate the worktree.\"; fi",
].join("\n");

/**
 * WHEN THE BASE COMMIT DOESN'T RESOLVE, AND A PARTIAL CLONE (2026-12-01 worktree parity). Changelog: "Improved the error shown
 * when a worktree cannot be created because its base commit does not resolve: it now says how the lookup ended and the likely
 * reasons, such as a repository without a commit" (errors.md: `Failed to resolve base branch "HEAD"`); "Changed worktree creation
 * and reuse so git no longer fetches objects on demand" (GIT_NO_LAZY_FETCH=1); worktrees.md "Worktree creation fails in a
 * partial clone": "An error containing This repository is a partial clone means Claude Code couldn't fetch every git object the
 * worktree's starting commit needs. Take the step in the message's sentence ending in try again."
 */
export const baseUnresolvedText = (ref = "HEAD") => "Failed to resolve base branch \"" + ref + "\": git found no commit for it. Likely reasons: the repository has no commit yet, or " + ref + " names a branch that doesn't exist. Make a first commit, or check out an existing branch, and try again.";
export const PARTIAL_CLONE_TEXT = "This repository is a partial clone, and git could not fetch every object the worktree's starting commit needs. Run git fetch origin in the main checkout to fetch them, then try again.";
export const isPartialCloneFailure = (out) => /promisor|partial clone|lazy fetch|lazy-fetch|missing blob|unable to read [0-9a-f]{7,}/i.test(String(out || ""));
/**
 * A FRESH BASE BEFORE HELPERS' WORKTREES (2026-12-04; worktrees.md: a subagent's worktree branches from the default branch,
 * which Claude Code fetches first when its cached copy is more than a day old). In a local chat, with the owner's own git:
 * `git fetch origin <default branch>` when the last fetch (the git folder's FETCH_HEAD) is older than `maxAgeH` hours or
 * never happened. Never waits for a password or a key. Prints one line: FETCHED <branch>, FRESH (fetched within the day),
 * SKIP no-remote, SKIP no-branch, or SKIP failed (offline, no access): the worktree then starts from what is there.
 */
export const FRESH_FETCH_HOURS = 24;
export function freshFetchScript(defaultBranch = "", opts = {}) { return viaSh(freshFetchBody(defaultBranch, opts)); }
function freshFetchBody(defaultBranch = "", { maxAgeH = FRESH_FETCH_HOURS } = {}) {
  const named = /^[A-Za-z0-9._/-]{1,200}$/.test(defaultBranch) && !defaultBranch.includes("..") && !defaultBranch.startsWith("-") ? defaultBranch : "";
  const mins = Math.max(1, Math.round((Number(maxAgeH) > 0 ? Number(maxAgeH) : FRESH_FETCH_HOURS) * 60));
  return "(\n" + FACTS + [
    "git -C \"$__main\" remote get-url origin >/dev/null 2>&1 || { echo \"" + MARK + " SKIP no-remote\"; exit 0; }",
    "__d=$(git -C \"$__main\" symbolic-ref -q --short refs/remotes/origin/HEAD 2>/dev/null || true); __d=${__d#origin/}",
    ...(named ? ["[ -n \"$__d\" ] || __d=" + shq(named)] : []),
    "if [ -z \"$__d\" ]; then for __c in main master; do if git -C \"$__main\" rev-parse -q --verify \"refs/remotes/origin/$__c^{commit}\" >/dev/null 2>&1; then __d=$__c; break; fi; done; fi",
    "[ -n \"$__d\" ] || { echo \"" + MARK + " SKIP no-branch\"; exit 0; }",
    "if [ -f \"$__common/FETCH_HEAD\" ] && [ -n \"$(find \"$__common/FETCH_HEAD\" -mmin -" + mins + " 2>/dev/null)\" ]; then echo \"" + MARK + " FRESH $__d\"; exit 0; fi",
    "if GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND='ssh -oBatchMode=yes -oConnectTimeout=15' git -C \"$__main\" fetch -q --no-tags origin \"$__d\" >/dev/null 2>&1; then echo \"" + MARK + " FETCHED $__d\"; else echo \"" + MARK + " SKIP failed\"; fi",
  ].join("\n") + "\n)";
}
/** The script that makes a new worktree and moves into it (or, Claude Code's "Reuse a worktree name", reopens one of that name). */
/**
 * CODER'S WORKTREES NEVER SHOW AS UNTRACKED IN THE PERSON'S GIT (2026-12-05, a live test): once one is made, the folder's line
 * goes in the repository's own info/exclude (never the person's .gitignore), once. Where the git folder is not the shell's to
 * write (Coder's machines), nothing happens and nothing is said.
 */
export const EXCLUDE_WORKTREES = "{ if [ -n \"$__common\" ] && ! grep -qxF '/" + WORKTREE_DIR + "/' \"$__common/info/exclude\"; then mkdir -p \"$__common/info\" && { [ ! -s \"$__common/info/exclude\" ] || [ -z \"$(tail -c 1 \"$__common/info/exclude\")\" ] || echo; printf '%s\\n' \"# Coder's worktrees\" '/" + WORKTREE_DIR + "/'; } >> \"$__common/info/exclude\"; fi; } 2>/dev/null || true";
/**
 * A LINKED WORKTREES FOLDER IS REFUSED (2026-12-08; Claude Code's changelog: "Fixed worktree creation following a
 * repository-committed symlink at .claude/worktrees, which could create files outside the repository"). When .coder or
 * .coder/worktrees in the main checkout ($__main, physical $__pc) is a symbolic link, or leads outside the repository, nothing is
 * made: a plain error. Also run by the desktop Worktree switch (coder-local.mjs localWorktree), through enterNewScript.
 */
export const worktreeDirLinkText = (d) => "Refusing to create the worktree: " + d + " is a symbolic link. Coder does not follow a link there, because it could put files outside the repository. Remove the link and try again.";
export const worktreeDirOutsideText = (d, r) => "Refusing to create the worktree: " + d + " leads to " + r + ", outside the repository. Coder only makes worktrees inside the repository. Fix that folder and try again.";
export const WORKTREE_DIR_GUARD = [
  "__wd=\"$__main\"; for __part in " + WORKTREE_DIR.split("/").map(shq).join(" ") + "; do __wd=\"$__wd/$__part\"; if [ -L \"$__wd\" ]; then echo \"" + MARK + " ERR " + worktreeDirLinkText("$__wd") + "\"; exit 3; fi",
  "  if [ -e \"$__wd\" ]; then __wr=$(cd -- \"$__wd\" 2>/dev/null && pwd -P) || __wr='a folder that cannot be opened'; case \"$__wr/\" in \"$__pc/\"*) ;; *) echo \"" + MARK + " ERR " + worktreeDirOutsideText("$__wd", "$__wr") + "\"; exit 3;; esac; fi; done",
].join("\n");
/**
 * SPARSE WORKTREES AND extensions.worktreeConfig (2026-12-08; settings docs, worktree.sparsePaths: "While a sparse worktree
 * exists, git enables extensions.worktreeConfig in the repository's shared .git/config"; changelog: "Fixed
 * extensions.worktreeConfig being left in the repo's .git/config ... after the last worktree.sparsePaths worktree was removed").
 * When the sparse setup turned it on, a note in the git folder says Coder did. SPARSE_UNDO, after a worktree is removed: when
 * Coder's note is there and no worktree has its own config.worktree any more, the setting is unset and the note removed. A
 * setting the person had before is never touched. Reads $__common.
 */
export const SPARSE_NOTE = "coder-sparse-worktreeconfig";
const SPARSE_MARK_BEFORE = "__wtc0=$(git config --file \"$__common/config\" --get extensions.worktreeConfig 2>/dev/null || true)";
const SPARSE_MARK_AFTER = "if [ -z \"$__wtc0\" ] && [ -n \"$(git config --file \"$__common/config\" --get extensions.worktreeConfig 2>/dev/null || true)\" ]; then : > \"$__common/" + SPARSE_NOTE + "\" 2>/dev/null || true; fi";
export const SPARSE_UNDO = "if [ -n \"$__common\" ] && [ -f \"$__common/" + SPARSE_NOTE + "\" ]; then __left=0; for __cw in \"$__common\"/worktrees/*/config.worktree \"$__common/config.worktree\"; do [ -f \"$__cw\" ] && __left=1; done; if [ \"$__left\" = 0 ]; then git config --file \"$__common/config\" --unset extensions.worktreeConfig >/dev/null 2>&1; rm -f \"$__common/" + SPARSE_NOTE + "\"; fi; fi";
/** SPARSE_UNDO for the repository whose main checkout is `main`, in a subshell. */
export const sparseUndoScript = (main) => viaSh("( __common=$(git -C " + shq(main) + " rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || exit 0\n" + SPARSE_UNDO + " )");
/**
 * `dir` / `branch` (the desktop Worktree switch, 2026-12-08): the worktree's folder and branch, when not the tool's
 * <main>/.coder/worktrees/<name> and worktree-<name>; `reuseBranch`: an existing branch of that name is checked out in it
 * rather than refused (the switch's worktree of an earlier run).
 */
/**
 * A NEW WORKTREE FROM INSIDE ONE IS REFUSED; SWITCHING IS BY PATH (2026-12-14, "add switching work copy mid chat"; Claude Code's
 * tools reference, "EnterWorktree tool behavior": "From inside a worktree: from within a worktree session, only the path form is
 * available and the target must be under .claude/worktrees/ of the session's repository"; worktrees.md: "Once in a worktree,
 * Claude can switch directly to another one under .claude/worktrees/ by calling EnterWorktree with the target path; the previous
 * worktree stays on disk untouched"). The refusal names the folder a path must be under, so the next call can switch.
 */
export const ALREADY_IN_TEXT = (main) => "Already in a worktree session: a new worktree can't be created from inside one. To switch to another existing worktree, pass path instead of name: a worktree under " + main + "/" + WORKTREE_DIR + "/ (the one you are in stays on disk, untouched). To start a new one, exit_worktree first.";
export function enterNewScript(name, opts = {}) { return viaSh(enterNewBody(name, opts), { move: true }); }
function enterNewBody(name, { fresh = false, cfg = null, defaultBranch = "", pr = null, dir = "", branch = "", reuseBranch = false, inside = null } = {}) {
  const sparse = (cfg && cfg.sparsePaths) || [], links = (cfg && cfg.symlinkDirectories) || [];
  // (A PR/MR worktree: branch pr-<n>, never reset when reopened ("The name is a pull request or merge request reference"),
  // its start the change's head commit, fetched from origin with no prompt.)
  if (pr) { name = prWorktreeName(pr); fresh = false; }
  return WHY_FN + FACTS + [
    SESSION(inside),
    "if [ \"$__sess\" = 1 ]; then echo \"" + MARK + " ERR " + ALREADY_IN_TEXT("$__main") + "\"; exit 3; fi",
    "__orig=$(pwd -P 2>/dev/null || pwd)",
    (dir ? "__wt=" + shq(dir) : "__wt=\"$__main/" + WORKTREE_DIR + "/\"" + shq(name)) + "; __br=" + shq(branch || (pr ? name : "worktree-" + name)),
    // (`fresh`: a subagent's, from the default branch, as Claude Code's isolation "worktree": origin/HEAD when cached, else HEAD.)
    // (worktree.baseRef: "fresh", Claude Code's default, unless the settings say "head".)
    fresh ? "__from=HEAD; for __r in " + freshRefs(defaultBranch).map(shq).join(" ") + "; do if git -C \"$__main\" rev-parse -q --verify \"$__r^{commit}\" >/dev/null 2>&1; then __from=$__r; break; fi; done" : "__from=HEAD",
    // (The repository's own filter drivers off, and its includeIf and Git LFS program keys refused: CONFIG_GUARD, 2026-12-01.)
    CONFIG_GUARD,
    "__pc=$(cd -- \"$__main\" && pwd -P); __mc=$__common",
    // (A linked .coder or .coder/worktrees: refused, WORKTREE_DIR_GUARD. Only when the worktree goes there.)
    ...(dir ? [] : [WORKTREE_DIR_GUARD]),
    // (REUSE A WORKTREE NAME, worktrees.md, 2026-12-01: "If a worktree with the name you pass ... already exists, Claude Code
    // opens it instead of creating a new one." With the "fresh" base it "resets to the repository's default branch instead of
    // continuing at its old tip" when it has no uncommitted changes or untracked files, is still on the branch Claude Code
    // created for it, and has no commits of its own or all of them already on the default branch; "In every other case, Claude
    // Code reopens the worktree at its old tip", including when it "can't verify the worktree's state" and baseRef "head".
    // Coder has no Claude Code sandbox setting, so that condition always holds.)
    "__reo=0; if [ -e \"$__wt\" ] || [ -L \"$__wt\" ]; then",
    "  __p=$(cd -- \"$__wt\" 2>/dev/null && pwd -P) || { echo \"" + MARK + " ERR " + REFUSE_HEAD + "$__wt as an isolation worktree: it could not be opened\"; exit 3; }",
    "  __ok=0; __cur=''; while IFS= read -r __l; do case \"$__l\" in \"worktree \"*) __cur=${__l#worktree }; [ \"$(cd -- \"$__cur\" 2>/dev/null && pwd -P)\" = \"$__p\" ] && __ok=1;; esac; done <<EOF\n$(git -C \"$__main\" worktree list --porcelain 2>/dev/null)\nEOF",
    "  if [ \"$__ok\" != 1 ]; then echo \"" + MARK + " ERR The worktree directory $__wt belongs to a different repository: git does not list it as a worktree of $__main. Pass a different worktree name.\"; exit 3; fi",
    IDENTITY_CHECK.split("\n").map((l) => "  " + l).join("\n"),
    "  __hb=$(git -C \"$__p\" symbolic-ref --short -q HEAD 2>/dev/null || true)",
    "  if [ \"$__from\" != HEAD ] && [ \"$__hb\" = \"$__br\" ] && __st=$(git -C \"$__p\" status --porcelain 2>/dev/null) && [ -z \"$__st\" ] && git -C \"$__p\" merge-base --is-ancestor HEAD \"$__from\" 2>/dev/null; then GIT_NO_REPLACE_OBJECTS=1 git \"$@\" -C \"$__p\" reset -q --hard \"$__from\" >/dev/null 2>&1 && __hb=\"$__br\"; fi",
    "  __reo=1",
    "else",
    // (`__new`: a new branch is made with the worktree. git's words for it are written out below, each its own argument:
    // they had been one variable, `--no-track -b <branch>`, used unquoted, which zsh hands to git as ONE argument. 2026-12-14.)
    "__new=1; if git -C \"$__main\" show-ref --verify --quiet \"refs/heads/$__br\"; then " + (reuseBranch ? "__new=0; __from=$__br" : "echo \"" + MARK + " ERR the branch $__br already exists\"; exit 3") + "; fi",
    ...(pr ? [prFetchShell(pr)] : []),
    "git -C \"$__main\" rev-parse -q --verify \"$__from^{commit}\" >/dev/null 2>&1 || { echo \"" + MARK + " ERR " + baseUnresolvedText("HEAD").replace(/"/g, "\\\"") + "\"; exit 3; }",
    // (When it fails, git's own words go back, from their beginning: `__err`. mkdir's too. And the branch git made just before
    // it failed is taken away again, so the next try is not refused with "the branch already exists".)
    "__wo=$(mkdir -p \"$(dirname \"$__wt\")\" 2>&1 && if [ \"$__new\" = 1 ]; then GIT_NO_REPLACE_OBJECTS=1 GIT_NO_LAZY_FETCH=1 git \"$@\" -C \"$__main\" worktree add -q" + (sparse.length ? " --no-checkout" : "") + " --no-track -b \"$__br\" \"$__wt\" \"$__from\" 2>&1; else GIT_NO_REPLACE_OBJECTS=1 GIT_NO_LAZY_FETCH=1 git \"$@\" -C \"$__main\" worktree add -q" + (sparse.length ? " --no-checkout" : "") + " \"$__wt\" \"$__from\" 2>&1; fi) || { if printf '%s' \"$__wo\" | grep -qiE 'promisor|partial clone|lazy.fetch|missing blob'; then echo \"" + MARK + " ERR " + PARTIAL_CLONE_TEXT + "\"; else __err 'git could not create the worktree' \"$__wo\"; fi; if [ \"$__new\" = 1 ]; then git -C \"$__main\" branch -D \"$__br\" >/dev/null 2>&1; fi; exit 3; }",
    // (worktree.sparsePaths: git sparse-checkout in cone mode, those folders plus the root's files.)
    ...(sparse.length ? [SPARSE_MARK_BEFORE, "__so=$( { GIT_NO_REPLACE_OBJECTS=1 git \"$@\" -C \"$__wt\" sparse-checkout set --cone -- " + sparse.map(shq).join(" ") + " && GIT_NO_REPLACE_OBJECTS=1 git \"$@\" -C \"$__wt\" checkout -q; } 2>&1 >/dev/null ) || { git -C \"$__main\" worktree remove --force \"$__wt\" >/dev/null 2>&1; git -C \"$__main\" branch -D \"$__br\" >/dev/null 2>&1; __err 'git could not set up the sparse checkout' \"$__so\"; exit 3; }", SPARSE_MARK_AFTER] : []),
    "__p=$(cd -- \"$__wt\" && pwd -P)",
    IDENTITY_CHECK,
    EXCLUDE_WORKTREES,
    // (worktree.symlinkDirectories: each folder of the main checkout that is a real folder, linked in where the worktree has nothing.)
    ...links.map((d) => "if [ -d \"$__main\"/" + shq(d) + " ] && [ ! -L \"$__main\"/" + shq(d) + " ] && [ ! -e \"$__wt\"/" + shq(d) + " ]; then mkdir -p \"$(dirname \"$__wt\"/" + shq(d) + ")\" && ln -s \"$__main\"/" + shq(d) + " \"$__wt\"/" + shq(d) + "; fi"),
    INCLUDE_COPY,
    "fi",
    // (The 6th field: the folder the commands were in before, where exit_worktree goes back to. 2026-12-08.)
    "if [ \"$__reo\" = 1 ]; then cd -- \"$__p\" && echo \"" + MARK + " OK $__p|$__hb|$__main|0|reopened|$__orig$(__more)\"; else cd -- \"$__wt\" && echo \"" + MARK + " OK $__wt|$__br|$__main|$__n||$__orig$(__more)\"; fi",
  ].join("\n");
}
/**
 * WHERE THE CHAT'S COMMANDS ARE (2026-11-23): the repository's top, its main checkout, and whether they are in a worktree.
 * On Coder's machines the git folder is root's and only readable by the AI's commands (the sandbox), so `git worktree add`
 * from the chat's shell cannot write the new branch ("cannot lock ref": the live test of 2026-11-23). Coder's service makes
 * and removes the worktree itself, as root, with the AI's commands paused (server.mjs worktreeNow); the shell only says
 * where it is (this), then copies the .worktreeinclude files and moves in (enterMadeScript).
 */
export function whereScript() {
  return viaSh(FACTS + "echo \"" + MARK + " WHERE $__top|$__main|$__mine\"");
}
/** WHERE's fields. */
export function whereOf(rest) { const [top, main, inwt] = String(rest || "").split("|"); return { top, main, inwt: inwt === "1" }; }
/** After Coder's service made the worktree: copy what .worktreeinclude names into it, and move the chat's shell there. */
export function enterMadeScript({ path, branch, main, reopened = false }) {
  // (A reopened worktree (Claude Code's "Reuse a worktree name"): nothing copied again, "|reopened" on the end.)
  if (reopened) return viaSh(["__main=" + shq(main) + "; __wt=" + shq(path), "cd -- \"$__wt\" && echo \"" + MARK + " OK $__wt|\"" + shq(branch || "") + "\"|$__main|0|reopened\""].join("\n"), { move: true });
  return viaSh(["__main=" + shq(main) + "; __wt=" + shq(path), INCLUDE_COPY, "cd -- \"$__wt\" && echo \"" + MARK + " OK $__wt|\"" + shq(branch || "") + "\"|$__main|$__n\""].join("\n"), { move: true });
}
/**
 * CLAUDE CODE'S .worktreeinclude (worktrees.md, "Copy gitignored files into worktrees"): .gitignore syntax at the repository's
 * root; "Only files that match a pattern and are also gitignored are copied, so tracked files are never duplicated". git lists
 * each file inside a wholly ignored folder, so a pattern naming the folder (vendor/**\/config.json) reaches its files. Other
 * worktrees under .claude/worktrees/ are never copied; at most WORKTREE_INCLUDE_MAX files. Sets $__n to the count.
 */
export const WORKTREE_INCLUDE_MAX = 1000;
const INCLUDE_COPY = [
  "__n=0",
  "if [ -f \"$__main/.worktreeinclude\" ]; then",
  "  __a=$(mktemp); __b=$(mktemp)",
  "  git -C \"$__main\" ls-files -o -i --exclude-from=\"$__main/.worktreeinclude\" 2>/dev/null | grep -v '^\\.coder/worktrees/' | sort > \"$__a\"",
  "  git -C \"$__main\" ls-files -o -i --exclude-standard 2>/dev/null | sort > \"$__b\"",
  // ("If you write a pattern that starts with **/ and the files you want are inside a directory that is gitignored as a whole,
  // Claude Code copies them only when that directory itself matches the pattern, or when the first name after the **/ is one of
  // the names in the directory's path"; 2026-12-01 parity. $__ig: the wholly ignored folders; $__na: what the other patterns
  // match; $__sx: "<first name>\t<file>" for each **/ pattern's files.)
  "  __ig=$(mktemp); __np=$(mktemp); __na=$(mktemp); __sp=$(mktemp); __sx=$(mktemp); __s1=$(mktemp)",
  "  git -C \"$__main\" ls-files -o -i --exclude-standard --directory 2>/dev/null | grep '/$' > \"$__ig\" || true",
  "  grep -v '^\\*\\*/' \"$__main/.worktreeinclude\" > \"$__np\" || true; grep '^\\*\\*/' \"$__main/.worktreeinclude\" > \"$__sp\" || true",
  "  git -C \"$__main\" ls-files -o -i --exclude-from=\"$__np\" 2>/dev/null > \"$__na\" || true",
  "  while IFS= read -r __pt; do [ -n \"$__pt\" ] || continue; __x=${__pt#'**/'}; __x=${__x%%/*}; printf '%s\\n' \"$__pt\" > \"$__s1\"; git -C \"$__main\" ls-files -o -i --exclude-from=\"$__s1\" 2>/dev/null | while IFS= read -r __g; do printf '%s\\t%s\\n' \"$__x\" \"$__g\"; done >> \"$__sx\"; done < \"$__sp\"",
  "  __tab=$(printf '\\t')",
  "  __keep() { __d=''; while IFS= read -r __i; do case \"$1\" in \"$__i\"*) __d=$__i; break;; esac; done < \"$__ig\"; [ -z \"$__d\" ] && return 0; grep -qxF -- \"$1\" \"$__na\" && return 0; __dn=${__d%/}; while IFS= read -r __i; do __r=${__i#'**/'}; __r=${__r%/}; case \"/$__dn\" in */$__r) return 0;; esac; done < \"$__sp\"; while IFS=\"$__tab\" read -r __x __g; do [ \"$__g\" = \"$1\" ] || continue; case \"/$__d\" in *\"/$__x/\"*) return 0;; esac; done < \"$__sx\"; return 1; }",
  "  while IFS= read -r __f; do [ -n \"$__f\" ] && __keep \"$__f\" && [ -f \"$__main/$__f\" ] && [ ! -e \"$__wt/$__f\" ] && mkdir -p \"$(dirname \"$__wt/$__f\")\" && cp -p \"$__main/$__f\" \"$__wt/$__f\" && __n=$((__n+1)); done <<EOF2",
  "$(comm -12 \"$__a\" \"$__b\" | head -n " + WORKTREE_INCLUDE_MAX + ")",
  "EOF2",
  "  rm -f \"$__a\" \"$__b\" \"$__ig\" \"$__np\" \"$__na\" \"$__sp\" \"$__sx\" \"$__s1\"",
  "fi",
].join("\n");
/** The script that moves into an existing worktree (`approved`: the owner allowed one outside .claude/worktrees/). */
export function enterPathScript(path, approved = false, { inside = null } = {}) {
  return viaSh(FACTS + [
    SESSION(inside),
    "__orig=$(pwd -P 2>/dev/null || pwd)",
    "__p=$(cd -- " + shq(path) + " 2>/dev/null && pwd -P) || { echo \"" + MARK + " ERR no such folder: \"" + shq(path) + "; exit 3; }",
    "__ok=0; __br=''; __cur=''",
    "while IFS= read -r __l; do case \"$__l\" in \"worktree \"*) __cur=${__l#worktree }; [ \"$(cd -- \"$__cur\" 2>/dev/null && pwd -P)\" = \"$__p\" ] && __ok=1;; \"branch \"*) [ \"$__ok\" = 1 ] && [ -z \"$__br\" ] && __br=${__l#branch refs/heads/};; esac; done <<EOF\n$(git -C \"$__main\" worktree list --porcelain 2>/dev/null)\nEOF",
    // (Claude Code: "On first entry path may name a worktree of the current repository, or of a repository nested inside it":
    // from outside a worktree, a worktree of a repository whose main checkout is inside this one counts too, with that
    // repository's own .claude/worktrees/ as its place. 2026-11-23.)
    "if [ \"$__ok\" != 1 ] && [ \"$__sess\" != 1 ]; then __pc=$(git -C \"$__p\" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true); __pt=$(git -C \"$__p\" rev-parse --show-toplevel 2>/dev/null || true); __pm=''; [ -n \"$__pc\" ] && __pm=$(cd -- \"$(dirname \"$__pc\")\" 2>/dev/null && pwd -P); __tp=$(cd -- \"$__top\" && pwd -P); if [ -n \"$__pm\" ] && [ \"$(cd -- \"$__pt\" 2>/dev/null && pwd -P)\" = \"$__p\" ] && [ \"$__pm\" != \"$__tp\" ]; then case \"$__pm/\" in \"$__tp/\"*) while IFS= read -r __l; do case \"$__l\" in \"worktree \"*) __cur=${__l#worktree }; [ \"$(cd -- \"$__cur\" 2>/dev/null && pwd -P)\" = \"$__p\" ] && __ok=1;; \"branch \"*) [ \"$__ok\" = 1 ] && [ -z \"$__br\" ] && __br=${__l#branch refs/heads/};; esac; done <<EOF\n$(git -C \"$__pm\" worktree list --porcelain 2>/dev/null)\nEOF\n [ \"$__ok\" = 1 ] && __main=$__pm && __repo=$__pm;; esac; fi; fi",
    "if [ \"$__ok\" != 1 ] || [ \"$__p\" = \"$(cd -- \"$__main\" && pwd -P)\" ]; then echo \"" + MARK + " ERR $__p is not a worktree of this repository or of a repository nested inside it (see git worktree list)\"; exit 3; fi",
    // (Claude Code's identity check before it adopts the worktree: IDENTITY_CHECK, 2026-12-01.)
    "__pc=$(cd -- \"$__main\" && pwd -P); __mc=$(git -C \"$__main\" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)",
    IDENTITY_CHECK,
    "__under=0; case \"$__p/\" in \"$(cd -- \"$__main\" && pwd -P)/" + WORKTREE_DIR + "/\"*) __under=1;; esac",
    "if [ \"$__sess\" = 1 ] && [ \"$__under\" != 1 ]; then echo \"" + MARK + " ERR from inside a worktree, the path must be under " + WORKTREE_DIR + "/ of the repository\"; exit 3; fi",
    approved ? ":" : "if [ \"$__under\" != 1 ]; then echo \"" + MARK + " ASK $__p\"; exit 4; fi",
    "cd -- \"$__p\" && echo \"" + MARK + " OK $__p|$__br|$__main|0||$__orig$(__more)\"",
  ].join("\n"), { move: true });
}
/** The script that says what exit_worktree would leave behind (no move, nothing changed). */
// (`base`: the branch the chat was on when it entered. Commits at risk are then those not on it, pushed or not ("commits not on
// the original branch", ExitWorktree's description); without one, or when it is gone, those not pushed and not on the main
// checkout's HEAD. 2026-12-09.)
// (`$__own`, the worktree's own branch, counts too when another one is checked out there: removing deletes it. 2026-12-22.)
const commitsNotOn = (base, list) => {
  const own = base ? "refs/heads/" + base : "";
  const fallback = list
    ? "if git -C \"$__top\" rev-parse -q --verify '@{u}' >/dev/null 2>&1; then git -C \"$__top\" log --format='%h %s' -n 50 '@{u}..HEAD' ${__own:+\"refs/heads/$__own\"} 2>/dev/null; else git -C \"$__top\" log --format='%h %s' -n 50 HEAD ${__own:+\"refs/heads/$__own\"} --not ${__base:+\"$__base\"} --remotes 2>/dev/null; fi"
    : "if git -C \"$__top\" rev-parse -q --verify '@{u}' >/dev/null 2>&1; then __commits=$(git -C \"$__top\" rev-list --count '@{u}..HEAD' ${__own:+\"refs/heads/$__own\"} 2>/dev/null || echo '?'); else __commits=$(git -C \"$__top\" rev-list --count HEAD ${__own:+\"refs/heads/$__own\"} --not ${__base:+\"$__base\"} --remotes 2>/dev/null || echo '?'); fi";
  if (!own) return fallback;
  const byBase = list ? "git -C \"$__top\" log --format='%h %s' -n 50 HEAD ${__own:+\"refs/heads/$__own\"} --not " + shq(own) + " 2>/dev/null" : "__commits=$(git -C \"$__top\" rev-list --count HEAD ${__own:+\"refs/heads/$__own\"} --not " + shq(own) + " 2>/dev/null || echo '?')";
  return "if git -C \"$__top\" rev-parse -q --verify " + shq(own) + " >/dev/null 2>&1; then " + byBase + "; else " + fallback + "; fi";
};
export function exitFactsScript(opts = {}) { return viaSh(exitFactsBody(opts)); }
function exitFactsBody({ base = "", wt = "", main = "" } = {}) {
  // (`wt`, `main`: the worktree the chat entered and the checkout it came from; that one counts wherever it is, GH18 2026-12-22.)
  return FACTS + [
    "if [ \"$__inwt\" != 1 ]; then echo \"" + MARK + " NONE\"; exit 0; fi",
    (wt ? "if [ \"$(cd -- \"$__top\" 2>/dev/null && pwd -P)\" = \"$(cd -- " + shq(wt) + " 2>/dev/null && pwd -P)\" ]; then __mine=1" + (main ? "; __main=" + shq(main) : "") + "; fi; " : "") + "[ \"$__mine\" = 1 ] || { echo \"" + MARK + " NONE\"; exit 0; }",
    OWN_BRANCH,
    "__br=$(git -C \"$__top\" symbolic-ref --short -q HEAD 2>/dev/null || true)",
    // (A status git could not give counts as unknown, never as clean: the live test of 2026-11-24 removed a worktree with an
    // uncommitted file because the count came back 0. Unknown refuses as uncommitted work does.)
    // (RECHECK 2026-12-01, worktrees docs "Clean up worktrees": Claude checks "changed or untracked files, uncommitted work inside
    // checked-out submodules, and new commits", and "when Claude Code can't count the worktree's changes ... it prompts you
    // rather than removing". So submodules always count (--ignore-submodules=none), and a commit count git can't give is '?'.)
    "if __st=$(git --no-optional-locks -c safe.directory='*' -C \"$__top\" status --porcelain --untracked-files=all --ignore-submodules=none 2>/dev/null); then __files=$(printf '%s\\n' \"$__st\" | " + dropLinked("$__top") + " | grep -c . || true); else __files='?'; fi",
    "__base=$(git -C \"$__main\" rev-parse -q --verify HEAD 2>/dev/null || true)",
    commitsNotOn(base, false),
    // (\"Another branch is checked out ... Either answer keeps that other branch and its commits. Removing deletes the worktree
    // directory and the worktree's own branch, the one Claude created with it\": the own branch is OWN_BRANCH.)
    "echo \"" + MARK + " STATE $__top|$__br|$__main|$__files|$__commits|$__own\"",
  ].join("\n");
}
/**
 * The script that counts the processes still running in the worktree (their folder inside it), from / so it is not one of
 * them: "<MARK> BUSY <n>". (Live 2026-11-27: a background `sleep 300` started there with a cd in the command was still running
 * and the worktree was removed; the job had been started from the main checkout, so its recorded folder was not the worktree.)
 */
// (ON A MAC THERE IS NO /proc, 2026-12-04, the local tool check: the count was always 0 there, so a worktree could be removed
// while something still ran in it. Without /proc the processes' folders are read with lsof (a Mac has it), and their
// parents with ps; with neither, "BUSY ?": it cannot tell, and exit_worktree then removes nothing unless told to discard.)
export function busyScript(top, { proc = "/proc" } = {}) {
  // (In a subshell, so the chat's shell stays where it is; the shell running this and those above it are not counted.)
  return viaSh("( cd / || exit 3\n" + [
    "__t=" + shq(top) + "; __n=0; __up=\" \"; __q=$$; __P=" + shq(proc),
    // (The worktree's folder by its real path too: a Mac's /tmp is a link, and a process's folder is told by its real one.)
    "__r=$( (cd \"$__t\" 2>/dev/null && pwd -P) || true ); [ -n \"$__r\" ] || __r=$__t",
    "if [ ! -r \"$__P/$$/status\" ]; then",
    "  while [ -n \"$__q\" ] && [ \"$__q\" -gt 1 ] 2>/dev/null; do __up=\"$__up$__q \"; __q=$(ps -o ppid= -p \"$__q\" 2>/dev/null | tr -d ' '); done",
    "  __n='?'",
    "  if command -v lsof >/dev/null 2>&1; then __n=$(lsof -a -d cwd -Fpn 2>/dev/null | awk -v t=\"$__t\" -v r=\"$__r\" -v up=\"$__up\" '/^p/{p=substr($0,2); seen=1} /^n/{c=substr($0,2); if (index(up,\" \" p \" \")) next; if (c==t||index(c,t \"/\")==1||c==r||index(c,r \"/\")==1) n++} END{ if (seen) print n+0; else print \"?\" }'); [ -n \"$__n\" ] || __n='?'; fi",
    "  echo \"" + MARK + " BUSY $__n\"; exit 0",
    "fi",
    "while [ -n \"$__q\" ] && [ \"$__q\" -gt 1 ] 2>/dev/null; do __up=\"$__up$__q \"; __q=$(awk '/^PPid:/{print $2}' \"/proc/$__q/status\" 2>/dev/null); done",
    "for __p in /proc/[0-9]*; do __i=${__p#/proc/}; case \"$__up\" in *\" $__i \"*) continue;; esac; __c=$(readlink \"$__p/cwd\" 2>/dev/null) || continue; case \"$__c\" in \"$__t\"|\"$__t\"/*|\"$__r\"|\"$__r\"/*) __n=$((__n+1));; esac; done",
    "echo \"" + MARK + " BUSY $__n\" )",
  ].join("\n"));
}
/** A job of the chat's that may run in the worktree: started there, or its command names the worktree's folder. */
export const jobInWorktree = (j, top) => !!(j && !j.done && top && ((j.cwd && placeIn(j.cwd, top)) || [top, driveMsys(top), driveMsys(top) && shownPlace(top, true)].some((x) => x && String(j.command || "").includes(x))));
/**
 * The exit facts for the chat's own worktree `top` when its commands are no longer in it: in it again, then exitFactsScript;
 * "<MARK> GONE" when its folder no longer exists. (In a subshell: the chat's shell stays where it is.)
 */
export function worktreeAgainScript(top, { base = "", main = "" } = {}) {
  return viaSh("( if [ ! -d " + shq(top) + " ]; then echo \"" + MARK + " GONE\"; exit 0; fi\ncd -- " + shq(top) + " || { echo \"" + MARK + " GONE\"; exit 0; }\n" + exitFactsBody({ base, wt: top, main }) + "\n)");
}
/** The script that leaves: back to the main checkout, removing the worktree and its branch for "remove". */
export function exitScript({ top, main, branch, remove, service = false, back = "" }) {
  // (`service`: Coder's service removes the worktree afterwards, as root; the shell only goes back.)
  if (service) remove = false;
  // (`back`: the folder the commands were in before entering, such as repo/src (Claude Code: ExitWorktree "returns to the
  // original directory"); when it no longer exists, or lies inside the worktree, the main checkout. Changelog: "Fixed
  // ExitWorktree ... leaving the session in the wrong folder when the folder the shell was in before entering the worktree had
  // been deleted". 2026-12-08.)
  const t = String(top || "").replace(/\/+$/, "");
  const b = typeof back === "string" && (back.startsWith("/") || driveMsys(back)) && !placeIn(back, t) ? back : "";
  return viaSh(WHY_FN + [
    "cd -- " + shq(main) + " || { echo \"" + MARK + " ERR the original folder is gone\"; exit 3; }",
    "__common=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)",
    // (WHEN GIT CAN'T REMOVE IT (GH28, 2026-12-22): still on git's list, nothing was done, and the chat's commands go back in it. Git
    // off its list but files left (a program holds one open, on Windows): the rest is tried again, and what stays is said: PART.)
    "__left=0; __had=0; [ ! -d " + shq(top) + " ] || __had=1",
    remove ? "__ro=$(git worktree remove --force " + shq(top) + " 2>&1) || { if [ \"$__had\" = 0 ]; then __err 'git could not remove the worktree' \"$__ro\"; exit 3; fi; if [ -d " + shq(top) + " ] && git worktree list --porcelain 2>/dev/null | grep -qxF -- " + shq("worktree " + top) + "; then cd -- " + shq(top) + "; __err 'git could not remove the worktree' \"$__ro\"; exit 3; fi; for __i in 1 2 3; do rm -rf -- " + shq(top) + " 2>/dev/null; [ -e " + shq(top) + " ] || break; sleep 1; done; if [ -e " + shq(top) + " ]; then __left=1; fi; }" : ":",
    remove && branch ? "git branch -D " + shq(branch) + " >/dev/null 2>&1 || true" : ":",
    remove ? SPARSE_UNDO : ":",
    b ? "if [ -d " + shq(b) + " ]; then cd -- " + shq(b) + " 2>/dev/null || true; fi" : ":",
    "if [ \"$__left\" = 1 ]; then echo \"" + MARK + " PART " + "$(pwd -P)\"; else echo \"" + MARK + " OK " + "$(pwd -P)\"; fi",
  ].join("\n"), { move: true });
}
/**
 * EXIT WHEN THE WORKTREE'S FOLDER WAS DELETED BY HAND (GH18, 2026-12-22): back to `back` or the main checkout. For "remove" git's
 * record of it goes, and its own branch, but only when that has no commit of its own or the person said to discard them:
 * "<MARK> LEFT <folder>|<commits kept on the branch>|<branch deleted>|<branch>".
 */
export function goneExitScript({ wt, main, base = "", remove = false, discard = false, back = "" }) {
  const b = back && !placeIn(back, wt) ? back : "";
  return viaSh([
    "cd -- " + shq(main) + " || { echo \"" + MARK + " ERR the original folder is gone\"; exit 3; }",
    "__n=0; __del=0; __own=''",
    ...(remove ? [
      "__top=" + shq(wt) + "; __main=" + shq(main),
      "case \"$__top/\" in \"$__main/" + WORKTREE_DIR + "/\"*) __own=worktree-${__top#\"$__main/" + WORKTREE_DIR + "/\"}; git show-ref --verify --quiet \"refs/heads/$__own\" 2>/dev/null || __own='';; esac",
      "git worktree remove --force " + shq(wt) + " >/dev/null 2>&1 || true",
      "if [ -n \"$__own\" ]; then __b=HEAD; " + (base ? "git rev-parse -q --verify " + shq("refs/heads/" + base) + " >/dev/null 2>&1 && __b=" + shq("refs/heads/" + base) + "; " : "") + "__n=$(git rev-list --count \"refs/heads/$__own\" --not \"$__b\" 2>/dev/null || echo '?'); if [ \"$__n\" = 0 ] || [ " + (discard ? "1" : "0") + " = 1 ]; then git branch -D -- \"$__own\" >/dev/null 2>&1 && __del=1; fi; fi",
    ] : []),
    b ? "if [ -d " + shq(b) + " ]; then cd -- " + shq(b) + " 2>/dev/null || true; fi" : ":",
    "echo \"" + MARK + " LEFT $(pwd -P)|$__n|$__del|$__own\"",
  ].join("\n"), { move: true });
}
/** The mark a script printed: { kind, rest } (kind OK, ERR, ASK, NONE or STATE), or null. */
export function markOf(output) {
  const lines = String(output || "").split("\n").map((l) => l.trim()).filter((l) => l.startsWith(MARK + " "));
  if (!lines.length) return null;
  const m = /^\S+ (\w+)\s?(.*)$/.exec(lines[lines.length - 1]);
  return m ? { kind: m[1], rest: m[2] } : null;
}
/** STATE's fields. */
export function exitState(rest) {
  const [top, branch, main, files, commits, own] = String(rest || "").split("|");
  return { top, branch, main, files: files === "?" ? -1 : Number(files) || 0, commits: commits === "?" ? -1 : Number(commits) || 0, own: own === undefined ? branch : own };
}
/** What a removal would throw away, in words ("" when nothing). */
export function atRiskWords({ files, commits }) {
  const parts = [];
  if (files < 0) parts.push("uncommitted changes that could not be checked");
  else if (files) parts.push(files + " uncommitted " + (files === 1 ? "file" : "files"));
  if (commits < 0) parts.push("commits that could not be counted");
  else if (commits) parts.push(commits + " " + (commits === 1 ? "commit" : "commits") + " not pushed or not on the original branch");
  return parts.join(" and ");
}
export const exitRefusedText = (state) => "Worktree has " + atRiskWords(state) + ". Removing will discard this work permanently. Confirm with the user, then re-invoke with discard_changes: true — or use action: \"keep\" to preserve the worktree.";
/** enter_worktree's answer: Claude Code's EnterWorktreeOutput, { worktreePath, worktreeBranch?, message }. */
export const enterResult = (worktreePath, worktreeBranch, message) => JSON.stringify({ worktreePath, ...(worktreeBranch ? { worktreeBranch } : {}), message });
/** exit_worktree's answer: Claude Code's ExitWorktreeOutput (no tmux in Coder). */
export const exitResult = ({ action, originalCwd, worktreePath, worktreeBranch, discardedFiles, discardedCommits, message }) => JSON.stringify({ action, originalCwd, worktreePath, ...(worktreeBranch ? { worktreeBranch } : {}), ...(discardedFiles ? { discardedFiles } : {}), ...(discardedCommits ? { discardedCommits } : {}), message });
/** exit_worktree "remove" while a background command or agent may still run in the worktree (Claude Code's refusal). */
export const exitBusyText = (n) => "Worktree may still be in use: " + n + " background " + (n === 1 ? "task" : "tasks") + " (a command or an agent) may still be running in it. Removing it now could break " + (n === 1 ? "that task" : "those tasks") + ". Wait for " + (n === 1 ? "it" : "them") + " to finish or stop " + (n === 1 ? "it" : "them") + " with stop_job, call exit_worktree again with discard_changes: true, or use action: \"keep\".";
/** exit_worktree's refusal when the computer cannot say what still runs in the worktree ("BUSY ?"): nothing is removed. */
export const EXIT_BUSY_UNKNOWN = "Worktree may still be in use: this computer could not tell whether a command is still running in it (no /proc, lsof or ps). Nothing was removed. Check yourself that nothing runs there, then call exit_worktree again with discard_changes: true to remove it, or with action: \"keep\" to leave it in place.";
/** exit_worktree's refusal on Windows when a program has the worktree's folder, or a file in it, open: Windows would not delete it (GH28). */
export const EXIT_OPEN_WINDOWS = "Worktree may still be in use: a program has its folder, or a file in it, open, so Windows can't delete it. Nothing was removed, and you are still in the worktree. Stop what you started there with stop_job, or ask the owner to close the program (a server, an editor, a terminal), then call exit_worktree again; or use action: \"keep\" to leave it on disk.";
/** What stays when a removal could not finish. */
export const leftOverText = (wt) => "Exited the worktree and took it off git's list, but its folder " + wt + " could not be deleted whole: a program still has something in it open. Delete what is left by hand once that program is closed.";
/** The scripts' word for a folder with no git: exit_worktree with no worktree entered is a no-op there too (GH18). */
export const NOT_GIT = "not in a git repository";
export const NO_WORKTREE = "No-op: there is no active worktree session to exit. Your commands are not in a worktree under " + WORKTREE_DIR + "/, so nothing was changed.";

/**
 * THE STALE HELPER-WORKTREE SWEEP (2026-11-30; Claude Code's worktrees docs, "Clean up subagent and background-session
 * worktrees": "a periodic sweep that removes worktrees that Claude created for subagents ... once they are older than your
 * cleanupPeriodDays setting"; it "leaves a worktree in place" when it "still holds work: changed or untracked files, or
 * unpushed commits", and one "created with git worktree add outside .claude/worktrees/"). Only the helpers' own worktrees,
 * `.claude/worktrees/agent-*`; a locked one never; one whose state git can't give is kept.
 * `git(args, { workTree })` runs git for the repository and answers { code, stdout }; `age(path)` gives the folder's last
 * change in ms (or null); `remove(path, branch)` removes it (true when gone). Answers the removed worktrees, [{ path, branch }].
 */
export const SWEEP_DAYS_DEFAULT = 30;
/**
 * THE HELPER-WORKTREE LOCK (2026-12-01, the owner: "match Claude Code on the worktree lock"). Claude Code's worktrees docs,
 * "Worktree locks and manual removal": "Claude Code takes a git worktree lock on the worktree it creates for an agent, so
 * that concurrent cleanup can't remove it during the agent's first run"; "The sweep also releases a lock Claude Code set for
 * a session whose process has exited ... The sweep never releases a lock you set yourself with git worktree lock."
 * Coder's reason names who holds it: "coder-agent chat=<id> job=<id> host=<machine> start=<ms>". Only a lock with that
 * exact shape is ever Coder's; any other lock is the owner's and stays.
 */
const LOCK_FIELD = /^[A-Za-z0-9._:-]{1,120}$/;
export function lockReason({ chat = "", job = "", host = "", start = 0 } = {}) {
  const f = (x) => String(x || "-").replace(/[^A-Za-z0-9._:-]/g, "_").slice(0, 120) || "-";
  return "coder-agent chat=" + f(chat) + " job=" + f(job) + " host=" + f(host) + " start=" + (Number.isFinite(Number(start)) ? Math.floor(Number(start)) : 0);
}
export function parseLockReason(r) {
  const m = /^coder-agent chat=(\S+) job=(\S+) host=(\S+) start=(\d+)$/.exec(String(r || "").trim());
  if (!m || ![m[1], m[2], m[3]].every((x) => LOCK_FIELD.test(x))) return null;
  return { chat: m[1], job: m[2], host: m[3], start: Number(m[4]) };
}
/**
 * Is Coder's lock stale? Only when its job is provably finished: no running job with that id on this machine
 * (`runningJobs`, a Set of ids) and the chat's current job (`currentJobOf(chat)`, "" for none) is a different one.
 * Anything unsure keeps the lock.
 */
export function lockIsStale(info, { runningJobs, currentJobOf } = {}) {
  if (!info || !info.job || info.job === "-" || !(runningJobs instanceof Set) || typeof currentJobOf !== "function") return false;
  if (runningJobs.has(info.job)) return false;
  let cur; try { cur = currentJobOf(info.chat); } catch { return false; }
  if (typeof cur !== "string") return false;
  return cur !== info.job;
}
/** Shell to take and to release the lock (the worktree's own git). */
export const lockScript = (path, reason) => "git -C " + shq(path) + " worktree lock --reason " + shq(reason) + " " + shq(path) + " >/dev/null 2>&1 || true";
export const unlockScript = (path) => "git -C " + shq(path) + " worktree unlock " + shq(path) + " >/dev/null 2>&1 || true";
/** Per submodule (git submodule foreach): prints a line when it has changed or untracked files, or commits on no remote. */
export const SUBMODULE_WORK = "s=$(git status --porcelain --untracked-files=all 2>/dev/null) || s=unreadable; [ -z \"$s\" ] || echo \"$name: changed\"; n=$(git rev-list --count HEAD --not --remotes 2>/dev/null) || n=x; [ \"$n\" = 0 ] || echo \"$name: unpushed\"";
export const HELPER_WT = /^(agent|wf)-[A-Za-z0-9._-]+$/;
export async function sweepStaleWorktrees({ main, git, age, remove, days = SWEEP_DAYS_DEFAULT, now = Date.now(), live = null }) {
  const d = Number.isInteger(days) && days >= 1 ? days : SWEEP_DAYS_DEFAULT;
  const base = String(main).replace(/\/+$/, "") + "/" + WORKTREE_DIR + "/";
  const list = await git(["worktree", "list", "--porcelain"], {});
  if (!list || list.code !== 0) return [];
  const items = [];
  let cur = null;
  for (const l of String(list.stdout || "").split("\n")) {
    if (l.startsWith("worktree ")) { cur = { path: l.slice(9), branch: "", locked: false }; items.push(cur); }
    else if (cur && l.startsWith("branch refs/heads/")) cur.branch = l.slice(18);
    else if (cur && (l === "locked" || l.startsWith("locked "))) { cur.locked = true; cur.reason = l === "locked" ? "" : l.slice(7); }
  }
  const head = await git(["rev-parse", "-q", "--verify", "HEAD"], {});
  const mainHead = head && head.code === 0 ? String(head.stdout || "").trim() : "";
  const out = [];
  for (const w of items) {
    const rel = w.path.startsWith(base) ? w.path.slice(base.length) : "";
    // (Helpers' worktrees: an agent's (agent-*) and, since the recheck of 2026-12-01, a workflow agent's (wf-*): the hooks
    // reference lists "A workflow runs an agent in its own worktree" beside subagents.)
    if (!HELPER_WT.test(rel)) continue;
    if (w.locked) {
      // (Coder's own lock whose job has provably ended is released, Claude Code's "releases a lock ... for a session whose
      // process has exited"; then the usual checks decide. The owner's own lock, or a live job's, keeps it.)
      const info = parseLockReason(w.reason);
      if (!info || !live || !lockIsStale(info, live)) continue;
      const u = await git(["worktree", "unlock", w.path], {});
      if (!u || u.code !== 0) continue;
    }
    const t = await age(w.path);
    if (!Number.isFinite(t) || now - t < d * 86400000) continue;
    // (The sweep keeps one whose "checked-out submodule ... holds changed or untracked files": --ignore-submodules=none.)
    const st = await git(["status", "--porcelain", "--untracked-files=all", "--ignore-submodules=none"], { workTree: w.path });
    if (!st || st.code !== 0 || String(st.stdout || "").trim()) continue;
    const up = await git(["rev-parse", "-q", "--verify", "@{u}"], { workTree: w.path });
    const n = up && up.code === 0
      ? await git(["rev-list", "--count", "@{u}..HEAD"], { workTree: w.path })
      : await git(["rev-list", "--count", "HEAD", "--not", ...(mainHead ? [mainHead] : []), "--remotes"], { workTree: w.path });
    if (!n || n.code !== 0 || Number(String(n.stdout || "").trim()) !== 0) continue;
    // (And each checked-out submodule's own work: its changed or untracked files and its commits on no remote. When git
    // can't inspect the submodules, the worktree stays (worktrees.md: "or Claude Code can't inspect the worktree's
    // submodules"). 2026-12-02.)
    // (Only a worktree that has submodules: one listing .gitmodules.)
    const gm = await git(["ls-files", "--", ".gitmodules"], { workTree: w.path });
    if (gm && gm.code === 0 && String(gm.stdout || "").trim()) {
      const sub = await git(["-c", "submodule.recurse=false", "submodule", "foreach", "--quiet", "--recursive", SUBMODULE_WORK], { workTree: w.path });
      if (!sub || sub.code !== 0 || String(sub.stdout || "").trim()) continue;
    }
    if (await remove(w.path, w.branch)) out.push({ path: w.path, branch: w.branch });
  }
  return out;
}
/** The sweep's quiet note in the chat. */
export const sweptText = (gone) => "Removed " + gone.length + " old helper " + (gone.length === 1 ? "worktree" : "worktrees") + " with no changes (older than cleanupPeriodDays): " + gone.map((g) => g.path.split("/").slice(-1)[0]).join(", ") + ".";

/** What removing the worktree would throw away, by name, for the owner's card: its uncommitted files and its commits (up to 50 each). */
export function riskListScript({ base = "", main = "" } = {}) {
  return viaSh(FACTS + [
    ...(main ? ["__main=" + shq(main)] : []),
    OWN_BRANCH,
    "git --no-optional-locks -c safe.directory='*' -C \"$__top\" status --porcelain --untracked-files=all --ignore-submodules=none 2>/dev/null | " + dropLinked("$__top") + " | head -n 50 | while IFS= read -r __l; do echo \"" + MARK + "F ${__l#???}\"; done",
    "__base=$(git -C \"$__main\" rev-parse -q --verify HEAD 2>/dev/null || true)",
    "{ " + commitsNotOn(base, true) + "; } | while IFS= read -r __l; do echo \"" + MARK + "C $__l\"; done",
    "echo \"" + MARK + " LISTED\"",
  ].join("\n"));
}
/** Where the chat's commands are, for the chat's top bar: "<MARK> HERE <top>|<branch>" in one of the repository's worktrees under .claude/worktrees/, else "<MARK> NONE". */
export function hereScript() {
  return viaSh(FACTS + [
    "if [ \"$__mine\" = 1 ]; then echo \"" + MARK + " HERE $__top|$(git -C \"$__top\" symbolic-ref --short -q HEAD 2>/dev/null || true)|$__main$(__more)\"; exit 0; fi",
    "echo \"" + MARK + " NONE\"",
  ].join("\n"));
}
/**
 * THE WORKTREE THIS CHAT ENTERED, AT A LATER MESSAGE, WHEREVER IT IS (GH18 and GH24, 2026-12-22): one outside .coder/worktrees or
 * one a WorktreeCreate hook made, from the chat's own record (worktreeBindStore). Claude Code "returns the session to that worktree
 * and keeps it isolated" once its identity check passes: "<MARK> HERE <wt>|<branch>|<main>", REFUSED <wt>|<main>|<why>, or GONE.
 */
export function boundHereScript({ wt, main }) {
  return viaSh([
    "__p=$(cd -- " + shq(wt) + " 2>/dev/null && pwd -P) || { echo \"" + MARK + " GONE\"; exit 0; }",
    "__pc=$(cd -- " + shq(main) + " 2>/dev/null && pwd -P) || { echo \"" + MARK + " GONE\"; exit 0; }; __mc=$(git -C \"$__pc\" rev-parse --path-format=absolute --git-common-dir 2>/dev/null || true)",
    "__why=$( (\n" + IDENTITY_CHECK + "\n) | sed -n 's/^@@CODER-WT ERR //p' | head -n 1)",
    "if [ -n \"$__why\" ]; then echo \"" + MARK + " REFUSED $__p|$__pc|${__why#*isolation worktree: }\"; exit 0; fi",
    "echo \"" + MARK + " HERE \"" + shq(wt) + "\"|$(git -C \"$__p\" symbolic-ref --short -q HEAD 2>/dev/null || true)|\"" + shq(main),
  ].join("\n"));
}
/** The top bar's worktree event: { type: "worktree", name, branch, path } inside one, path "" outside. */
// (originalCwd: the status line's worktree.original_cwd, "The directory Claude was in before entering the worktree". 2026-12-01.)
export const worktreeEvent = (path = "", branch = "", originalCwd = "") => ({ type: "worktree", name: path ? String(path).split("/").pop() : "", branch: path ? String(branch || "") : "", path: String(path || ""), ...(path && originalCwd ? { originalCwd: String(originalCwd) } : {}) });
/** riskListScript's lines: { files: [...], commits: [...] }. */
/**
 * RESUMING OUTSIDE THE WORKTREE (worktrees.md "The session resumes outside its worktree", 2026-12-01 parity). A chat's next
 * message is Coder's resume: its commands go back where the last ones left off. When that was inside a worktree under
 * .claude/worktrees/ that no longer exists, Claude Code's notice "Your worktree <path> no longer exists" ("The session continues
 * in the current directory without isolation, and Claude Code clears the worktree binding"); when the folder is there but fails
 * the identity check, "Did not re-enter your worktree <path>" with the refusal, and the binding is cleared.
 */
export function worktreeRootOf(p) {
  // (The last .coder/worktrees in the path: a GitHub chat's own folder is itself under ~/.coder/worktrees. And with a Windows
  // path's backslashes. 2026-12-22.)
  const s = driveMsys(p) ? String(p).replace(/\\/g, "/") : String(p || ""), at = s.lastIndexOf("/" + WORKTREE_DIR + "/");
  if (at <= 0) return null;
  const name = s.slice(at + WORKTREE_DIR.length + 2).split("/")[0];
  return name ? { wt: s.slice(0, at + WORKTREE_DIR.length + 2) + name, main: s.slice(0, at) } : null;
}
export const worktreeGoneText = (wt, here) => "Your worktree " + wt + " no longer exists. This chat continues in " + here + " without worktree isolation.";
export const notReenteredText = (wt, why) => "Did not re-enter your worktree " + wt + ": " + why + " This chat continues in the project's folder without worktree isolation.";
/** At a job's start, in the chat's shell: a folder under .claude/worktrees/ whose git identity resolves into the main checkout: "<MARK> REFUSED <worktree>|<main>|<why>", else "<MARK> FINE". */
export function reenterCheckScript() {
  return viaSh(FACTS + [
    // (Git resolves to the checkout that holds .coder/worktrees, though the folder is under it: the worktree's git identity is
    // broken. That checkout may be a linked worktree itself, a GitHub chat's own folder. 2026-12-22.)
    "__h=$(pwd -P); __t=$(cd -- \"$__top\" && pwd -P)",
    "case \"$__h/\" in \"$__t/" + WORKTREE_DIR + "/\"?*) __m=$__t;; */" + WORKTREE_DIR + "/*) if [ \"$__inwt\" = 1 ]; then echo \"" + MARK + " FINE\"; exit 0; fi; __m=${__h%%/" + WORKTREE_DIR + "/*};; *) echo \"" + MARK + " FINE\"; exit 0;; esac",
    "__n=${__h#\"$__m/" + WORKTREE_DIR + "/\"}; __w=\"$__m/" + WORKTREE_DIR + "/${__n%%/*}\"",
    "__p=$__w; __pc=$__m; __mc=$__common",
    "__why=$( (\n" + IDENTITY_CHECK + "\n) | sed -n 's/^@@CODER-WT ERR //p' | head -n 1)",
    "if [ -n \"$__why\" ]; then echo \"" + MARK + " REFUSED $__w|$__m|${__why#*isolation worktree: }\"; exit 0; fi",
    "echo \"" + MARK + " FINE\"",
  ].join("\n"));
}
export function riskListOf(output) {
  const files = [], commits = [];
  for (const l of String(output || "").split("\n")) {
    if (l.startsWith(MARK + "F ")) files.push(l.slice(MARK.length + 2));
    else if (l.startsWith(MARK + "C ")) commits.push(l.slice(MARK.length + 2));
  }
  return { files, commits };
}

/**
 * WHICH CHAT IS IN WHICH WORKTREE (2026-12-09, the owner: "match Claude Code" on ExitWorktree). One file on the chat's machine,
 * beside the chats' memory: chat id -> { wt, made, base, at }. `made`: this chat created the worktree with enter_worktree, so
 * only it may remove it (Claude Code: ExitWorktree acts only on a worktree EnterWorktree made in this session). `base`: the
 * branch the chat was on when it entered (the commits at risk are those not on it, pushed or not). `at`: when the chat last
 * said where it is (each message's start, each enter and exit). Another chat still in the worktree keeps it on disk.
 * (A chat not heard from in `staleDays` days no longer counts as using a worktree: a deleted chat never says it left.)
 */
export function worktreeBindStore(file, { now = () => Date.now(), staleDays = 30 } = {}) {
  const read = () => { try { const j = JSON.parse(readFileSync(file, "utf8")); return j && typeof j === "object" && j.chats && typeof j.chats === "object" ? j.chats : {}; } catch { return {}; } };
  const write = (chats) => { try { mkdirSync(dirname(file), { recursive: true }); const tmp = file + "." + process.pid + ".tmp"; writeFileSync(tmp, JSON.stringify({ chats })); renameSync(tmp, file); } catch { /* best effort */ } };
  const fresh = (r) => !!(r && typeof r.wt === "string" && now() - (Number(r.at) || 0) < staleDays * 86_400_000);
  return {
    get: (chat) => { const r = read()[String(chat)]; return fresh(r) ? r : null; },
    put: (chat, rec) => { if (!chat) return; const all = read(); if (rec && rec.wt) all[String(chat)] = { wt: String(rec.wt), made: rec.made === true, base: String(rec.base || ""), ...(rec.orig ? { orig: String(rec.orig) } : {}), ...(Array.isArray(rec.mains) && rec.mains.length ? { mains: rec.mains.map(String) } : {}), ...(rec.hook === true ? { hook: true } : {}), at: now() }; else delete all[String(chat)]; write(all); },
    others: (chat, wt) => Object.entries(read()).filter(([k, r]) => k !== String(chat) && fresh(r) && samePlace(r.wt, wt)).map(([k]) => k),
  };
}
/** exit_worktree's words when the worktree stays: not this chat's own, another chat is in it, or new work kept appearing. */
export const notMadeHereText = (wt) => "Worktree kept at " + wt + ": this chat did not create it with enter_worktree, so exit_worktree only leaves it (it removes only a worktree this chat created).";
export const otherChatText = (wt) => "Worktree kept at " + wt + ": another chat is using it.";
export const changedSinceAskedText = (wt) => "Worktree kept at " + wt + ": new work kept appearing in it after the owner was asked, so nothing was removed.";
/** The script that names the branch a folder is on ("<MARK> BR <branch>", empty when detached). In a subshell. */
export const branchOfScript = (folder) => viaSh("( cd -- " + shq(folder) + " 2>/dev/null && echo \"" + MARK + " BR $(git symbolic-ref --short -q HEAD 2>/dev/null || true)\" )");
