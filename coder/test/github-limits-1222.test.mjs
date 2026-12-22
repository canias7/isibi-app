// CODER'S GITHUB TOOLS AND WORKTREES AT EVERY PARAMETER AND LIMIT, NO AI CALL (2026-12-22; docs/tool-by-tool.md, section 18). Runs
// test/github-ai-live.mjs with its scripted model (GITHUBAI_DRY=1): the real runner, Coder's Worker's own handler, a stand-in GitHub
// and a bare repository on this computer. The checks that fail today are section 18's findings, listed here by their number, so a
// change to any of them (fixed, or a new failure) shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
// finding → [scenario, the start of the check's name (after "tool: ")]
export const KNOWN = Object.freeze({
  GH1: [["pr-read", "pr_read: \"#8\""], ["pr-read", "pr_read: a pull request that is no number"], ["pr-read", "pr_read: a negative number"], ["pr-update", "pr_update: a pull request that is no number"], ["pr-update", "pr_update: \"#10\""], ["review", "review: a pull request that is no number"], ["pr-comments", "pr_comments: a pull request that is no number"], ["autofix", "auto_fix: no number"]],
  GH2: [["pull-dirty", "pull: a merge of the owner's under way"]],
  GH3: [["offer-private", "pull_request: refused before"], ["offer-private", "push_branch: a private"], ["offer-private", "pull: a private"]],
  GH4: [["pr-read-many", "pr_read: the newest of 120"], ["pr-read-many", "pr_read: or, when some"], ["pr-read-many", "pr_read: 20,000-character"], ["pr-read-many", "pr_read: GitHub answers 502"]],
  GH5: [["review-big", "review: 250 files"], ["review-big", "review: GitHub fails to give"]],
  GH6: [["review", "review: no changes yet"], ["review", "review: a new file not committed"], ["review-trunk", "review: the branch's commits against trunk"]],
  GH7: [["push-fail", "push_branch: offline"], ["push-fail", "push_branch: GitHub's API rate limit"], ["pull-dirty", "pull: GitHub refuses the sign-in"], ["pr-read-many", "pr_read: rate limited"], ["pr-read-many", "pr_read: GitHub revoked"], ["pr-read-many", "pr_read: GitHub out of reach"], ["review-big", "review: rate limited"], ["pr-update-limits", "pr_update: drafts not supported"], ["pr-update-limits", "pr_update: a locked"], ["pr-update-limits", "pr_update: too many posts"], ["pr-comments-many", "pr_comments: a locked"], ["pr-comments-many", "pr_comments: a secondary"]],
  GH8: [["push-fail", "push_branch: a repository rule"]],
  GH9: [["pr-open-fail", "pull_request: no push permission"], ["pr-open-fail", "pull_request: rate limited"], ["pr-open-fail", "pull_request: GitHub's API out of reach"], ["push-fail", "push_branch: the project's pre-commit hook"]],
  GH10: [["pull", "pull: a conflict"], ["pull-dirty", "pull: the same when both sides"], ["pull-dirty", "pull: git has no name and email"]],
  GH11: [["pull-behind", "pull: pull with no branch"], ["pull-behind", "push_branch: then pushed"]],
  GH12: [["push-rules", "[deny Bash(git push *)]"], ["push-rules", "[deny Bash(git push:*)]"], ["pr-rules", "[deny Bash(gh pr create *)]"], ["pr-comments-rules", "[pull by Bash rule]"], ["findings-many", "[deny report_findings]"], ["findings-many", "[deny ReportFindings]"], ["wt-rules", "[deny enter_worktree]"], ["wt-rules", "[deny EnterWorktree]"], ["wt-rules", "[ask EnterWorktree]"]],
  GH13: [["push", "push_branch: an unknown parameter"], ["push", "push_branch: message as a number"], ["pull", "pull: an unknown parameter"], ["pull", "pull: branch as a number"], ["pr-open", "pull_request: body left out"], ["pr-open", "pull_request: an unknown parameter"], ["pr-open", "pull_request: draft: false"], ["pr-read", "pr_read: an unknown parameter"], ["pr-update", "pr_update: an unknown parameter"], ["review", "review: an unknown kind"], ["review", "review: kind left out"], ["review", "review: an unknown parameter"], ["pr-comments", "pr_comments: summary left out"], ["pr-comments", "pr_comments: an unknown parameter"], ["autofix", "auto_fix: on as the text"], ["autofix", "auto_fix: an unknown parameter"], ["findings", "report_findings: an unknown parameter"], ["findings", "report_findings: an unknown field"]],
  GH14: [["pr-open-fail", "pull_request: a 300-character title"], ["pr-update-limits", "pr_update: a 20,000-character"], ["pr-comments", "pr_comments: one good, three bad"], ["pr-comments-many", "pr_comments: 40 findings"], ["pr-comments-many", "pr_comments: a 5,000-character"]],
  GH15: [["autofix-watch", "the owner writes in the chat"], ["autofix-watch", "the owner's comment past the 100th"], ["autofix-watch", "a failed check past the 100th"]],
  GH16: [["pr-update", "pr_update: a reply to a reply"], ["pr-update-limits", "pr_update: the 130th thread"]],
  GH17: [["wt-workspace", "enter_worktree: made"]],
  GH18: [["wt-outside-exit", "exit_worktree: keep"], ["wt-exit-busy", "exit_worktree: the folder deleted"], ["wt-nogit", "exit_worktree: exit with none"], ["wt-nogit", "exit_worktree: remove with none"]],
  GH19: [["wt-settings-home", "enter_worktree: from the local HEAD"]],
  GH20: [["pr-open", "pull_request: title empty"], ["pr-open", "pull_request: a base that is no branch"], ["pr-open", "pull_request: another repository"], ["autofix-rules", "[Manual, off]"], ["pr-comments-rules", "[reads in Plan] pr_read"], ["wt-card", "[one question, not two]"], ["push-rules", "[Auto, rows as they come]"], ["push-rules", "[Bypass]"], ["pr-rules", "[Bypass]"]],
  GH21: [["review", "review: a fork's, with hidden"]],
  GH22: [["helper", "and pull, like the others"]],
  GH24: [["hooks-wt", "exit_worktree: remove without"], ["hooks-wt", "exit_worktree: keep"]],
  GH25: [["pr-update-rules", "[m1b]"], ["pr-comments-rules", "[m1b]"]],
});
const starts = (name, k) => name.startsWith(k);

