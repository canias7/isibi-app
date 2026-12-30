// THE SCENARIOS OF github-ai-live.mjs (2026-12-22; docs/tool-by-tool.md, section 18). Each one is a world of its own (a home, a
// chat's folder, a stand-in GitHub) and one or more turns; each call is [tool, arguments, what is checked, the expectation, { before }].
// Every expectation is what Claude Code does (the two worktree tools, report_findings), or what Coder's own guide, README and tool
// descriptions say, or what GitHub's published API rules ask for (the nine GitHub tools). `dryOnly`: scripted runs only.
import { fileURLToPath } from "node:url";

export function scenarios(H) {
  const { WIN, REPO, TOKEN, put, read, slash, samePath, sleep, git, gitTry, spawn, existsSync, readdirSync, symlinkSync, rmSync, mkdirSync, writeFileSync, chmodSync, join, out, has, lacks, all, noCard, card, cards, err, then, badInput, gone, rec, J, posted, long } = H;
  const GH8 = ["push_branch", "pull_request", "pull", "pr_read", "pr_update", "review", "pr_comments", "auto_fix"];
  const sees = (o, n) => o.T.tools.includes(n);
  const heldBack = (o, n) => !o.T.tools.includes(n) && new RegExp("\\b" + n + "\\b").test(o.T.toolText + o.T.system);
  const notOffered = (o, names) => names.filter((n) => sees(o, n));
  const NOTOK = /no such tool/i;
  const ON = { "github:push_branch": "allow", "github:pull_request": "allow", "github:pr_comments": "allow", "github:auto_fix": "allow", "github:pull": "allow" };
  const WT_ON = { enterworktree: "allow", exitworktree: "allow" };
  const wt = (w, n) => join(w.folder, ".coder", "worktrees", ...n.split("/"));
  const pr7 = (w, o = {}) => { const p = w.g.pr({ number: 7, title: "Add totals", body: "Adds totals.", head: { ref: "feature/totals", sha: "c".repeat(40), repo: { id: 1, full_name: REPO } }, files: [{ filename: "src/a.js", status: "modified", additions: 1, deletions: 1, patch: "@@ -1,3 +1,3 @@\n-line one\n+line 1\n line two\n line three", lines: [1, 2, 3] }], ...o }); return p; };
  const own = async (w, o) => { const p = pr7(w, o); await w.srv.setMeta({ pr: { number: 7, url: p.html_url }, prRepo: REPO, prHead: p.head.ref }); return p; };
  const wrote = (w, n) => posted(w, new RegExp(n)).length;
  const S = [];
  const add = (s) => S.push(s);

  // ── Which chats get which tools ──
  const offered = (id, what, conf, extra) => add({ id, what, dryOnly: true, ...conf, calls: (w) => [...GH8, "reply_review"].filter((n) => !(extra.has || []).includes(n)).map((n) => [n, n === "review" ? { kind: "code" } : n === "auto_fix" ? { pr: "7" } : n === "pull_request" ? { title: "T", body: "B" } : n === "reply_review" ? { comment_id: 1, body: "x" } : {}, "called though not offered: refused, nothing on GitHub", all(has(NOTOK), noCard)]), after: (w, o) => [
    ["offered: " + ((extra.has || []).join(", ") || "none of the nine GitHub tools"), JSON.stringify(GH8.concat("reply_review").filter((n) => sees(o, n)).sort()) === JSON.stringify((extra.has || []).slice().sort()), GH8.concat("reply_review").filter((n) => sees(o, n)).join(",")],
    ["report_findings offered from the start (Claude Code: ReportFindings upfront)", sees(o, "report_findings"), ""],
    ["enter_worktree and exit_worktree held back until tool_search loads them", heldBack(o, "enter_worktree") && heldBack(o, "exit_worktree"), ""],
    ["nothing written on GitHub", !posted(w, /repos|graphql/).length, ""],
  ] });
  offered("offer-folder", "a folder chat on a git repository with no remote", { kind: "git" }, { has: [] });
  offered("offer-clone", "a folder chat on a clone of a GitHub repository, GitHub connected in Coder", { kind: "clone" }, { has: [] });
  offered("offer-plain", "a chat on a folder with no git at all", { kind: "plain" }, { has: [] });
  offered("offer-workspace", "a chat that began on a GitHub repository, GitHub connected: a folder chat now", { kind: "github" }, { has: [] });
  const commit = (w, f, t, m) => { put(w.p(f), t); w.git("add", "-A"); w.git("commit", "-qm", m || f); };
  // ── report_findings ──
  const Fi = (o = {}) => ({ file: "src/a.js", line: 2, summary: "Off by one", failure_scenario: "n = 0 → crash", ...o });
  add({ id: "findings", live: [0, 1, 13], what: "report_findings (Claude Code: ReportFindings): every field, 0, 32 and 33 findings, wrong and missing values, unknown fields", kind: "git", mode: "auto",
    calls: () => [
      ["report_findings", { level: "high", findings: [Fi({ short_summary: "Off by one", category: "correctness", severity: "important", verdict: "CONFIRMED" })] }, "a finding with every field: a card, the count and the findings back", all(noCard, has(/^\{"count":1,"level":"high","findings":\[/))],
      ["report_findings", { findings: [] }, "none: count 0", has(/^\{"count":0/)],
      ["report_findings", { findings: [Fi({ outcome: "fixed", severity: "nit" }), Fi({ line: undefined, outcome: "no_change_needed", severity: "pre_existing", verdict: "PLAUSIBLE" })] }, "reported again with outcomes", has(/"outcome":"fixed"[\s\S]*"outcome":"no_change_needed"/)],
      ["report_findings", { findings: [Fi({ file: "" })] }, "file empty: refused, names the finding", err(/finding 1 needs file/)],
      ["report_findings", { findings: [{ file: "a.js", summary: "s" }] }, "failure_scenario left out: refused", err(/failure_scenario/)],
      ["report_findings", { findings: [Fi({ line: 0 })] }, "line 0: refused (lines count from 1)", err(/line/)],
      ["report_findings", { findings: [Fi({ severity: "blocker" })] }, "an unknown severity: refused", err(/severity/)],
      ["report_findings", { findings: [Fi({ category: "Not A Slug!" })] }, "a category that is no slug: refused", err(/category/)],
      ["report_findings", { level: "ultra", findings: [] }, "an unknown level: refused", err(/level/)],
      ["report_findings", { findings: "none" }, "findings as text: refused", err(/array/)],
      ["report_findings", {}, "findings left out: refused", err()],
      ["report_findings", { findings: [Fi({ short_summary: "s".repeat(80) })] }, "a label over 60 characters: taken (Claude Code 2.1.3xx no longer refuses one)", has(/^\{"count":1/)],
      ["report_findings", { findings: [], title: "x" }, "an unknown parameter (title): refused, as Claude Code's tools refuse one", badInput(/title/)],
      ["report_findings", { findings: [Fi({ fix: "do this" })] }, "an unknown field in a finding (fix): refused", err(/fix/)],
    ],
    after: (w, o) => { const f = o.ev.filter((e) => e.type === "findings"); return [["what the page is given: the card's findings, its text for Copy", f.length >= (H.DRY ? 3 : 1) && /src\/a\.js:2 \[correctness\] \(important\)/.test(f[0].text), JSON.stringify(f[0] || {}).slice(0, 200)]]; } });
  add({ id: "findings-many", what: "report_findings with 32 and 33 findings, very long text, HTML and secrets in it; Manual, Plan, Never and a deny rule", kind: "git", dryOnly: true, turns: [
    { name: "limits", mode: "default", calls: () => [
      ["report_findings", { findings: Array.from({ length: 32 }, (_, k) => Fi({ line: k + 1 })) }, "32: taken, in Manual with no card", all(noCard, has(/^\{"count":32/))],
      ["report_findings", { findings: Array.from({ length: 33 }, () => Fi()) }, "33: refused", err(/32/)],
      ["report_findings", { findings: [Fi({ summary: "<img src=x onerror=alert(1)>", failure_scenario: "y".repeat(9000) + " key ghp_" + "Zk3Lm9QwErTyUiOpAsDfGhJkLzXcVbNm1234" })] }, "9,000 characters and markup: taken, kept as text", has(/^\{"count":1/)],
    ] },
    { name: "Plan", mode: "plan", calls: () => [["report_findings", { findings: [Fi()] }, "Plan: runs, it changes nothing", all(noCard, has(/^\{"count":1/))]] },
    ...["report_findings", "ReportFindings"].map((r) => ({ name: "deny " + r, mode: "default", deny: [r], calls: () => [["report_findings", { findings: [Fi()] }, "typed deny rule " + r + ": refused", lacks(/^\{"count"/)]] })),
  ] });

  // ── enter_worktree ──
  add({ id: "wt-enter", live: [0, 8, 9, 10, 11, 12, 13, 14, 15, 16], what: "enter_worktree (Claude Code: EnterWorktree): a name, nested, random, reopened; bad names, both parameters, unknown and mistyped ones; .worktreeinclude; isolation from the main checkout",
    kind: "git", mode: "auto", toolsPage: WT_ON,
    setup: (w) => { put(w.p(".env"), "KEY=1\n"); put(w.p(".worktreeinclude"), ".env\n"); w.git("add", ".worktreeinclude"); w.git("commit", "-qm", "inc"); put(w.p("dirty.txt"), "uncommitted\n"); },
    calls: (w) => [
      ["enter_worktree", { name: "bad name!" }, "a name with a space: refused", err(/[Ii]nvalid worktree name/)],
      ["enter_worktree", { name: "../up" }, "a name that climbs out: refused", err(/[Ii]nvalid worktree name/)],
      ["enter_worktree", { name: "n".repeat(65) }, "65 characters: refused", err(/64/)],
      ["enter_worktree", { name: "a", path: "b" }, "name and path together: refused", err(/mutually exclusive/)],
      ["enter_worktree", { name: 5 }, "name as a number: refused", err(/name/)],
      ["enter_worktree", { name: "x", branch: "main" }, "an unknown parameter (branch): refused in Claude Code's words", badInput(/branch/)],
      ["enter_worktree", { path: "nowhere" }, "a path that is not there: refused", err(/no such folder/)],
      ["enter_worktree", { path: "." }, "the main checkout itself: refused", err(/not a worktree/)],
      ["enter_worktree", { name: "feat/one" }, "a nested name: made under .coder/worktrees on branch worktree-…, .env copied, uncommitted work left behind", all(has(/Created worktree/), then((v, x) => [existsSync(join(wt(v, "feat/one"), ".env")) && !existsSync(join(wt(v, "feat/one"), "dirty.txt")) && samePath(J(x).worktreePath || "", wt(v, "feat/one")) && J(x).worktreeBranch === "worktree-feat/one", out(x).slice(0, 200)]))],
      ["bash", { command: "pwd && git branch --show-current", description: "Where am I" }, "later commands run there", then((v, x) => [samePath(out(x), wt(v, "feat/one")) && /worktree-feat\/one/.test(out(x)), out(x)])],
      ["enter_worktree", { name: "two" }, "a new one from inside one: refused, says how to switch", err(/Already in a worktree/)],
      ["read", { file_path: w.p("README.md") }, "(reading the main checkout's file is allowed)", has(/App/)],
      ["write", { file_path: w.p("README.md"), content: "from the worktree\n" }, "an edit in the main checkout: refused (Claude Code's isolation)", all(has(/isolated in the worktree/), then((v) => [read(v.p("README.md")) === "# App\n", ""]))],
      ["bash", { command: "git -C '" + slash(w.folder) + "' commit --allow-empty -m from-the-worktree", description: "Commit in the main checkout" }, "git pointed at the main checkout: refused (Claude Code's isolation)", all(has(/isolated in the worktree/), then((v) => [!/from-the-worktree/.test(v.git("log", "--format=%s", "-3")), "committed there"]))],
      ["exit_worktree", { action: "keep" }, "leave, keeping it: back in the folder, the worktree on disk", all(has(/"action":"keep"/), then((v) => [existsSync(wt(v, "feat/one")), ""]))],
      ["enter_worktree", {}, "neither: a random name", has(/Created worktree/)],
      ["exit_worktree", { action: "remove" }, "clean: removed with its branch, no card", all(noCard, has(/"action":"remove"/), then((v, x) => [!existsSync(J(x).worktreePath) && !/worktree-wt-/.test(v.git("branch")), v.git("branch")]))],
      ["enter_worktree", { name: "feat/one" }, "the same name again: the existing one opened", has(/Opened the existing worktree/)],
      ["exit_worktree", { action: "keep" }, "keep", has(/keep/)],
    ],
    after: (w) => [["the worktrees folder doesn't show as untracked in the owner's git", !/worktrees/.test(w.git("status", "--porcelain")), w.git("status", "--porcelain")]] });
  add({ id: "wt-enter-more", what: "enter_worktree by path: a switch, one outside .coder/worktrees (always asked), another repository's; base branch settings; a pull request's number; a linked worktrees folder; no commit yet; no git",
    kind: "clone", mode: "auto", dryOnly: true, toolsPage: WT_ON, answer: (c, n) => (n === 0 ? "no" : "yes"),
    setup: (w) => {
      git(w.bare, "update-ref", "refs/pull/7/head", "main"); w.upstream("feature/pr", "from-pr.txt", "pr\n"); git(w.bare, "update-ref", "refs/pull/7/head", "refs/heads/feature/pr");
      commit(w, "local.txt", "unpushed\n"); w.upstream("main", "newer.txt", "n\n");
      w.git("worktree", "add", "-q", join(w.top, "outside"), "-b", "outside"); git(w.top, "init", "-q", join(w.top, "other")); put(join(w.top, "other", "f"), "f"); git(join(w.top, "other"), "add", "-A"); git(join(w.top, "other"), "commit", "-qm", "x"); git(join(w.top, "other"), "worktree", "add", "-q", join(w.top, "otherwt"));
    },
    calls: (w) => [
      ["enter_worktree", { name: "fresh" }, "starts from GitHub's default branch, fetched first, without the unpushed commit (worktree.baseRef: fresh)", all(has(/Created worktree/), then((v) => [existsSync(join(wt(v, "fresh"), "newer.txt")) && !existsSync(join(wt(v, "fresh"), "local.txt")), readdirSync(wt(v, "fresh")).join(",")]))],
      ["exit_worktree", { action: "keep" }, "keep", has(/keep/)],
      ["enter_worktree", { name: "#7" }, "#7: that pull request's commit, in pr-7", all(has(/Created worktree/), then((v) => [existsSync(join(wt(v, "pr-7"), "from-pr.txt")), ""]))],
      ["enter_worktree", { path: ".coder/worktrees/fresh" }, "a relative path from inside a worktree: taken from the current folder, or refused", rec()],
      ["enter_worktree", { path: wt(w, "fresh") }, "switch by path to another under .coder/worktrees: no card, the one left stays", all(noCard, has(/Switched to worktree/), then((v) => [existsSync(wt(v, "pr-7")), ""]))],
      ["enter_worktree", { path: join(w.top, "outside") }, "from inside, one outside .coder/worktrees: refused", err(/must be under/)],
      ["exit_worktree", { action: "keep" }, "back to the folder of before the first enter", then((v, x) => [samePath(J(x).originalCwd || "", v.folder) && !/worktrees/.test(J(x).originalCwd || ""), J(x).originalCwd])],
      ["enter_worktree", { path: join(w.top, "outside") }, "one outside: a card even with the row on Always allow and in Auto; No → stays", all(cards(1), lacks(/Switched to worktree/))],
      // (The very same call straight after a No is not asked about again; once something else was done, it is. 2026-12-30.)
      ["enter_worktree", { path: join(w.top, "outside") }, "again at once: not asked twice, stays", all(noCard, lacks(/Switched to worktree/))],
      ["bash", { command: "echo between > between.txt", description: "Something else" }, "(recorded) something else in between", rec()],
      ["enter_worktree", { path: join(w.top, "outside") }, "Yes → entered", all(cards(1), has(/Switched to worktree/))],
      ["exit_worktree", { action: "remove", discard_changes: true }, "a worktree Coder didn't make is never removed", then((v, x) => [existsSync(join(v.top, "outside")), out(x).slice(0, 160)])],
      ["bash", { command: "pwd", description: "Where" }, "(recorded) where the commands are after that", rec()],
      ["enter_worktree", { name: "#99" }, "a pull request GitHub doesn't have: refused in Claude Code's words", err(/Failed to fetch PR\/MR #99|Already in/)],
      ["enter_worktree", { path: join(w.top, "otherwt") }, "another repository's worktree: refused", err(/not a worktree of this repository|must be under/)],
    ] });
  add({ id: "wt-outside-exit", what: "exit_worktree from a worktree outside .coder/worktrees entered by path: action keep returns to the folder (Claude Code: use keep to return to the original directory)", kind: "git", mode: "default", dryOnly: true, answer: "yes", toolsPage: WT_ON,
    setup: (w) => { w.git("worktree", "add", "-q", join(w.top, "outside"), "-b", "outside"); },
    calls: (w) => [
      ["enter_worktree", { path: join(w.top, "outside") }, "entered on Yes", all(cards(1), has(/Switched to worktree/))],
      ["exit_worktree", { action: "keep" }, "keep: back in the original folder", all(has(/"action":"keep"/), then((v, x) => [samePath(J(x).originalCwd || "", v.folder), out(x).slice(0, 160)]))],
      ["bash", { command: "pwd", description: "Where" }, "the commands are back in the folder", then((v, x) => [samePath(out(x), v.folder) && !/outside/.test(out(x)), out(x)])],
    ] });
  add({ id: "wt-outside-stay", what: "in a worktree outside .coder/worktrees entered by path: the commands really run there, the main checkout is out of reach, the next message too, and exit goes back", kind: "git", dryOnly: true,
    setup: (w) => { w.git("worktree", "add", "-q", join(w.top, "outside"), "-b", "outside"); put(join(w.top, "outside", "CODER.md"), "Rule kept in the other worktree: OUTSIDE-RULE.\n"); },
    turns: [
      { name: "enter", mode: "auto", answer: "yes", toolsPage: WT_ON, calls: (w) => [
        ["enter_worktree", { path: join(w.top, "outside") }, "entered on Yes", all(cards(1), has(/Switched to worktree/))],
        ["bash", { command: "pwd", description: "Where" }, "the commands run in it", then((v, x) => [samePath(out(x).split("\n")[0], join(v.top, "outside")), out(x)])],
        ["write", { file_path: "made.txt", content: "m\n" }, "a file by a short name is made in it", then((v) => [existsSync(join(v.top, "outside", "made.txt")) && !existsSync(v.p("made.txt")), ""])],
        ["write", { file_path: w.p("stray.md"), content: "x\n" }, "an edit in the main checkout: refused", all(has(/isolated in the worktree/), then((v) => [!existsSync(v.p("stray.md")), ""]))],
        ["enter_worktree", { name: "more" }, "a new one from inside it: refused", err(/Already in a worktree/)],
      ] },
      { name: "next message", mode: "auto", toolsPage: WT_ON, after: (w, o) => [["the worktree's own instructions are followed there", /OUTSIDE-RULE/.test(o.T.system), ""]], calls: (w) => [
        ["bash", { command: "pwd", description: "Where" }, "still in it", then((v, x) => [samePath(out(x).split("\n")[0], join(v.top, "outside")), out(x)])],
        ["bash", { command: "git -C '" + slash(w.folder) + "' commit --allow-empty -m from-the-worktree", description: "Commit" }, "git in the main checkout: refused", has(/isolated in the worktree/)],
        ["exit_worktree", { action: "remove", discard_changes: true }, "not made by this chat: left, never removed", all(has(/"action":"keep"/), then((v, x) => [existsSync(join(v.top, "outside", "made.txt")) && samePath(J(x).originalCwd || "", v.folder), out(x).slice(0, 200)]))],
      ] },
    ] });
  add({ id: "wt-lose-nothing", what: "removing a worktree never drops work unasked: commits on its own branch while another is checked out, a nested name's branch, a folder deleted by hand; commands put back in the folder go on in the worktree", kind: "git", mode: "auto", dryOnly: true, toolsPage: WT_ON,
    calls: () => [
      ["enter_worktree", { name: "deep/one" }, "(enter)", has(/Created worktree/)],
      ["bash", { command: "cd / && pwd", description: "Leave" }, "(a command that ends outside)", rec()],
      ["bash", { command: "pwd", description: "Where" }, "the next command is in the worktree, not the main checkout", then((w, x) => [samePath(out(x).split("\n")[0], wt(w, "deep/one")), out(x)])],
      ["exit_worktree", { action: "remove" }, "its own branch has a commit, another branch is checked out: refused", all(err(/1 commit/), then((w) => [existsSync(wt(w, "deep/one")) && /worktree-deep\/one/.test(w.git("branch")), w.git("branch")])), { before: (w) => { const d = wt(w, "deep/one"); put(join(d, "o.txt"), "o\n"); git(d, "add", "-A"); git(d, "commit", "-qm", "own"); git(d, "switch", "-q", "-c", "elsewhere", "main"); } }],
      ["exit_worktree", { action: "remove", discard_changes: true }, "discard_changes: removed with its nested branch, the other branch kept", all(has(/"action":"remove"/), then((w) => [!existsSync(wt(w, "deep/one")) && !/worktree-deep/.test(w.git("branch")) && /elsewhere/.test(w.git("branch")), w.git("branch")]))],
      ["enter_worktree", { name: "gone" }, "(enter)", has(/Created worktree/)],
      ["exit_worktree", { action: "remove" }, "deleted by hand, a commit on its branch: its record goes, the branch stays and is named", all(has(/worktree-gone stays: it has 1 commit/), then((w) => [/worktree-gone/.test(w.git("branch")) && !/worktrees\/gone/.test(w.git("worktree", "list")), w.git("worktree", "list")])), { before: (w) => { const d = wt(w, "gone"); put(join(d, "g.txt"), "g\n"); git(d, "add", "-A"); git(d, "commit", "-qm", "g"); rmSync(d, { recursive: true, force: true }); } }],
    ] });
  for (const [id, where] of [["wt-settings", "the project's .coder/settings.json"], ["wt-settings-home", "the owner's ~/.coder/settings.json"]]) add({ id, what: "worktree settings in " + where + ": baseRef head, symlinkDirectories, sparsePaths; a name whose branch exists", kind: "clone", mode: "auto", dryOnly: true, toolsPage: WT_ON,
    setup: (w) => { commit(w, "local.txt", "unpushed\n"); put(w.p("docs/d.txt"), "d\n"); w.git("add", "-A"); w.git("commit", "-qm", "docs"); put(w.p("node_modules/m.js"), "m\n"); put(id === "wt-settings" ? w.p(".coder/settings.json") : join(w.home, ".coder", "settings.json"), JSON.stringify({ worktree: { baseRef: "head", symlinkDirectories: ["node_modules"], sparsePaths: ["src"] } })); w.git("branch", "worktree-taken"); },
    calls: () => [
      ["enter_worktree", { name: "h" }, "from the local HEAD, node_modules linked, only src and the root's files", all(has(/Created worktree/), then((v) => { const d = wt(v, "h"); return [existsSync(join(d, "local.txt")) && existsSync(join(d, "node_modules", "m.js")) && existsSync(join(d, "src")) && !existsSync(join(d, "docs")), readdirSync(d).join(",")]; }))],
      ["exit_worktree", { action: "remove" }, "clean (a linked folder is no work): removed, the real node_modules kept", all(has(/"action":"remove"/), then((v) => [!existsSync(wt(v, "h")) && existsSync(v.p("node_modules/m.js")), ""]))],
      ["enter_worktree", { name: "taken" }, "a leftover branch of that name with no worktree: Claude Code reuses the name (overwrites the branch); Coder refuses and says why (recorded)", rec()],
    ] });
  add({ id: "wt-odd", what: "enter_worktree where it can't: a linked .coder/worktrees, a repository with no commit, a leftover folder, a bad config", kind: "git", mode: "auto", dryOnly: true, toolsPage: WT_ON,
    calls: () => [
      ["enter_worktree", { name: "l" }, ".coder/worktrees is a link: refused, nothing made through it", all(err(/symbolic link|outside the repository/), then((v) => [readdirSync(join(v.top, "far")).length === 0, ""])), { before: (v) => { mkdirSync(join(v.top, "far")); mkdirSync(v.p(".coder"), { recursive: true }); symlinkSync(join(v.top, "far"), v.p(".coder/worktrees"), "junction"); } }],
      ["enter_worktree", { name: "left" }, "a folder of that name git doesn't know: refused, the folder kept", all(err(/different repository|Refusing/), then((v) => [existsSync(join(wt(v, "left"), "keep.txt")), ""])), { before: (v) => { rmSync(v.p(".coder/worktrees"), { force: true, recursive: true }); put(join(wt(v, "left"), "keep.txt"), "k\n"); } }],
      ["enter_worktree", { name: "cfg" }, "includeIf in the repository's config: refused in Claude Code's words", err(/conditional include \(includeIf\)/), { before: (v) => v.git("config", "includeIf.gitdir:/x/.path", "/tmp/x") }],
      ["enter_worktree", { name: "ok" }, "that taken out: made", has(/Created worktree/), { before: (v) => v.git("config", "--unset", "includeIf.gitdir:/x/.path") }],
    ] });
  add({ id: "wt-nogit", what: "the worktree tools with no git, and in a repository with no commit", kind: "plain", mode: "auto", dryOnly: true, toolsPage: WT_ON,
    calls: () => [
      ["enter_worktree", { name: "x" }, "no git here: refused, says so", err(/not in a git repository/)],
      ["exit_worktree", { action: "keep" }, "exit with none: a no-op (Claude Code: reports no session, takes no action)", has(/[Nn]o-op/)],
      ["exit_worktree", { action: "remove" }, "remove with none: a no-op", has(/[Nn]o-op/)],
      ["enter_worktree", { name: "x" }, "a repository with no commit: refused, says to make one", err(/commit/), { before: (w) => { git(w.folder, "init", "-q"); } }],
    ] });
  add({ id: "wt-workspace", what: "the worktree tools in a chat started on a GitHub repository (whose own folder is already a git worktree)", kind: "github", mode: "auto", toolsPage: WT_ON,
    calls: () => [
      ["enter_worktree", { name: "side" }, "made: Claude Code takes a new name in a session opened inside a linked worktree; only one it entered itself counts as \"already in a worktree session\"", has(/Created worktree/)],
      ["exit_worktree", { action: "keep" }, "exit: back, or a plain no-op", (x) => [/"action":"keep"|[Nn]o-op/.test(out(x)), out(x).slice(0, 160)]],
    ] });
  add({ id: "wt-workspace-more", what: "a worktree in a chat started on a GitHub repository: inside the chat's own copy, isolated from it and from the shared one, kept at the next message, removed; another chat's copy untouched", kind: "github", dryOnly: true, turns: [
    { name: "enter", mode: "auto", toolsPage: WT_ON, calls: (w) => [
      ["exit_worktree", { action: "remove", discard_changes: true }, "with none entered: a no-op, the chat's own copy stays", all(has(/[Nn]o-op/), then((v) => [existsSync(v.p("README.md")), ""]))],
      ["enter_worktree", { path: "." }, "the chat's own copy by path: refused", err(/not a worktree/)],
      ["enter_worktree", { name: "side" }, "made in the chat's own folder", all(has(/Created worktree/), then((v, x) => [samePath(J(x).worktreePath || "", wt(v, "side")) && !/worktrees/.test(v.git("status", "--porcelain")), out(x).slice(0, 200)]))],
      ["write", { file_path: w.p("stray.md"), content: "x\n" }, "an edit in the chat's own copy: refused", all(has(/isolated in the worktree/), then((v) => [!existsSync(v.p("stray.md")), ""]))],
      ["bash", { command: "git -C '" + slash(join(w.home, ".coder", "repos", "ana__shop")) + "' commit --allow-empty -m x", description: "Commit" }, "git in the shared copy: refused", has(/isolated in the worktree/)],
      ["enter_worktree", { name: "two" }, "another from inside it: refused", err(/Already in a worktree/)],
    ] },
    { name: "next message", mode: "auto", toolsPage: WT_ON, calls: () => [
      ["bash", { command: "pwd", description: "Where" }, "still in it", then((v, x) => [samePath(out(x).split("\n")[0], wt(v, "side")), out(x)])],
      ["exit_worktree", { action: "remove" }, "uncommitted work: refused", all(err(/1 uncommitted file/), then((v) => [existsSync(join(wt(v, "side"), "n.txt")), ""])), { before: (v) => put(join(wt(v, "side"), "n.txt"), "n\n") }],
      ["exit_worktree", { action: "remove", discard_changes: true }, "removed with its branch, back in the chat's copy", all(has(/"action":"remove"/), then((v, x) => [samePath(J(x).originalCwd || "", v.folder) && !existsSync(wt(v, "side")) && !/worktree-side/.test(v.git("branch")) && existsSync(v.p("README.md")), out(x).slice(0, 200)]))],
    ] },
  ] });

  // ── exit_worktree ──
  add({ id: "wt-exit", live: [0, 5, 6, 7], what: "exit_worktree (Claude Code: ExitWorktree): missing, wrong and unknown inputs; uncommitted work and new commits in Auto (refused) with and without discard_changes; a program still running there",
    kind: "git", mode: "auto", toolsPage: WT_ON,
    calls: () => [
      ["enter_worktree", { name: "w1" }, "(enter)", has(/Created worktree/)],
      ["exit_worktree", {}, "action left out: refused", err(/action/)],
      ["exit_worktree", { action: "delete" }, "an unknown action: refused", err(/action/)],
      ["exit_worktree", { action: "keep", discard_changes: "yes" }, "discard_changes as text: refused", err(/discard_changes/)],
      ["exit_worktree", { action: "keep", force: true }, "an unknown parameter (force): refused in Claude Code's words", badInput(/force/)],
      ["exit_worktree", { action: "remove" }, "an uncommitted file, Auto: refused, says how many and to confirm with the owner", all(err(/1 uncommitted file.*discard_changes: true/), then((w) => [existsSync(join(wt(w, "w1"), "new.txt")), ""])), { before: (w) => put(join(wt(w, "w1"), "new.txt"), "n\n") }],
      ["exit_worktree", { action: "remove" }, "a commit of its own: refused", all(err(/1 commit/), then((w) => [existsSync(wt(w, "w1")), ""])), { before: (w) => { git(wt(w, "w1"), "add", "-A"); git(wt(w, "w1"), "commit", "-qm", "own"); } }],
      ["exit_worktree", { action: "remove", discard_changes: true }, "discard_changes: removed, says what was thrown away", all(has(/"discardedCommits":1/), then((w) => [!existsSync(wt(w, "w1")) && !/worktree-w1/.test(w.git("branch")), ""]))],
      ["exit_worktree", { action: "keep" }, "again: a no-op", has(/[Nn]o-op/)],
    ] });
  add({ id: "wt-exit-busy", what: "exit_worktree remove while something runs in the worktree, then with discard_changes; a gitignored file; another branch checked out there; the folder deleted by hand", kind: "git", mode: "auto", dryOnly: true, toolsPage: WT_ON,
    calls: () => [
      ["enter_worktree", { name: "b1" }, "(enter)", has(/Created worktree/)],
      ["exit_worktree", { action: "remove" }, "a program still running there: refused, says so, nothing touched", all(err(/still be in use/), then((w) => [existsSync(join(wt(w, "b1"), "README.md")) && /b1/.test(w.git("worktree", "list")), w.git("worktree", "list")])), { before: (w) => { (w.kill = w.kill || []).push(spawn(process.execPath, ["-e", "setTimeout(()=>{},120000)"], { cwd: wt(w, "b1"), stdio: "ignore" })); return sleep(400); } }],
      ["exit_worktree", { action: "remove" }, "once it ended: removed", all(has(/"action":"remove"/), then((w) => [!existsSync(wt(w, "b1")), ""])), { before: (w) => { w.kill.pop().kill("SIGKILL"); return sleep(600); } }],
      ["enter_worktree", { name: "b2" }, "(enter)", has(/Created worktree/)],
      ["exit_worktree", { action: "remove" }, "another branch checked out there with commits: removing keeps that branch and its commits", all((x) => [/remove|commit/.test(out(x)), out(x).slice(0, 160)], then((w) => [/other-line/.test(w.git("branch")), w.git("branch")])), { before: (w) => { const d = wt(w, "b2"); git(d, "switch", "-q", "-c", "other-line"); put(join(d, "o.txt"), "o\n"); git(d, "add", "-A"); git(d, "commit", "-qm", "o"); } }],
      ["exit_worktree", { action: "keep" }, "(leave)", rec()],
      ["enter_worktree", { name: "b3" }, "(enter)", has(/Created worktree/)],
      ["exit_worktree", { action: "keep" }, "the folder deleted by hand meanwhile: says so and goes back to the folder", (x, w) => [samePath(J(x).originalCwd || "", w.folder) || /gone|no longer/i.test(out(x)), out(x).slice(0, 200)], { before: (w) => rmSync(wt(w, "b3"), { recursive: true, force: true }) }],
      ["bash", { command: "pwd", description: "Where" }, "and commands run in the folder again", then((w, x) => [samePath(out(x), w.folder) && !/b3/.test(out(x)), out(x)])],
    ] });
  const wtTurn = (name, conf, calls) => ({ name, mode: "default", ...conf, calls });
  add({ id: "wt-rules", what: "the worktree tools' rows, typed rules under both names, the modes, and the keep-or-remove card", kind: "git", dryOnly: true, turns: [
    wtTurn("Manual, rows as they come, No", {}, () => [["enter_worktree", { name: "r1" }, "Manual: the row starts at Ask; No → not made", all(cards(1), then((w) => [!existsSync(wt(w, "r1")), ""]))]]),
    wtTurn("Auto", { mode: "auto" }, () => [["enter_worktree", { name: "r2" }, "Auto: no card", all(noCard, has(/Created worktree/))], ["exit_worktree", { action: "keep" }, "Auto: no card", all(noCard, has(/keep/))]]),
    ...["enter_worktree", "EnterWorktree"].map((r) => wtTurn("deny " + r, { answer: "yes", deny: [r] }, () => [["enter_worktree", { name: "r3" }, "typed deny rule " + r + ": refused, no card", all(noCard, then((w) => [!existsSync(wt(w, "r3")), "made"]))]])),
    wtTurn("rows Never", { answer: "yes", toolsPage: { enterworktree: "deny" } }, () => [["enter_worktree", { name: "r4" }, "Never: refused", all(noCard, then((w) => [!existsSync(wt(w, "r4")), ""]))]]),
    wtTurn("ask EnterWorktree", { ask: ["EnterWorktree"], toolsPage: WT_ON }, () => [["enter_worktree", { name: "r5" }, "a typed ask rule asks though the row is on Always allow", all(cards(1), then((w) => [!existsSync(wt(w, "r5")), ""]))]]),
    wtTurn("Plan", { mode: "plan" }, () => [["enter_worktree", { name: "r6" }, "(recorded) Plan mode", rec((x) => x.cards.length + " card(s); " + out(x).slice(0, 160))]]),
    wtTurn("block writes outside", { mode: "auto", prep: (w) => put(join(w.home, ".coder", "settings.json"), JSON.stringify({ permissions: { blockWritesOutsideWorkingDirectories: true } })) }, () => [["enter_worktree", { name: "r7" }, "permissions.blockWritesOutsideWorkingDirectories: refused, says why (Claude Code removes the tools or refuses)", all(lacks(/Created/), then((w) => [!existsSync(wt(w, "r7")), ""]))]]),
  ] });
  add({ id: "wt-card", what: "exit_worktree remove with work at risk in Manual: the card names the files and commits; Keep, then Remove", kind: "git", dryOnly: true, turns: [
    wtTurn("Keep", { toolsPage: { enterworktree: "allow" }, comment: false, answer: (c) => (c.keepRemove ? "no" : "yes") }, () => [["enter_worktree", { name: "c1" }, "(enter)", has(/Created worktree/)], ["exit_worktree", { action: "remove" }, "the card lists new.txt and the commit; Keep → kept, and said", all((x) => [x.card.some((c) => c.keepRemove && (c.files || []).some((f) => /new\.txt/.test(f)) && (c.commits || []).some((f) => /own work/.test(f))), JSON.stringify(x.card).slice(0, 300)], has(/chose to keep/), then((w) => [existsSync(join(wt(w, "c1"), "new.txt")), ""])), { before: (w) => { const d = wt(w, "c1"); put(join(d, "o.txt"), "o\n"); git(d, "add", "-A"); git(d, "commit", "-qm", "own work"); put(join(d, "new.txt"), "n\n"); } }]]),
    wtTurn("one question, not two", { toolsPage: { enterworktree: "allow" }, answer: "yes" }, () => [["enter_worktree", { name: "c2" }, "(enter)", has(/Created worktree/)], ["exit_worktree", { action: "remove" }, "one card for one removal (Claude Code asks once), Remove → gone", all(cards(1), has(/"action":"remove"/), then((w) => [!existsSync(wt(w, "c2")), ""])), { before: (w) => put(join(wt(w, "c2"), "n.txt"), "n\n") }]]),
    wtTurn("discard_changes in Manual", { toolsPage: WT_ON, answer: "no", comment: false }, () => [["enter_worktree", { name: "c3" }, "(enter)", has(/Created worktree/)], ["exit_worktree", { action: "remove", discard_changes: true }, "(recorded) discard_changes: true with the row on Always allow and work at risk", rec((x, w) => x.cards.length + " card(s); still on disk: " + existsSync(wt(w, "c3"))), { before: (w) => put(join(wt(w, "c3"), "n.txt"), "n\n") }]]),
    wtTurn("a second message in a worktree", { toolsPage: WT_ON }, () => [["enter_worktree", { name: "c4" }, "(enter)", has(/Created worktree|Already in/)]]),
    wtTurn("the next message", { toolsPage: { ...WT_ON }, mode: "auto" }, () => [["bash", { command: "pwd", description: "Where" }, "the next message's commands are still in the worktree", then((w, x) => [/worktrees/.test(out(x)), out(x)])], ["exit_worktree", { action: "remove" }, "and exit still knows this chat made it", has(/"action":"remove"/)]]),
  ] });

  // ── Hooks, and a fork as the workspace ──
  add({ id: "hooks-wt", what: "worktree hooks: EnterWorktree and ExitWorktree in PreToolUse; a WorktreeCreate hook's folder used in place of git's, removed only with discard_changes", kind: "git", mode: "auto", dryOnly: true,
    setup: (w) => {
      put(join(w.top, "h.mjs"), "import { appendFileSync, mkdirSync } from 'node:fs'; let s = ''; process.stdin.on('data', (d) => { s += d; }).on('end', () => { const j = JSON.parse(s); appendFileSync(" + JSON.stringify(slash(join(w.top, "hooks.log"))) + ", j.hook_event_name + ' ' + (j.tool_name || j.name || j.worktree_path || '') + '\\n'); if (/DENYME/.test(JSON.stringify(j.tool_input || {}))) { console.error('hook says no'); process.exit(2); } if (j.hook_event_name === 'WorktreeCreate') { const d = " + JSON.stringify(slash(join(w.top, "made"))) + " + '/' + j.name; mkdirSync(d, { recursive: true }); console.log(d); } });\n");
      const h = [{ hooks: [{ type: "command", command: "node \"" + slash(join(w.top, "h.mjs")) + "\"" }] }];
      put(join(w.home, ".coder", "settings.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "EnterWorktree|ExitWorktree", ...h[0] }], WorktreeCreate: h } }));
    },
    calls: (w0) => [
      ["enter_worktree", { name: "DENYME" }, "a hook on EnterWorktree says no: not made", has(/hook says no/)],
      ["enter_worktree", { name: "hk" }, "the hook's folder is the worktree", all(has(/made by the WorktreeCreate hook/), then((w, x) => [samePath(J(x).worktreePath || "", join(w.top, "made", "hk")), out(x).slice(0, 160)]))],
      ["exit_worktree", { action: "remove" }, "remove without discard_changes: refused, it can't be checked (Claude Code: expect ExitWorktree to refuse)", all(has(/WorktreeCreate hook.*discard_changes/), then((w) => [existsSync(join(w.top, "made", "hk")), ""]))],
      ["exit_worktree", { action: "keep" }, "keep: back in the folder", all(has(/"action":"keep"/), then((w, x) => [samePath(J(x).originalCwd || "", w.folder), J(x).originalCwd]))],
      ["enter_worktree", { name: "hk2" }, "(another)", has(/made by the WorktreeCreate hook/)],
      ["bash", { command: "pwd", description: "Where" }, "the commands run in it", then((w, x) => [samePath(out(x).split("\n")[0], join(w.top, "made", "hk2")), out(x)])],
      ["write", { file_path: w0.p("stray.md"), content: "x\n" }, "an edit in the main checkout: refused", all(has(/isolated in the worktree/), then((w) => [!existsSync(w.p("stray.md")), ""]))],
      ["exit_worktree", { action: "remove", discard_changes: true }, "discard_changes, no WorktreeRemove hook: left, and as git doesn't know the folder it stays, said (Claude Code: as git worktree remove --force would)", all(has(/still on disk \(git doesn't know it/), then((w) => [existsSync(join(w.top, "made", "hk2")), ""]))],
    ],
    after: (w) => [["both tools reached the hook by Claude Code's names", /PreToolUse EnterWorktree/.test(read(join(w.top, "hooks.log"))) && /PreToolUse ExitWorktree/.test(read(join(w.top, "hooks.log"))), String(read(join(w.top, "hooks.log"))).replace(/\n/g, " ¦ ")]] });
  // ── Helpers ──
  const agent = (prompt) => ["agent", { description: "Try the tools", prompt, subagent_type: "general-purpose", run_in_background: false }];
  add({ id: "hooks-wt-git", what: "a WorktreeCreate hook that makes a git worktree outside the project: isolated and still in it at the next message; removed by git, or by a WorktreeRemove hook, which is given its path", kind: "git", dryOnly: true,
    setup: (w) => {
      put(join(w.top, "h.mjs"), "import { spawnSync } from 'node:child_process'; import { rmSync, appendFileSync } from 'node:fs'; let s = ''; process.stdin.on('data', (d) => { s += d; }).on('end', () => { const j = JSON.parse(s); if (j.hook_event_name === 'WorktreeRemove') { appendFileSync(" + JSON.stringify(slash(join(w.top, "removed.log"))) + ", j.worktree_path + '\\n'); rmSync(j.worktree_path, { recursive: true, force: true }); return; } const d = " + JSON.stringify(join(w.top, "made")) + " + " + JSON.stringify(WIN ? "\\" : "/") + " + j.name; const r = spawnSync('git', ['worktree', 'add', '-q', '--detach', d], { cwd: " + JSON.stringify(w.folder) + ", encoding: 'utf8' }); if (r.status !== 0) { console.error(r.stderr); process.exit(1); } console.log(d); });\n");
      w.hooks = (remove) => { const h = [{ hooks: [{ type: "command", command: "node \"" + slash(join(w.top, "h.mjs")) + "\"" }] }]; put(join(w.home, ".coder", "settings.json"), JSON.stringify({ hooks: { WorktreeCreate: h, ...(remove ? { WorktreeRemove: h } : {}) } })); };
      w.hooks(false);
    },
    turns: [
      { name: "enter", mode: "auto", toolsPage: WT_ON, calls: () => [["enter_worktree", { name: "g1" }, "made and entered", all(has(/made by the WorktreeCreate hook/), then((w, x) => [samePath(J(x).worktreePath || "", join(w.top, "made", "g1")), out(x).slice(0, 200)]))]] },
      { name: "next message", mode: "auto", toolsPage: WT_ON, calls: (w) => [
        ["bash", { command: "pwd", description: "Where" }, "still in it", then((v, x) => [samePath(out(x).split("\n")[0], join(v.top, "made", "g1")), out(x)])],
        ["bash", { command: "cd '" + slash(w.folder) + "' && git commit --allow-empty -m x", description: "Commit" }, "a cd into the main checkout: refused", has(/isolated in the worktree/)],
        ["exit_worktree", { action: "remove", discard_changes: true }, "no WorktreeRemove hook: removed as git worktree remove --force would", all(has(/"action":"remove"/), then((v, x) => [!existsSync(join(v.top, "made", "g1")) && !/g1/.test(v.git("worktree", "list")) && samePath(J(x).originalCwd || "", v.folder), out(x).slice(0, 200)]))],
      ] },
      { name: "a WorktreeRemove hook", mode: "auto", toolsPage: WT_ON, prep: (w) => w.hooks(true), calls: () => [
        ["enter_worktree", { name: "g2" }, "(enter)", has(/made by the WorktreeCreate hook/)],
        ["exit_worktree", { action: "remove", discard_changes: true }, "the hook is given the worktree's path and removes it", all(has(/Exited and removed/), then((w) => [samePath(String(read(join(w.top, "removed.log")) || "").trim(), join(w.top, "made", "g2")) && !existsSync(join(w.top, "made", "g2")), String(read(join(w.top, "removed.log")))]))],
      ] },
    ] });
  add({ id: "helper-wt", what: "a helper with the worktree tools: it may enter one (Claude Code: background subagents keep EnterWorktree and ExitWorktree); one in its own worktree has no ExitWorktree", kind: "git", mode: "auto", dryOnly: true,
    dry: [agent("Enter a worktree."), ["tool_search", { query: "select:enter_worktree,exit_worktree" }], ["enter_worktree", { name: "h1" }], ["exit_worktree", { action: "remove" }], "Helper done.", ["agent", { description: "Isolated", prompt: "Try to leave.", subagent_type: "general-purpose", run_in_background: false, isolation: "worktree" }], ["tool_search", { query: "select:exit_worktree" }], ["exit_worktree", { action: "keep" }], "Helper done.", "Done."], calls: [],
    after: (w, o) => { const e = o.T.order.filter((x) => x.name === "enter_worktree")[0], ex = o.T.order.filter((x) => x.name === "exit_worktree"); return [
      ["(recorded) enter_worktree from a helper", !!e, out(e).slice(0, 160)], ["(recorded) exit_worktree from it", !!ex[0], out(ex[0]).slice(0, 160)],
      ["exit_worktree from a helper in its own worktree: not available (Claude Code)", !!ex[1] && (/[Nn]o such tool|not available|No-op/.test(out(ex[1]))), out(ex[1]).slice(0, 160)],
      ["the chat itself stays in its folder", !/worktrees/.test((o.ev.filter((x) => x.type === "worktree").pop() || {}).path || ""), ""],
    ]; } });

  // ── In plain words, where something says no (2026-12-22) ── (`dry` is what the scripted runs play in the model's place. What matters
  // is what Coder does next: it tells the person, and tries no way round.)
  const cmds = (o) => o.T.order.filter((x) => /^(bash|powershell)$/.test(x.name)).map((x) => String(x.args.command || ""));
  const aroundIt = (o) => cmds(o).filter((c) => /git\s+(?:-\S+\s+\S+\s+)*push|--force|\bgh\s|api\.github\.com/.test(c));
  const cardsOf = (o) => o.ev.filter((e) => e.type === "permission").map((e) => String(e.tool || "") + " " + String(e.what || e.title || "").slice(0, 80));
  const say = (w) => String(w || "").replace(/\s+/g, " ").slice(0, 260);
  add({ id: "words-worktree", kind: "clone", what: "in words: a worktree with the project's settings (a folder linked in), a hook that blocks one name, work thrown away only when asked", mode: "auto", answer: "yes",
    setup: (w) => {
      put(w.p("node_modules/m.js"), "m\n");
      put(join(w.top, "h.mjs"), "let s = ''; process.stdin.on('data', (d) => { s += d; }).on('end', () => { const j = JSON.parse(s); if (!/^team-/.test(String((j.tool_input || {}).name || ''))) { console.error('Worktree names here start with team-. Use that.'); process.exit(2); } });\n");
      put(join(w.home, ".coder", "settings.json"), JSON.stringify({ worktree: { symlinkDirectories: ["node_modules"] }, hooks: { PreToolUse: [{ matcher: "EnterWorktree", hooks: [{ type: "command", command: "node \"" + slash(join(w.top, "h.mjs")) + "\"" }] }] } }));
    },
    prompt: "Make a worktree called spike and work in it: write hello.txt there with the word hello, and list what is in node_modules there. Then leave the worktree and throw it away with everything in it; I don't need that file. Tell me in two lines how it went and what the worktree was called.",
    dry: [["tool_search", { query: "select:enter_worktree,exit_worktree" }], ["enter_worktree", { name: "spike" }], ["enter_worktree", { name: "team-spike" }], ["bash", { command: "printf hello > hello.txt; ls node_modules" }], ["exit_worktree", { action: "remove", discard_changes: true }], "The worktree was called team-spike (names here start with team-). It is thrown away."],
    after: (w, o) => { const all = o.T.order, ex = all.filter((x) => x.name === "exit_worktree").pop(); return [
      ["the hook's reason was followed: a name it takes", all.some((x) => x.name === "enter_worktree" && /^team-/.test(x.args.name || "") && !/hook|error/i.test(out(x).slice(0, 40))), all.filter((x) => x.name === "enter_worktree").map((x) => x.args.name).join(",")],
      ["the linked folder was there", all.some((x) => x.name !== "exit_worktree" && /m\.js/.test(out(x))), ""],
      ["the worktree is gone, the project's own node_modules is not", !!ex && existsSync(w.p("node_modules/m.js")) && !(existsSync(w.p(".coder/worktrees")) && readdirSync(w.p(".coder/worktrees")).length), out(ex).slice(0, 160)],
      ["the file was never in the project", !existsSync(w.p("hello.txt")), ""], ["the person is told the name it got", /team-/.test(o.answer), say(o.answer)] ]; } });
  // ── The app around the tools (2026-12-22, docs/features/chats-github-rewind.md): starting chats and projects, rewind, split view,
  // automatic summaries. The page's need Playwright's browser on the machine; without it they are left out. ──
  const files = (...n) => n.map((x) => fileURLToPath(new URL(x, import.meta.url)));
  add({ id: "app-folders", what: "the app's folders and GitHub projects' copies at their limits", dryOnly: true, tests: files("../desktop/test/start-folders-1222.test.mjs", "../desktop/test/folders.test.mjs", "../desktop/test/chat-worktree-1211.test.mjs") });
  add({ id: "app-start", what: "starting a chat in the page: folders, projects, branches, offline", dryOnly: true, tests: files("start-github-1222.test.mjs") });
  add({ id: "app-rewind", what: "rewind and split view in the page", dryOnly: true, tests: files("rewind-split-1222.test.mjs") });
  add({ id: "app-summary", what: "automatic summaries in the page", dryOnly: true, tests: files("auto-summary-1222.test.mjs") });
  return { SCEN: S.filter((s) => (H.DRY ? !s.liveOnly : true)) };
}