test("GH1222: the GitHub tools and worktrees at every parameter and limit (scripted model, a stand-in GitHub)", { timeout: 900_000, skip: process.platform === "win32" ? "the Windows button runs it (suite github-dry)" : false }, async () => {
  const out = mkdtempSync(join(tmpdir(), "github-dry-"));
  try {
    const p = spawn(process.execPath, [join(HERE, "github-ai-live.mjs")], { cwd: join(HERE, ".."), env: { ...process.env, GITHUBAI_DRY: "1", GITHUBAI_QUIET: "1", GITHUBAI_OUT: out, NODE_TEST_CONTEXT: "" }, stdio: ["ignore", "ignore", "pipe"] });
    let err = ""; p.stderr.on("data", (d) => { err += d; });
    const code = await new Promise((ok) => p.on("close", ok));
    assert.equal(code, 0, err.slice(0, 2000));
    const res = JSON.parse(readFileSync(join(out, "results-" + (process.platform === "darwin" ? "mac-dry" : "linux-dry") + ".json"), "utf8"));
    assert.deepEqual(res.results.filter((x) => x.error).map((x) => x.id + ": " + x.error.split("\n")[0]), []);
    const known = Object.entries(KNOWN).flatMap(([id, l]) => l.map(([s, k]) => ({ id, s, k })));
    const failing = [], fixed = []; let n = 0;
    for (const s of res.results) for (const c of s.checks) { n++; if (!c.pass && !known.some((k) => k.s === s.id && starts(c.name, k.k))) failing.push(s.id + "|" + c.name + " — " + c.detail.slice(0, 200)); }
    for (const k of known) { const c = ((res.results.find((r) => r.id === k.s) || {}).checks || []).filter((x) => starts(x.name, k.k)); if (!c.length || c.every((x) => x.pass)) fixed.push(k.id + " " + k.s + "|" + k.k); }
    assert.ok(n >= 430, "only " + n + " checks ran");
    assert.deepEqual(failing, [], "new failures");
    assert.deepEqual(fixed, [], "a finding now passes: take it off KNOWN and out of the docs' list");
  } finally { rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
});

test("GH23: the GitHub connector's page lists a tool no local chat has, and says auto-fix hears anyone's review comments", () => {
  const rows = readFileSync(new URL("../container/coder-toolchoices.mjs", import.meta.url), "utf8");
  const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  // (Fails when either is fixed: then take GH23 out of the docs' list.)
  assert.match(rows, /"id": "github:reply_review"/);
  assert.doesNotMatch(/export const LOCAL_GH_TOOLS = [^\n]*/.exec(agent)[0], /reply_review/);
  assert.match(rows, /when a check fails or someone leaves a review comment/);
});
