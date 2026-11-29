# Owner notes

The owner's running log, newest first, in plain English. Started fresh on
2026-11-05: everything from the old website builder was deleted, and the old
log (81,000 lines) is in git history.

## 2026-11-29: /loop, agent rules, and agents that hit an API error

- **New /loop command**, like Claude Code's. `/loop 5m check the deploy` runs the prompt every 5 minutes. Odd times such as 7m are rounded to a clean step (6m), and Coder tells you what it picked. `/loop check CI` with no time lets Coder pick the wait each round, from 1 minute to 1 hour, and stop by itself when the job is done. A plain `/loop` runs the repository's `.claude/loop.md`, or else `~/.claude/loop.md` (up to 25,000 bytes), or else a built-in upkeep prompt. Claude Code's docs don't give that prompt's exact words, so ours follows their three steps: finish unfinished work, then look after the pull request (comments, failed CI, conflicts), then do a cleanup pass. Screenshot: `docs/screens/loop-1129.jpg`.
- **Agent rules now work fully.** `Agent(Explore)`, `Agent(model:opus)` and `Agent(isolation:worktree)` can block an agent, or ask you first with a card. Spaces around the colon don't matter, and `*` matches anything. This works for the agent tool and for agents inside workflows. Before, only exact deny rules with a type worked.
- **Agents that hit an API error** now behave as Claude Code's do. If the agent had already written some text, you get that text plus a note that it was cut off. If it had written nothing, it fails with "Agent terminated early due to an API error". A background agent is marked failed, and its message names the error and shows its last output.

## 2026-11-29: Overnight tools check, round 2 fixes

- **Skills that use PowerShell.** A skill whose settings say `shell: powershell` now runs its commands in PowerShell, as Claude Code does. Before, they ran in Bash by mistake. If PowerShell isn't turned on, the skill says so instead of running them.
- **Skills that change tool access ask first.** A skill that sets `allowed-tools` or `disallowed-tools` now shows an approval card before it loads, like one that sets hooks. Two separate checks of Claude Code's docs agreed on this.
- **Scheduled tasks:** a repeating task now ends after 30 days (Claude Code's new limit, was 7), names like MON or JAN are refused (numbers only, as Claude Code), and a self-paced /loop ends 30 days after it started.
## 2026-11-29: Workflows can't freeze Coder any more, and follow Claude Code's rules more closely

- **A runaway workflow script is stopped.** A script stuck in an endless loop (for example, right after waiting on an agent) used to freeze Coder's whole machine. Each step of a script now runs on its own, and one that runs too long is ended with a clear error ("the script ran for more than 5 seconds … endless loop?"). The rest of Coder keeps working.
- **Answers in a set shape get five tries.** When a workflow asks an agent for an answer in a set shape (a schema) and the answer doesn't fit, the agent is told what was wrong and tries again, up to five times. After that the step fails with the last problem, instead of quietly giving nothing. Inside a group of agents run side by side, that one slot gives nothing and the rest carry on (as in Claude Code).
- **Shapes are checked properly.** A shape that contradicts itself (a required field it also forbids) is refused before any agent starts. Answers are now checked all the way down (lists, nested fields, allowed values), not just the outer layer.
- **Your own agents work in workflows.** A workflow that names one of your repository's agents (.claude/agents) or a plugin's agent now runs that agent, with its instructions and tools, instead of a general helper. An unknown name fails with the list of agents there are.
- **A silent agent starts over.** An agent that produces nothing for too long (10 minutes, or the `stallMs` the script gives it) starts again from the same task, up to five times; then the step fails with "agent stalled on all 6 attempts".
- Unchanged: at most 3 helpers at once and 10 per job; the Tools page's Ask / Always allow / Never.

## 2026-11-29: Coder's helper agents get the same tools as Claude Code's

- **More tools for helper agents.** A helper agent Coder starts now has Claude Code's set: besides reading, searching, editing and commands, it can keep its own to-do list, watch a command (monitor), stop a background job, search its tools, enter or leave a worktree, message an agent it started, publish an artifact, and list or search skills and plugins. One Coder waits for can also list agents. A helper working in its own worktree copy can't "leave" it (as in Claude Code). Explore and Plan helpers get the read-only ones only.
- **Your Tools page still decides.** A tool you set to Never is not given to helpers either; Ask and Always allow work exactly as before.
- **A helper's to-do list is its own**: it no longer touches the chat's checklist.
- **Clearer instructions.** A helper is told to "hand back" its report only when it actually has that tool (auto mode); otherwise it is told to end with its report in words.
- **Stopping a task by a wrong ID** now lists the helper agents running in the background (with what each is doing), including ones another helper started, so the right one can be stopped.
- Not deployed yet.


## 2026-11-29: Coder can fork the conversation, as Claude Code does

- Coder can now start a "fork": a helper that gets a copy of the whole chat so far (same instructions, same tools, same model), so it needs no long briefing. Only its final answer comes back to the chat; its steps stay out.
- Good for trying two approaches side by side from the same point. It runs in the background by default.
- Limits, as in Claude Code: a fork can't start another fork; it doesn't get the hand-back tool; it can use its own worktree. Forks count toward Coder's caps (3 at once, 10 per job).
- To stop forks only, add the rule `Agent(fork)` to "never". To turn fork mode off, set `CLAUDE_CODE_FORK_SUBAGENT` to `0` in the repository's settings env.
- Tests added. Not deployed yet; not tried in the browser yet.

## 2026-11-29: Workflows now match Claude Code's rules in five more places

- A single parallel() or pipeline() step can take at most 4,096 items; a longer list stops the run with a clear error instead of quietly running.
- A workflow script that tries to load code with import() is refused before it starts.
- Plugins can carry workflows: a script in a plugin's workflows/ folder runs by the name plugin-name:workflow-name.
- Workflows can be turned off: "disableWorkflows": true in the repository's .claude/settings.json, or CODER_DISABLE_WORKFLOWS=1 (Claude Code's CLAUDE_CODE_DISABLE_WORKFLOWS=1 works too) in the environment. When off, Coder isn't offered the workflow tool.
- New setting workflowSizeGuideline (unrestricted, small, medium, large; medium if unset): it tells Coder roughly how many agents to aim for. It is advice only; the cost caps (3 at once, 10 per job) are unchanged.
- Not deployed yet.
## 2026-11-29: Connectors can bring skills (Claude Code's "Skills over MCP")

- **A connector can now give Coder skills, not just tools.** When a connector's server supports MCP's Skills extension, Coder lists its skills to Grok by name, like `claude_ai_Docs:pdf` (a plugin's server: `plugin_<plugin>_<server>:pdf`), and loads one with the skill tool when it fits the task.
- **Asking first, as Claude Code does.** In Auto, it loads without a card. Otherwise a card asks, with an **Allow this version** button: that version then loads without asking until the server changes the skill's files. In Plan, it asks every time. You typing `/claude_ai_Docs:pdf` yourself never asks.
- **Rules work too:** `Skill(mcp__docs__*)` in Never blocks all of that connector's skills (typed ones too), `Skill(claude_ai_Docs:pdf)` just one, and in Ask a card shows every time, even in Auto. `mcp__docs` in Never blocks its tools and skills. The saved "Allow this version" is a rule you can delete under Permission rules. Ask, Always allow and Never work as before.
- **Safety:** the skill's text and files are checked against the list the server gave (size and fingerprint) before Coder uses them; a changed or tampered file is refused. No skill file is read until it's needed.
- Tests: `coder/test/tools-audit-1129-mcpskills.test.mjs` (a fake server). Not deployed yet; needs a live check in the browser with a real connector that serves skills.


## 2026-11-29: Three tool gaps closed (worktrees, plan mode, ask_user previews)

- When the setting that blocks writes outside the working folders is on, Coder no longer offers the two worktree tools, and refuses one if Grok calls it anyway. Claude Code does the same.
- Plan mode's instructions now tell Grok to send Explore helpers to look around and a Plan helper to draft the plan, when the helper (agent) tool is available. Without it, the old "read the files yourself" steps stay.
- The ask_user tool's description now explains what goes in an option's preview (mockups, code, diagrams; shown side by side; single-choice questions only), which the preview field already pointed to.
- The Tools page's Ask / Always allow / Never are unchanged. Not deployed yet.


## 2026-11-29: Tests brought up to date after the Projects removal

- The checks now match your new design: no Projects tool, Plugins shows only Skills and Connectors, More shows Tools and Permission rules.
- One leftover fixed in the page: it still tried to start the removed Projects panel. That line is gone.
- Not deployed yet.

## 2026-11-29: Connect GitHub works on the first try, and lets you pick the account

- **Signing out does not forget GitHub.** Sign-out only ends your Go Farther session; your GitHub connection stays saved (now checked by a test).
- **"GitHub did not connect. Try again." on the first try is fixed.** On the first try GitHub sometimes sends you back without the small browser cookie Coder set when you clicked Connect (after GitHub's own sign-in or authorize step), and Coder refused it. Now, when that happens and the sign-in link is genuine and fresh, the page finishes the connection itself while you are signed in, and only for the account that started it.
- **Pick which GitHub account to connect.** Connect GitHub now opens GitHub's account picker, so it no longer signs in silently to the account you used last.
- Not deployed yet.
## 2026-11-29: Projects removed; pages save on their own; the 📎 menu; Plugins shows Skills and Connectors

- **Projects is gone.** No more More → Projects, no /projects page, no `projects` tool for Coder, no Worker routes for it. Your stored projects (coder/<uid>/owner-projects.json) are kept untouched, just no longer used. Gloopy never used it.
- **No more Done buttons** on Tools, Permission rules, Settings, Notifications, Skills and the other pages: "Back to chat" leaves. Every change saves the moment you make it. On Tools a small "Saved: Bash, Ask" note shows for a moment. Settings' hooks box (under Advanced) now saves when you click outside it (it had a "Save hooks" button before).
- **Connectors moved into the 📎 button.** The "Connectors" chip under the message box is gone; 📎 now opens a small menu: "Attach a file" and "Connectors" (the same per-chat on/off list as before). Gloopy's 📎 still opens the file picker. Picture: docs/screens/attach-menu-1129.jpg.
- **Plugins in the sidebar shows only Skills and Connectors.** Installed plugins, Commands, Helpers and Hooks are off the menu, but they all still work (repository commands, helpers and hooks still run). /plugins and their old addresses open Skills.
- **Why Tools showed "Ask" for AskUserQuestion, Task list, Plan mode and others:** their starting value has always been Always allow (since the page was built on 11-24). The page shows Ask only when an "Ask" choice is saved for that row in your account, so those rows were set to Ask at some point (by a click on the page). Nothing was overwritten; set them back on the Tools page if you want them on Always allow.
Tests: coder/test/tools-page.test.mjs, coder/test/app-pages-1129.test.mjs.
## 2026-11-29: Coder's answer appears word by word as Grok writes it

Before, Coder's answer showed up all at once at the end: Coder asked Grok for the whole answer in one piece, so there was nothing to show until it was finished. Now Coder asks Grok to send the answer as it writes it. The words go from Coder's machine to the Worker to the page while Grok is still writing, and the page shows them word by word at a steady pace. If a burst of words arrives at once, the page speeds up to catch up. Markdown formatting is drawn as the text comes in. When the answer is finished, the saved message replaces the draft and is the same as before. Tool steps are unchanged, a subagent's own words are not streamed into your chat, text that went stale is dropped from the page, and if you reload during an answer you see the words so far. Grok's prompt cache is unaffected, because the start of the request is the same. Tests: `coder/test/streamed-answer.test.mjs`.

## 2026-11-29: Repositories is a page like the others

Repositories (in the sidebar) now opens as a page like Tools and Permission rules: Back to chat at the top, the title Repositories, the same width. Everything on it stays: your repositories with Code review, Disconnect GitHub, open any public repository; clicking one starts a new chat. Its address /repositories survives back, forward and reload. New chat's repository picker and the first-run Connect GitHub screen are unchanged. Picture: docs/screens/repos-page-1129.jpg.

## 2026-11-29: The Tools page shows only tools

You asked for the Tools page to list only Coder's tools. Taken off the page: Connector tools, Connector files, Projects, Install plugin, Save skill and EndConversation (none of them is one of the agent's tools). They still work exactly as before, with your saved choice or their starting value; they are just not shown. GitHub's rows were already on the Connectors page, not here. Skill now has its own "Skills" group. ReportFindings and SendFeedback stay: they are real tools the agent calls. 32 rows now. Screenshot: docs/screens/tools-only-1129.jpg.

## 2026-11-29 — Deploys happen on their own now

You asked that finished work goes live without you saying "deploy". From now on, once a fix passes its tests, Claude merges it, deploys it to gofarther.dev and tests it in the browser. Also deployed today: new chats only show in Recents after the first message.

## 2026-11-29: Empty chats stay out of Recents

Like Claude Code, a new chat shows in Recents only once its first message is sent.
Picking a repository still opens the chat and starts its machine at once, but no
"New chat · repo" row appears (on any device) until you send something. Chats
already saved with no message are hidden the same way. An empty chat left for
over an hour is cleaned up (its record and its machine) the next time the list
loads; a chat with any saved message is never touched. Gloopy has one fixed
chat, so nothing changes there.


## 2026-11-29: Coder's words now name only Auto and Plan

An approved plan says "Approved · Auto"; the connector Tool permissions text, the
/permissions command and the help page no longer mention Accept edits. Gloopy keeps
its own modes and wording.

## 2026-11-29: Sidebar items open as their own pages, each with its own address

- What used to open as a pop-up over the chat now opens as a full page where the chat is, with the sidebar still there:
  Tools, Permission rules, Projects, Repositories, Plugins and everything under it (Installed plugins, Skills, Commands,
  Helpers, Hooks, Connectors), and the gear's Settings and Notifications (Gloopy's Settings too, in Gloopy's tab).
  It's still one page per item, not one big settings page. What's on each page and how it works hasn't changed.
- Each page has its title at the top and "Back to chat" above it. Clicking a chat in Recents or New chat also takes you
  back to the chat.
- Each page has its own address: gofarther.dev/tools, /permissions, /projects, /repositories, /plugins,
  /plugins/skills, /plugins/connectors, /settings, /notifications (and /gloopy/settings). Back and forward work,
  reloading keeps you on the page, and opening the address directly opens that page.
- The small menus in the chat (Auto/Plan, model, effort, this chat's connectors, the environment) are still small pop-ups.
- Screenshots: docs/screens/pages-1129-tools.jpg, pages-1129-permissions.jpg, pages-1129-settings.jpg.
## 2026-11-29: The plan card now looks like design A, "Clean document"

You picked A. Coder's plan card has no inner box any more: a small "CODER'S PLAN" label with
the icon, the plan's title large with a thin line under it, small grey section labels
(Context, Approach, Verification), file and function names as soft grey chips, "Edit plan",
a divider, "Would you like to proceed?", then two buttons side by side: black "Approve plan"
and outlined "Keep planning" (same as before; keys 1 and 2 still work). "Tell Coder what to
change" sits under them. Once answered, the card keeps the plan with "Approved" under a
divider. Works in dark mode and on a phone. Gloopy's plan card keeps its three choices.
Pictures: `docs/screens/plan-A-real-short.jpg`, `docs/screens/plan-A-real-long.jpg`.
Not deployed yet; not tried live on gofarther.dev yet.

## 2026-11-28: Two fixes to the new permission design, from the live test

- **Plan no longer asks to write its own plan.** In Plan, asking "create hello.txt" showed a normal Allow/Deny card
  ("Coder requested permissions to use Write…") before the plan card, because Write is on Ask on the Tools page. Now
  Coder's own plan file for the chat is always written without a card in Plan, whatever the Write or Edit row says, as
  Claude Code does. Only that one file: any other file still asks, and rules you wrote yourself still apply. Then the
  plan card shows as usual.
- **Never says "Never on your Tools page".** With Bash on Never, Coder said Bash "is blocked by a permission rule".
  Now the refusal reads "Bash is set to Never on your Tools page", Coder is told which tools you set to Never there (so
  it names the right place), and the "tools removed" note says "Set to Never on the owner's Tools page". The same for
  every tool on Never (Write, WebFetch...). Ask cards say "Your Tools page says to ask before Coder uses …" (Bash,
  WebFetch, connector tools and the others; Write and Edit on Ask with Plan off still show their edit card).
- Tests: `coder/test/permissions-1128-fixes.test.mjs`.


## 2026-11-28: New permission design: the Tools page decides, and one switch, Auto or Plan

Your choice, and on purpose different from Claude Code (which has Auto, Accept edits, Plan and Manual).
- **The Tools page (More → Tools) is the only ask/allow setting.** Every tool shows plainly Ask, Always allow or Never.
  No more "(default)" label. Tools that only look start at **Always allow**: Read, Grep, Glob, LSP, WebFetch, WebSearch,
  TaskStop, SendMessage, SendUserFile, PushNotification, Connector files, Skill, Projects, AskUserQuestion, Task list,
  Plan mode, ReportFindings, SendFeedback, and GitHub's Read pull request and Review. Tools that change or run things start
  at **Ask**: Write, Edit, NotebookEdit, Bash, PowerShell, Monitor, Browser, Agent, Workflow, CronCreate, ScheduleWakeup,
  RemoteTrigger, Artifact, EnterWorktree, ExitWorktree, Connector tools, Install plugin, Save skill, Undo, and GitHub's
  Push branch, Create or update pull request, Post review comments, Reply to a review comment and Auto-fix.
  EndConversation stays Never. Anything you already picked stays as you picked it.
- **Under the message box there is now one switch with two options: Auto and Plan.** The old menu (Auto, Accept edits,
  Plan, Manual) is gone. The new Auto is not the old Auto: it never uses the old AI checker. Chats that were in Auto,
  Accept edits or Manual are now in Auto. Ctrl/Cmd+Shift+M switches between them (the 1-4 keys are gone).
- **Auto:** each tool does exactly what the Tools page says. Ask shows a card every time, even for `ls`. Each row
  decides for its own tool only: Edit on Ask does not make Write or a Bash command that writes a file ask.
- **Plan:** Coder only looks and plans. Nothing that changes things runs until you approve the plan. A looking tool set
  to Ask still asks; Never still refuses. The plan card now has one "Yes, approve the plan" button.
- Your written rules, the Permission rules page and the repository's .claude/settings.json still come first. The hard
  safety checks (protected files, risky deletes, the sandbox, secrets, writes outside the working folders) still ask as
  before. Helpers follow the same choices and the same Auto/Plan switch.
- Auto's AI checker is no longer used in chats (you OK'd that). "Turn off Auto mode" and "Auto mode rules" left Settings.
  Jobs started from GitHub (auto-fix, where no one can answer a card) keep working as before.
Screenshots: docs/screens/perm-1128-tools.jpg, docs/screens/perm-1128-switch.jpg. Tests: coder/test/permissions-1128.test.mjs.

## 2026-11-28: The Tools page now tells the truth

You saw Bash marked "(default) Ask", yet `pwd && ls` ran with no card. Every tool was checked in all four modes
(Manual, Accept edits, Plan, Auto) with each pick. Now:
- **Ask** shows a card before every use, in every mode. For Bash, PowerShell and Monitor that includes commands that only read.
- **Always allow** runs with no card. Before, Write, NotebookEdit, Workflow, Undo and the GitHub pull request tools still
  asked in Manual mode. Plan mode still asks before any change.
- **Never** refuses the tool (unchanged; it already worked).
- **(default)** now says what the default really does, in plain words: Bash "Reads run, others ask", Write/Edit
  "Ask in Manual, else allow", WebFetch "Ask for each new site", Workflow "Ask in Manual, else allow", Undo "Ask in
  Manual and Plan", Connector tools "Ask, except in Auto". CronCreate, ScheduleWakeup, RemoteTrigger and Artifact said
  "Ask" but never asked, so they now say "Always allow". ExitWorktree says "Allow; asks before losing work".
Screenshot: docs/screens/tools-page-1128.jpg. Tests: coder/test/tools-truth-1128.test.mjs.

## 2026-11-28: No more "still running" after a helper already finished

From the live test: a background Explore helper finished, but Coder still said "still running, I'll report when it
finishes" and then gave the answer on the next line. Grok had written that answer while the helper was finishing, so it
had not seen the result yet. Now, when a helper finished while Grok was writing, those out-of-date words are thrown away
and Grok answers again with the helper's result in hand, as Claude Code does. Words written while a helper really is
still working are kept as before. Tests added.


## 2026-11-28: "Always" on a helper's card now covers the next helper too

From the live retest on gofarther.dev (Manual mode):
- **"Always for reading /etc/" didn't reach the second helper.** The first helper's answer was kept by the chat, but
  the next helper started with only the chat's rules from the start of the message, and then reloaded the rules
  from the machine's copy, which didn't have the new one yet. Now each new helper starts with every lasting answer the
  chat has given so far, and keeps it. The main chat and your next message were already covered; tests check all three.
- **A background helper's output file asked for approval.** Coder's own folder for those files
  (/tmp/coder-agents) is now readable without asking, like Claude Code's task output files.
- **"A read failed" while loading a skill.** A saved skill has no folder on the machine, but its text began with
  "Base directory for this skill: (saved: no folder)", so a helper tried to read from that made-up folder. Now such
  a skill says it has no folder of its own.
- **Checked, not changed: the push.** When a message ends with changed files, Coder always commits and pushes the
  chat's branch, like Claude Code on the web. A "do not push" in your message doesn't stop that. The
  "GitHub · Push branch" step means Coder called its push tool itself, and in Manual mode that tool doesn't ask
  unless you have an ask or deny rule for `git push`.


## 2026-11-28: Helpers can find and use your connectors; better approval cards

Two problems from the live test on gofarther.dev:
- **Connectors in helpers**: a helper asked to use the mcpdemo connector couldn't. Your chat keeps connector tools
  behind tool search (they load when Coder searches for them), but a helper got no search. Now a helper works like
  Claude Code's: when your chat keeps them behind tool search, so does the helper, and it gets the same search to load
  and use them. A connector that is off or blocked for the chat stays out of helpers too. And when a connector tool
  needs your OK, a helper now asks on the chat's normal card and waits for your answer, instead of stopping.
- **"Don't ask again" on helpers' cards**: the cards for helpers' file searches outside the project (for example
  `find /tmp/data ...` or `cat /etc/hosts`) had only Allow, Switch to Auto and Deny. The chat's own card was the same
  for these commands. Now both offer "Yes, and don't ask again for reading /tmp/data/" (the folder), like Claude Code's
  "allow reading from this folder". Picked on a helper's card, it counts for the whole chat right away.
- Tests: `coder/test/subagent-toolsearch-1128.test.mjs`. Not yet tried live on gofarther.dev.


## 2026-11-28: Helper agents now match Claude Code exactly

- **Report frame**: a helper agent's report now reaches Coder under Claude Code's own "[Subagent hand-back] …" header,
  with every line of the report pushed in by two spaces, so a fake header inside a report can't pass for the real
  one. Same for background helpers' reports.
- **Local MCP servers**: a helper agent's file can now list a local (stdio) MCP server. Coder starts it inside the
  chat's own sandbox when the helper starts and stops it when the helper is done (only once you trust the repository).
- **Approval cards**: a helper's step that needs your OK already showed you a card; now "don't ask again" on that
  card counts for the whole chat right away, including other helpers still working. Helpers are told the truth about
  this (they used to be told the step would be refused).
- **Memory in plan mode**: a helper with memory gets read, write and edit in plan mode too, like Claude Code; plan
  mode's usual rules decide whether a write goes ahead.
- Not yet tried live on gofarther.dev.

## 2026-11-28: Skills and subagents tried live

I tried the skills and subagents changes on gofarther.dev with Grok (Low, 11 messages, 3 test chats, all deleted after):
- **Works**: `/greet Ana` filled in the name, the first argument and the skill's folder; a `` !`date +%Y` `` line
  ran and Grok said 2026; the / menu shows "/greet [name] · Greets someone by name"; a skill with a multi-line
  description loads; a `context: fork` skill with `agent: Explore` ran as a helper agent; a helper agent kept in a
  subfolder (`.claude/agents/sub/rev.md`) was found, had its preloaded skill, and wrote its memory file.
- **Not confirmed**: whether `allowed-tools: Bash(echo *)` skips the card (plain `echo` never asks, and an echo
  into /tmp still asked), and whether Explore really skips CLAUDE.md (it named the marker word, but the main agent
  may have told it).
- **To look at**: the helper agent set to `permissionMode: plan` still wrote its memory file (after asking you),
  and the / menu showed no skills in a brand-new chat until the first message was sent.
## 2026-11-28: Plugins work like Claude Code's

I read Claude Code's plugin docs in full (overview, manifest reference, components, loading, marketplaces, install, security,
and what cloud sessions load) and made Coder's plugins match them. Not tried live yet, and not deployed.
- **The whole plugin is kept**: the zip it came in is stored, and Coder's machine unpacks it into its own folder, so scripts,
  `bin/` and the files beside each skill are there. `${CLAUDE_PLUGIN_ROOT}` and `${CLAUDE_PLUGIN_DATA}` work in hooks,
  skills, agents and commands; a plugin's `bin/` is on the PATH of Coder's commands. Claude Code's download and zip limits stay.
- **MCP servers in a plugin** (`.mcp.json` or `mcpServers`): remote ones are added to your Connectors (sign in with Connect).
  Ones that run a local command are listed but can't run yet: Coder's connectors run on its server.
- **Update button** per plugin: the marketplace is read again and the version worked out as Claude Code does (the plugin's
  version, else the marketplace's, else the commit). Marketplaces have an Auto-update box (off by default, on for
  Anthropic's official names), checked at most once an hour when a chat starts a job.
- **On/off switch** per plugin (and `defaultEnabled`). Off: its skills, helpers, hooks and connectors stop.
- **A repository's `enabledPlugins`** in `.claude/settings.json` (and `.local.json`) turns your installed plugins on or off
  for that repository's chats, once you've ticked "Trust this repository's settings". `extraKnownMarketplaces` is not read:
  Claude Code's cloud sessions don't read it either.
- **Trust warning**: Claude Code's warning and the plugin's details show before every marketplace install. A marketplace
  using one of Anthropic's names from somewhere other than github.com/anthropics is refused.
- **Settings (userConfig)**: a form per plugin. Secret values are stored encrypted like your other secrets and never shown.
- **Removing a marketplace uninstalls its plugins.** Agents in subfolders, custom paths in plugin.json, inline commands and
  Claude Code's rule for plugins with the same name work too.
- **The page** (your call, same day): each plugin shows only its skills and connectors ("2 skills · 1 connector"); plugin
  helpers and hooks aren't listed anywhere on the page (they still work).
- Not done, as they only fit the terminal or a local machine: the /plugin screen, `claude plugin` commands, install scopes,
  company policy, npm/ssh/other-Git-host/local-folder sources, Windows, `validate`. Output styles: Coder has none.
- The spreadsheet's Plugins tab is updated. Tests: `coder/test/plugins-1128.test.mjs`.
## 2026-11-28: Coder's helpers (subagents) work more like Claude Code's

I fixed six gaps between Coder's helpers and Claude Code's, following its subagents and skills docs. I haven't tried them live yet.
- **Helpers can use your connectors now.** They get the chat's connector tools, as Claude Code's do. An agent file's `tools` list can narrow them (`mcp__github__*`) and `disallowedTools` can take them away (`mcp__github`, `mcp__*`).
- **An agent file's `mcpServers` works now.** A name means one of your connectors. A server written out in full (with a url) is connected when the helper starts and closed when it ends, but only once you trust the repository's settings. Servers that run as a local program (stdio) aren't run.
- **Helpers have the skill tool.** They can load the repository's skills, as Claude Code's can. `disallowedTools: Skill` takes it away.
- **A skill that runs in a helper (`context: fork`) is now named by the helper type**, such as "Explore: deep", not "Skill deep".
- **A helper in plan mode no longer writes its memory.** It can read its memory folder, but plan mode allows no writes, so it doesn't get the write and edit tools.
- **A new chat's / menu lists the repository's skills right away.** Coder reads them from GitHub when the chat is made. Before, they only showed up after the first message.
- **Found and fixed while testing:** the Explore and Plan helpers were still getting CLAUDE.md, because the chat's context had already been turned into text by the time it reached them. They now start without it, as Claude Code's do. I also checked that a skill's allowed-tools permission ends when you send your next message.

## 2026-11-28: Helper agents, the rest of Claude Code's rules

I went through the helper-agent rows still marked missing on the comparison sheet and built them Claude Code's
way (not tried live yet):
- **A helper's report is checked before Coder reads it.** Text that pretends to be Coder's own messages (tags like
  `<system-reminder>`, lines starting `Human:`) gets a backslash so it reads as plain text, and a warning line goes on
  top when it does that or talks about permission settings. The report also comes under a header saying it is the
  helper's words, not yours, so nothing in it counts as your approval.
- **Long helpers summarize themselves** when their own memory fills, the same way the chat does (your compact
  settings apply to them too), and the summary is logged in the helper's transcript. An agent file can set
  `autoCompactWindow: 150000` to make that helper summarize sooner.
- **A helper whose answer got cut off** at Grok's length limit is asked again for the whole answer, shorter.
- **Agent files in subfolders**: every `.claude/agents` from the folder Coder is in up to the repo's top is read,
  and the closest one wins when two have the same name.
- **A rule a helper's run added for the rest of the chat** now covers the chat too.
- **Helpers in their own worktree** now start from the main branch (not from whatever Coder had checked out), and
  any git command of theirs that reaches into your main checkout is refused, as are commands too tangled to check.
  If their worktree disappears, their commands fail instead of running in your checkout.
- Not done, and why: things Coder has no counterpart for (a per-helper Stop button, model settings downloaded
  from the maker, the web-fetch helper's terminal signs); marked "Doesn't apply" on the sheet.

## 2026-11-28: Skills and subagents work like Claude Code's

I read Claude Code's skills, subagents and memory docs in full and made Coder's match them (not tried live yet):
- **Skills' settings are all read now**, as proper YAML (lists and multi-line text work): when to use it, the hint
  shown in the / menu, named arguments, the tools it may use without asking, the tools it must not use, its model
  and effort, running it in a helper agent (`context: fork` with `agent:`), and which files turn it on (`paths`).
- **`allowed-tools` was backwards**: loading such a skill used to ask you. Now, like Claude Code, it lets those
  tools run without asking for that one message. `disallowed-tools` turns tools off for that message.
- **Arguments**: `$0`, `$1`, `$ARGUMENTS[1]`, named ones like `$issue`, quotes for two-word values, and `\$1` to
  write a dollar sign. `${CLAUDE_SKILL_DIR}`, `${CLAUDE_SESSION_ID}`, `${CLAUDE_EFFORT}` and `${CLAUDE_PROJECT_DIR}`
  are filled in.
- **Live context**: a skill line like `` !`git diff` `` runs before Grok sees the skill, checked against your rules
  first (a blocked command stops the skill). `"disableSkillShellExecution": true` in the repo's settings turns that off.
- **Skills in subfolders** (`apps/web/.claude/skills`) load the first time Coder works on a file there; one with the
  same name as a root skill becomes `/apps/web:deploy`. Command files in subfolders are `/frontend:component`.
- **Helper agents**: agent files are found in subfolders too; one named Explore replaces the built-in; they can
  preload skills (`skills:`), keep their own memory (`memory:`), skip CLAUDE.md (`omitClaudeMd`) and set a mode
  (`permissionMode`). `Agent(Explore)` in the deny rules turns one type off. Helpers can start helpers three levels
  deep (CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH changes it). Explore and Plan start without CLAUDE.md and the git status,
  and no helper gets the chat's memory, as in Claude Code.
- Not done, and why: agent-file MCP servers (Coder's helpers have no connector tools yet); `initialPrompt` (only for
  running a whole session as an agent, which Coder doesn't have); CLI-only things (`--agents`, the `/agents` wizard,
  managed settings, `~/.claude` sync, colours).
- The spreadsheet's skills tabs were rewritten: many rows still described Gloopy's helpers instead of Coder's own.
  Tests: coder/test/skills-agents-1128.test.mjs.

## 2026-11-28: The hook fixes tried live

On gofarther.dev (commit ddbf1d91), with Grok on Low (11 messages), in a new chat on the test repo:
- A hook that blocks `rm -rf` stopped the command, and Grok saw the reason word for word.
- A hook after Edit and Write got the file's full path and the old and new text, with no stray `path` field.
- A hook for GitHub tools fired for the push and for a draft pull request, named `github` as the server.
- A WorktreeCreate hook that prints a folder works: Coder's commands then ran inside that folder, and removing
  the worktree fired WorktreeRemove.
- Editing `.claude/settings.json` mid-job fired ConfigChange; `/add-dir` fired DirectoryAdded.
- A skill's own hook marked "once" fired once over two commands.
- Pressing Escape with nothing running no longer spoils the next message: it ran normally.
- Not tried: the permission-request hook for GitHub tools, because the push and pull request asked no question.
The test settings, skill, files, pull request and chat were cleaned up. The spreadsheet's hook tabs say what was tried.

## 2026-11-28: The new hooks tried live

On gofarther.dev (commit ac00a917), with Grok on Low (13 messages), I put one logging hook per new event in the test
repo's settings and checked what Coder sent them. Working: InstructionsLoaded (CLAUDE.md at the start), WorktreeCreate
(fires; a hook that prints a folder replaces git), DirectoryAdded (after adding a working folder), UserPromptExpansion
(/review), PreToolUse inside a subagent (agent_id and agent_type), SubagentStop (its transcript file is real, plus
background_tasks and session_crons). Problems found: after a hook-made worktree, Coder's commands stay in the project
folder and ExitWorktree says there is no worktree, so WorktreeRemove never runs; ConfigChange did not fire when Coder
edited the settings mid-job; pressing Stop during a running command fired no PostToolUseFailure, so is_interrupt true
was never seen. The model-switch hooks can't be tried: the chat offers only Grok 4.7. Results are in the "Tried live"
column of the Hooks tabs in docs/claude-code-vs-coder.xlsx. The test hooks, files, working folder and chats were removed.

## 2026-11-28: A plan for Coder in the terminal

I wrote docs/terminal-coder-plan.md: how a `coder` command on your own computer (Mac first, then Linux and Windows) would
work like Claude Code in the terminal, reusing Coder's agent loop and safety checks, with Grok called only through
gofarther.dev after an emailed-code sign-in. It covers the screen, sign-in, the server doors needed, where chats are saved,
safety on a personal computer, phases (about 6-8 weeks), tests and risks. Nothing is built yet, and no paid call was made.
## 2026-11-27: Hooks finished the Claude Code way, and Escape no longer stops the next job

- **Escape bug fixed:** pressing Escape after a settings or environment window had closed could leave a stop behind, and the
  next message ended at once with "Stopped." Now Escape stops a job only if one is running at that moment. With nothing
  running it does nothing, it never saves a stop for later, and it does nothing while a window, menu or card is open.
- **Hooks in skills:** a skill's file can now have hooks, like Claude Code. They start when the skill is used, stay for the
  rest of the chat, and /clear removes them. "once" removes one after it first works.
- **Hooks in agent files:** an agent's hooks run only while that agent runs, and its Stop hook runs when it finishes. For a
  repository's agent they run only after you turn on "Trust this repository's settings".
- **SessionStart** hooks can now give the chat's first message (initialUserMessage) and ask Coder to read the skills again
  (reloadSkills).
- **New notifications for hooks:** idle (a minute after Coder finishes with no new message), connector sign-in finished or
  not saved, and a connector's form or link still waiting after about 6 seconds.
- **Approval cards:** Coder now works out where an asking hook came from ([settings], [plugin:name] or [skill]) and sends it
  with the card, but the page doesn't show it (you asked for no hooks UI on the page). A PermissionRequest hook's
  permission_suggestions now include the mode options the card shows.
- **Fixed from the live test:** a worktree made by a WorktreeCreate hook now really becomes the chat's folder (and
  exit_worktree finds it); ConfigChange now fires when Coder edits .claude/settings.json during a job; /add-dir is a command
  now (it adds a working folder; DirectoryAdded hooks run with your next message). Pressing Stop while a command runs still
  fires no PostToolUseFailure: Claude Code's docs say cancelling a running tool doesn't fire it.
- **GitHub tools in hooks** are now named mcp__github__push_branch and so on, as Claude Code names connector tools. The push
  card's hooks see the GitHub tool, not Bash. A checker refusal of a push now runs PermissionDenied hooks. A step that
  crashes now runs PostToolUseFailure hooks. Edit's hook input uses old_string and new_string and no extra path field.
- Still not done: a Bash step's stderr is still mixed into stdout for hooks.
- The spreadsheet's Hook details and Hook input fields tabs are updated. Rows that can't fit a cloud chat (debug log, -p,
  defer, managed settings, Windows, tmux, quota waits, terminal Esc, Cowork, Code Mode, plugin folder variables) are now
  "Doesn't apply". Tests: coder/test/hooks-cc-1127b.test.mjs. Not tried live in the browser yet.

## 2026-11-27: More rows of the tools comparison tried live

On gofarther.dev (commit 3ade89aa), with Grok on Low, I tried the remaining rows that could be done and updated
docs/claude-code-vs-coder-tools.xlsx. Now working: WebSocket monitors (they reach echo.websocket.org and show the subprotocol
on the card), a Bash deny rule hiding the Monitor tool, Projects results, question auto-continue, a skill asking before it
loads, the credential form's "username and password" default, PowerShell not loading profiles, a flooding monitor being
stopped, artifact force, background Agent results, MCP resources from mcpdemo, and a full auto-fix of a review comment on a
draft PR. Still partly: Grep's -l/-c/-r (Grok won't send them), several searches in one WebSearch call, and seeing reads run
side by side. Can't test: WebSocket binary, close and over-1 MiB messages (no allowed site sends them), and fetching an
artifact's public link (gofarther.dev isn't on the test account's allowed sites). Test chats, the draft PR, the test project
and the PowerShell setting were removed afterwards.

## 2026-11-27: WebSocket monitors now reach allowed sites

A Monitor watching a WebSocket (for example wss://echo.websocket.org) said "could not resolve" even though the site was on the
environment's allowed list, and setting CODER_PROXY_RESOLVES_HOSTS=1 did not help. The cause: Coder tried to look the site's
address up itself before asking the network gate, and inside the machine that lookup can fail. Now the WebSocket monitor goes
through the gate the same way web_fetch does (the gate looks the site up and decides), so an allowed site just works and no
variable is needed. The CODER_PROXY_RESOLVES_HOSTS variable no longer does anything and can be deleted from the test account.
It still asks you first, and local and private addresses are still refused. Tests: coder/test/ws-monitor-1127.test.mjs.
## 2026-11-27: Coder's hooks now match Claude Code's hooks

Coder's hooks were checked against Claude Code's full hooks reference, and the missing pieces were added the Claude Code way:

- **New hook events:** WorktreeCreate and WorktreeRemove (a hook can make the worktree itself and give its path, for
  enter_worktree and for an agent's own worktree; a remove hook cleans it up), PreModelSwitch and PostModelSwitch (around
  /model and the model picker, checked when your next message starts; a hook can refuse the switch), InstructionsLoaded
  (when CLAUDE.md, CODER.md or rules files load), ConfigChange (when the repository's settings change while Coder works, or
  your Settings changed since the last message), DirectoryAdded (a working folder you add) and UserPromptExpansion (/init,
  /review, /security-review, /team-onboarding and your /skill-name).
- **Hooks inside an agent** now say which agent they ran in (agent_id and agent_type).
- **SubagentStop** now gets the agent's own transcript, the chat's running background work and its scheduled prompts. Stop
  hooks get the same fuller lists. A bug was fixed on the way: an agent's hooks used to overwrite the chat's transcript file.
- **PostToolUseFailure** says is_interrupt true when you pressed Stop.
- **MCP tool hooks** take onFailure "block".
- The 12-at-once limit for prompt and agent hooks was already there.

Left out on purpose, as they don't fit a cloud chat: MessageDisplay (terminal display), Setup (CLI flags), TeammateIdle (no
agent teams), PreSkillShellCommand (Coder's skills don't run shell commands), and the model-switch cost fields (they price
Claude's cache, not Grok's). A Settings change's ConfigChange block can't undo the change, since Settings already saved it.

The spreadsheet's Hooks, Hook details and Hook input fields tabs are updated. Not tried live in the browser yet.

## 2026-11-27: A test connector and test websites for the "can't test" rows

So more rows could be tried live, two things were set up on the test account (aniascristian) only, through the gofarther.dev page:

- **A connector "mcpdemo"**: the free demo MCP server at https://example-server.modelcontextprotocol.io/mcp (no sign-up, no
  payment; its sign-in is a click-through test page). It has 9 tools, 3 prompts and 100 resources (test://static/resource/1..100,
  even ones binary). Connectors page, Yours.
- **The test account's Default environment**: network access now allows example.com, postman-echo.com, echo.websocket.org and
  ws.postman-echo.com, and three variables: CODER_ENABLE_REFRESH_MCP_TOOLS=1, CODER_MCP_HEADERS_HELPER (prints a harmless
  X-S01-Test header) and CODER_PROXY_RESOLVES_HOSTS=1.

How to remove them: Connectors, mcpdemo, Disconnect; Environment, Network access, remove the four sites; Environment variables,
delete the three lines. They are left in place for future tests.

Tried live with Grok on Low (13 messages, two new chats, both deleted afterwards). 21 rows moved off "can't test": all the
connector resource rows (list, read, binary saved to a file, folder listing), refresh_mcp_tools, a connector tool's input and
result in the hook, the headers helper (its 500-character limit and 10-second limit both stop the call), and web_fetch's
offset, request headers and style/script removal. Partly: the 15-minute cache and http-to-https (they work, but nothing in the
result shows them), "fetch again for what was missed", and an unknown resource folder (empty list, no error).

Still can't test: the WebSocket rows. echo.websocket.org is allowed, but Monitor says "could not resolve echo.websocket.org"
and tells you to set CODER_PROXY_RESOLVES_HOSTS=1, which was set and changed nothing. That looks like a bug worth a fix.

New counts for the round: 115 ✓, 27 partly, 0 ✗, 52 can't test.

## 2026-11-27: Spreadsheet: every row from this round's live test filled in

The 98 rows from this round that were left blank are now filled in the "Tried live (2026-11-27)" column, from the five test reports. The round's rows now stand at 98 ✓, 23 partly, 0 ✗ and 73 can't test, each with its reason (mostly: no connector with resources, test web pages blocked by Coder's network gate, long waits or caps, or Gloopy-only browser tools). Rows with no entry in that column were already tried live earlier.

## 2026-11-27: Retest on gofarther.dev after the fixes (commit 6607680a)

Tried live with Grok on Low, in a new chat on canias7/testingforclaude. All seven fixed places now work: task ids "#1"
and " 1 ", removing a worktree that a background command is still using (refused), stopping a command that ignores the
stop signal (gone after 3 s), the connector card for "Linear issues" (offers Linear), an alias in ~/.zshrc (works on the
next message), the null-byte message for Read, and an edited plan (the result says planWasEdited true).

Spreadsheet: new column "Tried live (2026-11-27)" on "Tool parameters & limits", 92 rows filled from this retest and
this round's earlier slices: 75 ✓, 10 ~, 0 ✗, 7 can't test. On "Tools", pull_request and auto_fix are now ✓.
The test chat was deleted.

## 2026-11-27: Five more places Coder now does what Claude Code does

**A file changed since it was read.** This already worked like Claude Code: once Coder's note has shown the change, edit
and write may go through, as Claude Code's do (that is what the live "file state is current" was). Only the wording
changed: when Coder still refuses, it now says exactly Claude Code's words, "File has been modified since read, either by
the user or by a linter. Read it again before attempting to write it.", with no file name in front.

**Zip limits.** Claude Code's Read doesn't open zips either, so "This tool cannot read binary files" was right. The limits
row (100,000 entries, 512 MiB a file, 1 GiB in all, 50x) is about installing a plugin from a zip, and Coder checks it there.
One gap: a zip of more than 65,535 entries keeps its real count in a "Zip64" record Coder never read, so the 100,000 limit
could never fire. Now it reads it.

**A null byte in a path.** Read, Write and Edit now say "Read file_path cannot contain null bytes (\0). Remove the null byte
and try again." (and Write…, Edit…), like Claude Code; Grep and Glob already did. The text `\u0000` counts as a null byte
too, except inside a Grep pattern, where it is a normal regex escape.

**What hooks get from a picture or PDF read.** This was already what Claude Code sends (the picture as `type: 'image'`
with its base64, and the "parts" form for PDF pages, without the page pictures). Only the spreadsheet said otherwise; it is
corrected.

**Approving a plan.** When you edit the plan on the card, the result now says `planWasEdited: true` even when the chat has
no plan file. Before, it was only there with a plan file.

Tests: coder/test/cc-diffs-a.test.mjs. Not yet tried live on gofarther.dev.
## 2026-11-27: Six more places Coder now works like Claude Code

- **Shell startup file.** Coder's commands read the startup file of the shell they run in (~/.zshrc for zsh, ~/.bashrc for bash). When that file changes, Coder takes it again at the start of the next message, so an alias added in one message works in the next.
- **Leaving a worktree with something still running in it.** Removing a worktree is now refused while any process is still running inside it, even one started with a `cd` into it from elsewhere (a background `sleep 300` was removed before).
- **Task ids.** "#1" and " 1 " now mean task 1 in the task tools, as in Claude Code.
- **Full disk.** The "command was not started" message now uses Claude Code's exact words. A write to /dev/full still gets no "Disk full:" line, which matches Claude Code: it adds that line only when the disk holding command output is really full.
- **Stopping a job.** Stop sends SIGTERM, then SIGKILL 1.5 seconds later, to the job's whole process tree, including anything that moved into a process group of its own. It says "stopped" only when nothing is left running.
- **Suggested connectors.** The card now shows only the connectors that match what was asked for, taken from the full list. Asking for "Linear issues" now offers Linear, not Neon and Railway.

Tests: coder/test/cc-diffs-b.test.mjs. Not tried live yet.


## 2026-11-26: The card really names the pushed branch now, and read-only gh doesn't ask

Found in the live test of e8a426ac on gofarther.dev.

**The card still said the chat's branch.** The pull request tool opened #45 from live-1126-y, but the card said "Pushed to
the branch coder/testingforclaude-…" and the step said "git push (the chat's branch)". Yesterday's fix was right but never
got its information: when Coder's machine asked the server to open the pull request, it kept only the number and link from
the answer and threw away which branch it was opened from. Now that is kept, so the card and the step both say live-1126-y.
The step says the named branch from the start too. The new test goes through that same call, as the live run did.

**Read-only gh asked every time.** Like Claude Code, commands that only read now run without a card in Ask and Accept-edits
modes: gh api GET calls (with -X GET, --jq and so on), gh pr view/list/diff/checks/status, gh issue view/list, gh run
view/list, gh repo view and gh search. Anything that changes GitHub still asks (and is still sent to Coder's GitHub tools).

**gh pr view fails because GitHub's GraphQL is blocked.** It stays blocked: unlike the normal API, a GraphQL query isn't
tied to one repository, so it couldn't be kept to the chat's own repositories safely. Instead, the refusal and Coder's
instructions now name the plain API read for each one (gh pr view N becomes gh api repos/OWNER/REPO/pulls/N, and so on).

Tests: `coder/test/gh-read-1126.test.mjs`.

## 2026-11-26: GitHub work goes through Coder's GitHub tools, and the card names the real branch

Found in the live test of 39d77a37 on gofarther.dev.

**Grok changed a pull request with a command.** Asked to change PR #44's title and description, it ran
`gh api -X PATCH …/pulls/44`, and earlier made a branch with gh, so the chat showed "Ran a command" instead of the GitHub
step. Now, like Claude Code's cloud session, Coder's instructions say to use its GitHub tools (pull_request, pr_read,
pr_update, pr_comments, reply_review, auto_fix, review, push_branch) for all GitHub work, and never gh or curl to change
GitHub. gh stays for reading (gh api GET calls and searches). A gh command that would change GitHub (gh pr
create/edit/merge/comment/close, gh api with -X or --method POST/PATCH/PUT/DELETE, or with fields) is not run: Grok is told
which GitHub tool to use instead.

**The card named the wrong branch.** It said "Pushed to the branch coder/…" when the pull request tool had pushed to the
branch the owner named (live-1126-x). The card now names the branch really pushed, and each one when there were several.

Tests: `coder/test/gh-tools-1126.test.mjs`.

## 2026-11-25: Auto-fix step and answer, pull request branch and base, honest update line

Found in the live test of fa82c2d7 on gofarther.dev.

**Auto-fix showed no step, and Deny ended the chat.** The "GitHub · Auto-fix" step was only drawn after a Yes, so with
Deny there was a card and nothing else, and Deny stopped the whole turn without a word from Coder. Now the step is drawn
before the card whatever you answer, and after Deny it says "Denied: auto-fix stays off", the turn goes on, and Coder
tells you in words that auto-fix is still off.

**Pull request went to the wrong branch.** Asked for "a new branch and a pull request into main", Coder used the chat's
branch and opened the pull request into the branch the chat had started from (another coder/* branch). Now the pull
request goes into the repository's default branch (usually main) unless you or Coder name another base, and the
pull_request tool takes a `base` and a `branch`: a named branch is made on GitHub at the chat's latest commit and the pull
request is opened from it. The same applies when the pull request is opened at the end of a turn.

**"Update pull request" said git push when nothing was pushed.** The step's line now reads "pull request #N ·
title/description updated", and names the push only when one actually happened.

Tests: `coder/test/autofix-pr-1125b.test.mjs`. Not deployed yet.

## 2026-11-25: Fixed the three pull request problems found in the live test

**Wrong step name.** Opening a pull request showed "GitHub · Push branch", because the push Coder makes first drew its own
step. Now the step is "GitHub · Create pull request" (or "GitHub · Update pull request" when one was already open), with
the push as the line under it.

**Update that didn't happen.** When a pull request was already open, Coder's server only said "updated" and never asked
GitHub to change anything, so the title and description stayed the old ones. Now it really changes them on GitHub, checks
GitHub's answer (the title must come back as the one sent), and if GitHub refuses, Coder is told the real reason and says
so, instead of a false "done". The same fix is in the path that opens the pull request at the end of a turn.

**Auto-fix with no card.** Its "Ask" default on the Connectors page was never applied: defaults only counted once you had
changed a choice. Now turning auto-fix on shows the one-line card with the GitHub mark first (Always allow on its row, or an
allow rule, skips it), like Claude Code's PR watch, which asks like any connector tool. Turning it off doesn't ask. Its
step "GitHub · Auto-fix" now shows too.

Not changed, as asked: a review comment Coder posted itself doesn't start an auto-fix, because Coder marks its own comments.

Tests: new `coder/test/pr-fixes-1125.test.mjs` (with a stand-in GitHub that records the PATCH); two older tests updated (autofix, push-now)
for the new behaviour; full `npm test`: 1952 passed, 0 failed. Not yet tried live in the browser.

## 2026-11-25: Live test of the GitHub connector's tools, and the sheet updated

Tried live on gofarther.dev with Grok on Low, in two test chats on canias7/testingforclaude, 9 Grok messages, screenshots only.

**GitHub connector:** push_branch, pr_read, pr_update (reply), pr_comments and review worked, each with a "GitHub · …" step. reply_review refused outside an auto-fix job, as designed. On Never, push_branch and pr_comments were refused; on Ask, pr_read showed the one-line card with the GitHub mark. All 7 choices are back to default.

**Found (not fixed, for later):**
- pull_request opened draft PR #42, but its step said "GitHub · Push branch", not "Create pull request". Asked to update the title and body, Coder said it did, but GitHub kept the old ones.
- auto_fix turned on and off, but showed no step and no card, although its default is Ask. A review comment Coder posted itself started no fix job.

**Sheet** ([`docs/claude-code-vs-coder-tools.xlsx`](claude-code-vs-coder-tools.xlsx)): the Tools tab has a new column H "Tried live (2026-11-25)" and new rows for pr_comments, review, auto_fix and the connector's choices. It now has 79 worked, 4 partly, 1 broke, 1 not tested and 18 n/a. The two "partly" rows (reads side by side, read_mcp_resource) and WebSearch retries are unchanged. On the parameters tab, rows 8, 24 and 376 are now ✓, so it has 361 working, 24 partly, 0 differ, 103 not tested and 26 n/a.

**Cleaned up:** PR #42 closed, both test chats deleted, settings back to default.

## 2026-11-25: A "Context window" card in Coder's chat (design 3)

At the end of the row under the message box there is now a small chip showing how much of Grok 4.7's 500k-token window
the chat uses (it turns amber at 80%). Click it and a card opens above it: a grey bar split by part (system prompt,
built-in tools, connector tools, skills, memory/CLAUDE.md, messages, files read and tool results) with the autocompact
buffer hatched at the end, "X of Y tokens", one row per part with its tokens and share, and a note that Coder summarises
the chat at 92%, with a "Compact now" button (the same as typing /compact). The chevron folds it to just the bar; Esc or a
click outside closes it. A new chat says "No messages yet". The numbers are the ones /context already used, made on
Coder's machine after each answer, with Grok's real token count for the total; "files read and tool results" is new,
split out of "messages". Gloopy is unchanged. Tested in a browser on Claude's side; not deployed yet.

## 2026-11-25 — For later: three things from the approval-card test

Found live on gofarther.dev; the owner said "note it" (not fixing yet):
1. After you deny a card, the next message sometimes gets lost or ends at once with "Stopped". It worked on the third try.
2. After a deny, Coder stops without saying anything.
3. The card for commands is 3 to 4 lines tall: its grey line spells out the whole reason it asks, instead of one short line.

Also still waiting: the test branches in canias7/testingforclaude (coder/testingforclaude-*, audit-p3a/b/c) need deleting by the owner.

## 2026-11-25: Each message shows once, and Esc denies the waiting card from the box

Not deployed yet: it's on the work-dupesc branch. Tried in a test browser with real keys, not yet live on gofarther.dev.

- **Messages and replies shown twice:** found the cause. While your first message was still starting (a new machine takes
  20 seconds or more), the page's every-20-seconds look at the open chat saw the new job, loaded the chat and started
  following it. When your message's own answer came back, the page followed the job again from its first step and added
  every step a second time, your message too. Nothing was saved twice on the server (a test with Coder's real machine and a
  card allowed, then denied, shows each step saved once). Now that look waits while a message is on its way, and the page
  never adds a step it already has. As a safety net, the server also skips a step the chat already holds when it saves a job,
  and a chat that already has a step twice shows it once.
- **Esc on the approval card:** with a card waiting, Esc now denies it from anywhere on the page, the message box too,
  without clicking the card first. Enter allows it and Cmd/Ctrl+Enter always allows it, but only while the box is empty, like
  Claude Code's terminal. With text in the box, Esc and Enter do what they always did (Enter sends your reply, which denies
  and tells Coder what to do instead). Several cards: the newest one is answered.
- Tests: `coder/test/dupesc-1125.test.mjs`.

## 2026-11-24: Coder's approval card is now design 16

The card shown when a tool is set to Ask is now one quiet indented line in the chat, in black and white: the tool's icon
(GitHub's own mark for GitHub tools), a short label such as "Create pull request Fix login redirect loop" with a small grey
line under it, and small pills: a black "Allow ↵", a grey "Always for <the exact rule>" and a plain "Deny esc". Enter allows,
Cmd/Ctrl+Enter always allows, Esc denies. A file edit has a small "Show changes" link that opens the diff under the line.
Typing a reply in the box while it waits denies it and tells Coder what to do instead (the line under the box says so).
Once answered it becomes one quiet line: "Allowed once", "Always allowed for …", "Denied: <your reply>". Hooks, the
waiting state, several cards at once and the sidebar dot work as before. The plan card, the question card and Gloopy are
unchanged. Tests: `coder/test/askcard.test.mjs` (real clicks and keys).

## 2026-11-24: GitHub is now a built-in connector

Not deployed yet: it's on the work-ghconn branch. Not tried live on gofarther.dev yet: tried in a test browser with real clicks. Screenshots are in the session's ghconn-shots folder.

- **Connectors page:** once you've signed in with GitHub, a GitHub row is there with the GitHub logo, Type "Built in" and Status "Connected as <your login>". It can't be removed. Its Disconnect button is the same GitHub sign-out as before, and it asks first.
- **Its panel:** clicking the row lists its 7 tools: Push branch, Create or update pull request, Read pull request, Post review comments, Reply to a review comment, Auto-fix a pull request and Review a pull request. Each one has a "github · <tool>" line, a "!" that explains it, and Ask / Always allow / Never, with "(default)" until you change it. The defaults are what Coder did before: Auto-fix is Ask and the rest are Always allow. Auto-fix's and review's own confirmations didn't change.
- **Tools page:** the GitHub group is gone. Anything you chose there moved to the GitHub panel and still works. Your choices are saved in the same place and applied by the same code.
- **Rules:** a permission rule can name these tools the way Claude Code names its GitHub connector: `mcp__github__push_branch` for one, or `mcp__github` or `mcp__github__*` for all of them. The old names (push_branch, pull_request ...) still work.
- **In the chat:** their steps and cards say "GitHub · Create pull request", "GitHub · Read pull request" and so on.
- **Kept the same on purpose:** Grok still gets the tools under their old names. Renaming them would break the saved-prompt cache, the hooks, the list of tools a job from GitHub can't use, Claude Code's name map and many tests. Grok is told they make up its GitHub connector. Gloopy hasn't changed.

## 2026-11-24 — Idea for later: GitHub tools in their own group

The owner wants Coder's GitHub tools (push the branch, open a pull request, read pull-request comments, auto-fix, review, the gh command) shown apart from Coder's other tools, in their own section. Not started; to plan with the owner first.
## 2026-11-24: web_fetch of GitHub's /raw/ links: "Too many redirects", the real cause fixed

Not deployed yet: it's on the work-redirect branch.

- **What happened:** fetching https://github.com/octocat/Hello-World/raw/master/README said "Too many redirects (exceeded 10)". Claude Code says "REDIRECT DETECTED" instead, because GitHub sends one 302 to raw.githubusercontent.com.
- **What we saw live** (in a test chat on gofarther.dev, Grok on Low, deleted afterwards): curl from Coder's machine got github.com → 302 → raw.githubusercontent.com → 200. Coder's own web_fetch got github.com → 301 → the very same address, eleven times.
- **The cause:** when Coder's network list is on, web_fetch goes through Coder's network gate, and there Node sent the wrong Host header ("github.com:80" on an https request). GitHub answered with a redirect to its own address, round and round. The earlier cookie fix wasn't the cause.
- **The fix:** web_fetch now sends the right Host header through the gate. GitHub's redirect to another host comes back on the first hop as "REDIRECT DETECTED", as in Claude Code. A new test plays the exact chain through a stand-in gate and GitHub.

## 2026-11-24: The desktop page's "just wrong" moments, fixed

Not deployed yet: it's on the work-frontend branch. Not tried live on gofarther.dev yet: tried in a test browser with clicks and keys. Before and after screenshots are in the session's frontend-fix-shots folder.

- **Opening Coder looked like it started a chat:** while your last chat loaded, the page showed an empty "What should we work on?" and the sidebar said "Connect GitHub to start." Now it says "Loading chat…" and "Loading…" until it knows.
- **Two chats from one pick:** picking a repository now shows "Opening…" on that row at once and the other rows wait. The server also makes only one chat even if the same pick arrives twice.
- **Reload while Coder works:** your message stays on screen, the timer keeps counting from when you sent it, and the branch and environment stay shown under the box.
- **No Stop for the first seconds:** Stop shows as soon as you send, and Enter puts another message in line, as in Claude Code.
- **Sidebar stuck:** a new chat title and the end of a job now show in the sidebar without a reload. Chats working in the background are checked every 20 seconds.
- **More > Tools needed a precise click:** the "!" is now at the right edge, so clicking the name opens the item. Plugins > Hooks now opens a list of your hooks, with an Edit hooks button.
- **Esc and clicking outside** now close the title menu, the chat's ⋯ menu, the Environment window and Gloopy's Browser panel.
- **Dark mode:** the whole page is now dark when your computer is in dark mode. It's made from the light colours by a small script, so it stays complete. The pale tooltip on a light page is gone.
- **Smaller ones:** a question card no longer shows the working dots and Stop. A chat being removed is greyed out with "Removing…". See changes says "Loading changes…". A step that wasn't run says why.
- **Found while looking:** switching chats quickly could show the chat you clicked first. Changing the model dropped the mode new chats start in. Your settings loading late could put back an older model or effort. The mode menu could jump back while saving. All fixed.
- **Waiting messages:** when messages that waited in line go out, they now carry their own id, so a retry can't run one twice.

## 2026-11-24: Fixes for the last three "differs" and the lost follow-up message

Not deployed yet: it's on the work-last3 branch.

- **Helper with isolation "worktree":** it now really works in its own worktree. Its file tools and commands run there, and a full path into the chat's folder (like /data/work/<chat>/iso.txt) is taken as the same file in the worktree. It is also told it's in a worktree, as Claude Code tells its helpers. If it changed something, the result gives the worktree's path and branch; if not, the worktree is removed.
- **Web fetch and GitHub redirects:** a fetch now keeps cookies a site sets while it follows that site's own redirects, the way a browser does. A redirect to another host still comes back as the "REDIRECT DETECTED" note. I couldn't reach GitHub from here to see the exact loop, so this needs a live check: github.com/octocat/Hello-World/raw/master/README should give the note pointing at raw.githubusercontent.com.
- **Artifact from a file outside the project (like /tmp/p4.html):** you now get a card first. Yes publishes it and No publishes nothing, the same as read and write outside the project.
- **The follow-up message that got no reply:** if the chat still looked busy but Coder's job had already ended, your message was quietly put in line and never went out. Now the ended job is saved straight away and your message goes out. If it can't go out, a line under the message box says so.
- **"Not sent to GitHub: the push failed":** this had no reason because Coder's machine was still busy with a job. The note now says that. Also, if a commit has a file over GitHub's 100 MB limit, the push isn't tried and the note names the file, its size and the commit, and says to remove it or use Git LFS. GitHub refuses files that big, so the hook's big test files would have blocked every later push.


## 2026-11-24: Live retest of the "differs" and "partly" fixes

Tried live on gofarther.dev after the deploy of the fixes (deploy run 45456366334, main @ df67cb33), with Grok on Low, in three test chats on canias7/testingforclaude, using the test branch audit-p3a (its hook writes every tool result to a file Coder pushes). Screenshots only. About 10 Grok messages.

**Now working:** a hook gets helper-agent results as objects (finished ones with toolStats, usage, model and counts; background ones as "async_launched"), and Projects and Artifact results as objects too. exit_worktree refuses to remove a worktree with an unsaved file. `sleep 20` is refused. A saved skill with allowed-tools asks on a card in Manual mode. Reading /etc/hostname and writing /tmp/p4w.txt ask on a card and then work. With question auto-continue at 60 seconds, the card went on by itself after a minute and Coder was told you may be away.

**Still different (3):**
- A helper with isolation "worktree" worked in the chat's own folder, so its result had no worktree branch.
- Web fetch of https://github.com/octocat/Hello-World/raw/master/README still says "Too many redirects (exceeded 10)".
- Publishing an artifact from a file in /tmp is still refused as outside the project, with no card.

**Spreadsheet:** column G of the tool parameters tab now has 358 working, 24 partly, 3 differ, 103 not tested, 26 don't apply.

**Put back:** question auto-continue is back to Never. The test chats, the test artifact, the test Project and the saved test skill were deleted. Nothing was scheduled. The three chats' coder/ branches are still on canias7/testingforclaude (this session can't delete branches there).

## 2026-11-24: Fixes for the tool parameters tab's "differs" and "partly" rows

Made the rows that differed from Claude Code (and the "partly" ones that were Coder's fault) work the way Claude Code does. Not deployed yet: it's on the work-diffpartly branch.

- **Helper results for hooks:** a hook now gets a helper agent's full result (its answer, model, tool counts, usage, time, worktree branch and so on) as an object, not a block of text. Same for Projects and Artifact results.
- **Leaving a worktree:** removing one with unsaved files is refused unless Coder says to throw them away, in Claude Code's words. If git can't say whether there are unsaved files, that counts as unsaved too (this is what went wrong in the live test).
- **`sleep`:** a command that is only `sleep 2` or longer is refused, telling Coder to run it in the background or use a monitor.
- **Skills:** a saved or plugin skill that sets allowed-tools (or disallowed-tools or hooks) now asks on a card before it loads, like a repository skill already did.
- **Question auto-continue:** the countdown now also runs on a question card whose job paused to wait for you, and "you may be away" reaches Coder when the card closes by itself.
- **Files outside the project:** read, grep, glob, write and edit on a path outside the working folders now ask on a card (Bypass doesn't ask) and then do it, instead of refusing outright.
- **Web fetch redirects:** the code already returns a redirect to another site with its address instead of following it; a test now proves it. The live "too many redirects" on github.com looks like GitHub sending the test machine round in a loop on its own site, so it needs another look in the browser.

Left alone (Grok's choice or not testable): Grok not sending extra keys to exit_plan_mode, grep's -l/-c/-r (Claude Code's own Grep doesn't list them either; Coder already accepts them), task id "#1", the 1-character search, and the rows that were simply not tried.

## 2026-11-24: Third live pass on the tool parameters tab

Tried live on gofarther.dev with Grok on Low, in three test chats on canias7/testingforclaude, each started from a test branch with its own `.claude/settings.json`. Screenshots only. About 20 Grok messages and 2 helpers were used.

**How the hard rows were reached:** a hook in the test branch wrote every tool result to a file that Coder pushed, so the "result object" rows could be read. The branch settings also turned on PowerShell, the old todo list, longer command timeouts, a smaller output limit, and a rule denying Bash (which brings grep and glob back, as in Claude Code). A Project was made and used in chats, the "Show files commands change" switch was turned on for a while, big files were made to hit the size limits, and /compact was used.

**Results:** 341 rows now work, 32 work partly, 12 differ, 103 are still not tested (each says why), 26 don't apply. The new rows that differ are all about one thing: a hook gets a helper's result as plain text, not Claude Code's result object (no model, tool counts, usage or worktree branch fields).

**Still can't be tested from a chat:** WebSocket watches (local addresses are refused and public echo servers are blocked), pages behind the network list, ending a conversation (needs abusive messages), connectors with resources, long waits and caps, and 95,000/100,000-character single calls (xAI failed while writing them).

**Put back:** the "Show files commands change" switch is off again and question auto-continue is back to Never. The test chats, the test Project and the test page were deleted. Nothing was scheduled. The test branches (audit-p3a, audit-p3b, audit-p3c and the three chats' coder/ branches) are still on canias7/testingforclaude: this session isn't allowed to delete branches there.

## 2026-11-24 — For later (owner: "note it for later")

From the parameters live test, waiting for the owner's go:
1. Tools page: Write set to Never still lets Coder make a file with Edit. Fix started, paused (owner: tools-page work can wait).
2. Leaving a worktree deletes it even with unsaved changes; Claude Code refuses unless told to throw them away.
3. A foreground `sleep 20` runs; Claude Code blocks it and points to background or a monitor.
4. A web fetch that redirects to another site loops into "too many redirects"; Claude Code reports the new address instead.
5. A skill's command ran with no card, but the chat was in Auto; recheck in Ask mode.

## 2026-11-24: Live retest after deploy, and the rest of the tool parameters tab

Tried live on gofarther.dev with Grok on Low, after the deploy of cec9fd91, in six test chats on canias7/testingforclaude. No videos (your 2026-11-12 rule); screenshots only.

**The fixes work live:** `pkill -f coder` is refused; an edit of a file not read in the chat is refused ("File has not been read yet..."); web search shows real page titles; a monitor with no output says "ended at once ... exit 0 ... It printed nothing"; a WebSocket watch on ws://127.0.0.1 is refused as a private address; a notebook read shows its cell output; an artifact list has a "truncated" field; a bash timeout of 900000 gets the "cut to 600000" note.

**The Tools page:** with Write on Never and Bash on Always allow, a new chat ran `touch` with no card. Write was not used, but Coder made the file with Edit instead. Both were set back to default.

**The 161 rows marked "not tested live (budget)"** in the spreadsheet: 89 work, 23 partly, 4 differ, 45 can't be forced from a chat (each says why). The 4 that differ:
- exit_worktree removed a worktree with an unsaved file without discard_changes.
- A skill with allowed-tools ran without a card (Auto mode).
- A foreground `sleep 20` was not refused.
- web_fetch of a github.com page said "Too many redirects (exceeded 10)".

Cleaned up: the test chats, crons, wake-ups, cloud scheduled tasks and the artifact were deleted, and test pull request #41 is closed.

## 2026-11-24: Fixes from the tool parameters live test

The differences the live test of the "Tool parameters & limits" tab found, fixed to work like Claude Code (on branch work-paramfix, not deployed yet):
- **`pkill -f coder`** (and `pkill node`, `pkill -f server.mjs`, `pkill -f gofarther-coder`) is now refused with Claude Code's own words. Coder checks the pattern itself against the names its service runs under, because commands can't see the service's process.
- **Edit refuses a file Coder never read in the chat**, with Claude Code's words: "File has not been read yet. Read it first before writing to it." This now applies everywhere, the scratch folder and /tmp included. Before, the rule only applied when reading the file would have needed your approval.
- **Web search titles:** a page that redirects (http to https, a bare address to www) is now followed, so the result shows the page's real title instead of its link.
- **Monitor** with no output says "ended without producing output (exit 0)" with the real exit code, even when the end was spotted after the command had already gone.
- **Monitor on ws://127.0.0.1** (or localhost, or any private address) is refused by the private-address check, in Claude Code's cloud words ("Destination IP is in a private/reserved range"), before the network gate.
- **Notebooks:** printed output is shown with its text. An empty stream no longer shows a bare "[stdout]".
- **Artifact list** results always have a "truncated" field.
- **Bash timeout** above 600000 is cut to 600000, and the result now says so in a note.
Tests: 8 new ones, and the full suite passes (1,866).

## 2026-11-24: Tool parameters tab tried live

The "Tool parameters & limits" tab of the tools file now has a column G, "Tried live (2026-11-24)", filled in for all 514 rows after testing on gofarther.dev (Grok, effort Low, about 17 messages):
- 143 match Claude Code, 18 partly match, 3 differ, 26 n/a (Claude Code only).
- The 3 that differ: `pkill -f coder` was not refused (it tried to kill the machine's first process and failed); an edit of a file Coder had never read went through; web search results use the link as the title instead of the page's title.
- 324 rows were not tried live: 161 not reached in this pass, and 163 that need something that can't be made safely or isn't visible in the chat (huge files, full disk, long waits, Windows, results only hooks see); the automated test is named where there is one.
Test chats, the test page and the cron job were deleted, and the test pull request (#40) is closed. No videos were recorded (your 2026-11-12 rule).
## 2026-11-24: The new side menu

Built from the side menu you approved (side3).
- **Plugins** now holds only the plugin parts, in this order: Installed plugins, Skills, Commands, Helpers, Hooks, Connectors.
- **More** holds Tools, Permission rules and Projects. Each has the same kind of line icon. There are no emojis.
- **Every item has a "!".** Point at it, tap it or tab to it to see what the item is. The notes for the plugin parts end with "Plugins can add their own." Clicking the "!" shows the note and doesn't open the item.
- **Two new lists**, read-only, in the same style as Skills:
  - **Commands:** Coder's / commands, the repository's skills and the commands your installed plugins add.
  - **Helpers:** the helper types Coder can start (general-purpose, Explore, Plan, web-fetch) and the helpers your plugins add.
- The submenu items are now indented under their heading, as in the picture. Before, the indent wasn't showing.

Tests: `coder/test/tools-page.test.mjs` and `coder/test/sidebar-menu.test.mjs`. Not tried live yet, and not deployed.

## 2026-11-24: The Tools page

Built from the mockup you approved.
- **Sidebar:** More now holds one item, **Tools**. Settings and Notifications moved out of More, and they are still in the gear menu at the bottom left.
- **The page:** the 11 groups and 42 tools from the mockup. Each has its short line and a small "!" after its name. Point at the "!" (or tap it on a phone, or tab to it with the keyboard) to see what the tool does in plain words. Each tool has a menu: Ask, Always allow or Never. It works on a phone and in dark mode.
- **Defaults stay as they are.** A tool you never touched shows how Coder treats it today, with a grey "(default)", and nothing is saved for it. Once you pick something, its menu also has "Reset to default".
- **Your choices are real.** They are saved on our server for your account and become Coder's permission rules in your chats, starting with each chat's next message. Always allow becomes an allow rule for that tool, Ask becomes an ask rule, and Never becomes a deny rule.
- **What comes first:** your own written rules (Permission rules) and a repository's own `.claude/settings.json` rules. If they mention a tool at all, they decide for that tool and the page's choice for it is set aside. Coder's safety checks still run either way. Commands that only read things still run without asking, protected files still ask, and Auto's checker still checks commands.
- **Tools that are off or only in some chats** (PowerShell, the browser, connectors) still show, with a note.

Tests: `coder/test/tools-page.test.mjs` (the page in Chromium) and `coder/test/tool-choices.test.mjs` (the rules). Not tried live on gofarther.dev yet, and not deployed.
## 2026-11-24: The "not done yet" tools, built

From your tools comparison, the rows still marked as different from Claude Code that Coder could do:
- **Manual mode.** The mode menu now has a fourth choice, Manual ("Ask before edits and commands"), which is Claude Code's normal mode. Coder asks you before every file edit, every command that isn't read-only, every page fetch and web search, workflows and its own changing tools (pull requests and the like). On an edit card, "Yes, allow all edits during this session" switches the chat to Accept edits. Your allow rules still skip the questions.
- **A full disk** now stops a command before it starts, with a "Disk full" line saying how to free space (as Claude Code does).
- **Python environments:** set `CODER_PYTHON_ENV` (for example `.venv`) in the environment's variables and that virtualenv is switched on for every command, as if you had activated it before starting Claude Code.
- **Read's details for hooks** now also cover pictures and PDFs, in Claude Code's shapes.
- **Artifacts** accept Claude Code's old `favicon` input (it is ignored; `icon` names the icon).
- **Feedback drafts** expire sooner when a repository sets `cleanupPeriodDays` below 30.
- **Workflows:** Claude Code's built-in `deep-research` workflow is there by name, and a workflow run can be resumed from a later message in the same chat.
- **Subagents** now show you their permission cards (marked with the agent's name) instead of being refused.
- **Files Coder sends you:** a picture sent to be shown ("render") now appears in the chat under its card by itself.
- **Small fix from the live test:** after enter_worktree, the chat no longer says "Not saved: .claude/worktrees/…". Other folders with their own git repository are still named.

Skipped, as they need your decision: messages between chats (paid runs), Claude models, the web search limits per chat and per message, the GitHub checker-off fetch rule, and the grep/glob defaults. Tests: `coder/test/notdone-1124.test.mjs`. Not pushed or deployed yet.

## 2026-11-24: Live retest of the four fixes

All four fixes work on gofarther.dev (Grok, effort Low: 4 messages plus the one auto-fix job):
- **Auto-fix:** with auto-fix on, your one review comment on the test pull request started one fix job in about a minute and a half. It pushed the fix and answered your comment in the thread.
- **Entering a worktree** worked on the first try; leaving with remove deleted it.
- **The feedback card** still says "Dismissed" after a reload, with no buttons.
- **Connectors search box** is empty (no "undefined").
Results are in the Tools tab (rows 7, 17, 40, 100). The test pull request is closed and the test chats are deleted.

## 2026-11-24: Four fixes from the retest

- **Auto-fix now notices review comments.** Why nothing happened on PR #38: Coder never heard about your comment. Everything after the news arrives works with that exact comment (your account, the chat's branch, auto-fix on; checked in a test), so the news itself never came: Coder's GitHub App gets news about failed checks and comments, and evidently not about review comments on code lines. Coder also had no way of its own to look. Now, like Claude Code, Coder also looks at each pull request it is watching once a minute: your new comments on lines, your reviews and failed checks since you turned auto-fix on. Each one starts a fix once, still at most 3 tries in a row, and Coder can answer in that comment's thread. Things Coder itself posts as you (its review, line comments, replies) now carry a hidden mark, so it never tries to "fix" its own comments. (Ticking "Pull request review" and "Pull request review comment" in the GitHub App's settings would make it react within seconds instead of within a minute; optional.)
- **Enter worktree works on the first try.** The worktree was made, but the step that hands its files to Coder refused it because it isn't a top-level project folder. That check now accepts a plain folder inside the chat's project folder.
- **The feedback card remembers what you did.** Review, Dismiss and Send are now saved with the chat on our server, so after a reload it shows "Dismissed · still queued" or "✓ Sent" instead of the buttons again.
- **Connectors search box:** the word "undefined" before "Search" is gone; the magnifier icon shows.

Tests: `coder/test/retest-1124.test.mjs`. Not deployed yet.

## 2026-11-23: Retest of the tools not yet confirmed

I retested, live on gofarther.dev with Grok on Low, the 25 tool rows that had not yet worked. I set up what each one needed: a pull request with a real bug, a saved skill, a project with a file, a free public connector (DeepWiki), and, for one chat, the PowerShell, TodoWrite and no-tool-search settings on env-test. About 21 messages in all. In column G, each retested row now starts with "Retest:".

- Now working: 19. These are /code-review --comment (it posted 2 findings on the PR), the findings card, the feedback card's Review and Dismiss, exiting worktrees (keep, remove, the refusal and the asking), the connector tools (tool search, resources, its tools, waiting for servers), PowerShell, the Projects tool, skills (tool and /name), the plugin search and install cards, the skill suggestion card, the helper hand-back, TodoWrite (with CODER_ENABLE_TASKS=0) and cloud scheduled tasks.
- Partly working: 5. Auto-fix turned on and off, but a new review comment started no fix in 9 minutes, so reply_review (which only answers inside an auto-fix job) was never reached. The first "enter worktree" gave an error even though the worktree was made, and the second try worked. Reading a connector resource reached the server, but DeepWiki has no resources. Whether side-by-side reads overlap can't be seen on the page.
- Not tested: 1 (a failed web search can't be forced).
- Cleaned up: all test chats, the connector, the project, the skill, the plugin, the scheduled task, auto-fix and the env-test variables. PR #38 is closed.

## 2026-11-23: Fixes from the live tool test

- Worktrees: entering a worktree failed because the chat's git folder belongs to Coder's machine and Coder's commands may only read it (on purpose, for safety). Now Coder's own service makes the worktree and its branch (under the repo's .claude/worktrees/), and removes them on "exit and remove". The safety box around Coder's commands is unchanged.
- Plugin search and the install card: the answer from our server was being thrown away on the way back to the chat's machine, so Coder said "the catalog did not answer". Fixed; search shows the built-in catalog plus your marketplaces, and the install card shows. (The same bug also hit skill suggestions, sharing an onboarding guide, feedback drafts and the Projects tool; fixed for all.)
- Helpers (subagents) in Auto mode: a helper that finishes by just talking is now reminded once to hand back its report, as Claude Code's are, and the hand-back shows in the chat as a step.
- Workflows: the first start failed because Coder looked for a saved workflow by name before using the script it was given. Now the script comes first, as in Claude Code.
- TodoWrite: no change needed. Claude Code's cloud sessions use the four Task tools instead of TodoWrite on every model; Coder does the same, so "TodoWrite is not available" was the right answer.
- First message on a cold machine: Coder now waits up to 3 minutes (was 1) for a waking machine before showing "Fly.io did not answer", since one took 107 seconds before.

## 2026-11-23: Every tool tried live on gofarther.dev

I went through the Tools tab row by row and tried each tool live with Grok (Low effort) in four throwaway chats, about 30 messages in all. The new column G "Tried live (2026-11-23)" has the result for each row: 56 worked, 3 broke, 10 partly worked, 12 were not tested and 18 are n/a.

What broke: entering a worktree failed because the chat's git folder is read-only, and the plugin search failed twice ("the plugin catalog did not answer"), so the plugin install card never appeared. Not tested: the connector tools (no connector in the test chats), PowerShell (off), skills (none saved), and anything that keeps running (auto-fix, cloud scheduled tasks). The test chats are deleted and the test pull request is closed.

## 2026-11-23: Tools-only comparison file

You asked for a file with only the tools. [`docs/claude-code-vs-coder-tools.xlsx`](claude-code-vs-coder-tools.xlsx) has just two tabs copied from the full sheet: Tools (99 rows) and Tool parameters & limits (514 rows), same columns and layout.

## 2026-11-23: Deploy fix (run 279)

The deploy stopped at its last step: one new line read a value that only exists on Coder's machine, and the website's server (Cloudflare) refused it. The live site was not changed. Fixed, with a test that loads the website's code the way Cloudflare does, so this can't slip through again.

## 2026-11-23: Six more helpers merged, and the comparison sheet updated

All six helpers' work (their entries follow) is now on one branch. All of Coder's tests pass (1,844 of 1,845; the one left fails only because of a local settings folder on Claude's machine). The comparison sheet's "Tools" tab is now 65 the same, 26 different, 2 Claude Code only, and "Tool parameters & limits" 411, 58 and 26. What's left is mostly things Coder can't have (SSH, Windows, mods, claude.ai accounts) or your spending limits (helpers, messages between chats, scheduled runs). Not yet tried live on gofarther.dev.

## 2026-11-23: Projects and a browser for Coder's chats

- **Projects:** a new Projects panel (sidebar: Plugins, then Projects) where you make projects that hold documents and instructions. The one marked "Use in chats" is the one Coder can read, search, write and delete documents in, with Claude Code's Projects tool.
- **A browser for Coder:** Coder's chats now have Claude in Chrome's browser tools (open pages, read them, click, type, run JavaScript, upload files of up to 10 MB). It is a separate browser from Gloopy's, so it shares none of Gloopy's sign-ins, and Gloopy works exactly as before.
- **Not possible in Coder:** the SSH, Desktop-disconnection, mods and Cowork rows, because Coder runs in the cloud with no desktop app, SSH hosts, mods or Cowork.
- Tested with automated tests and in a local browser; not yet tried live on gofarther.dev.

## 2026-11-23: Coder's helpers and workflows now work like Claude Code's

- **Helpers run in the background by default.** When Coder starts a helper agent, Coder keeps working and is told when the helper is done (as Claude Code does). Its report is also saved to a file Coder can read. A helper can now start its own helper, and waits for it. Your limits stay: 3 at once, 10 per job.
- **Workflows start and return at once.** Coder is told when the workflow is finished. A script with a typing mistake is caught before it runs. Coder can stop a background helper or workflow by its name.
- **Smaller matches:** the "report back" tool for helpers is only given in Auto mode, as in Claude Code; helper token counts now show only the last request. Tools Coder found with tool search are forgotten when the chat is summarized, and Coder searches again. A skill that changes Coder's tools or hooks asks you first.
- **Not done:** messages between your own Coder chats. Each message would start a paid run in another chat without you, so it needs your OK first.
- Tests pass. Not yet tried live on gofarther.dev.

## 2026-11-23: Coder's file and command tools made to match Claude Code's

From the comparison sheet's tool rows (Read, Write, Edit, Bash, Monitor, stopping tasks, Grep and Glob):
- **Files in an old encoding:** edit and notebook edits now refuse them in Claude Code's exact words; write can replace one (it saves UTF-8), as Claude Code's does.
- **Huge pictures:** over 128 MB, Coder says so in Claude Code's exact words.
- **Reading a file** with no line count now gives the first 2,000 lines, as Claude Code does.
- **New setting, "Show files commands change"** (Claude Code's `bashEditDiffEnabled`): on, the files a command changed show under its step in every mode. Off (the default), only in Auto and Bypass permissions. A repository can only turn it off.
- **Longer background commands:** BASH_MAX_TIMEOUT_MS above 2 hours now raises the limit (up to 24 hours).
- **Safety:** a `pkill` that would hit Coder itself is refused, and a command's output file is checked so it can't be swapped for a link ("task output swap refused").
- **Stopping:** stop can now stop a background helper agent by its ID or name.
- **Grep and glob** come back to a chat when your rules block Bash entirely.
- Hooks now get more of Claude Code's result details (git commits, pushes and pull requests a command made; a file's git diff).
- Can't match on Coder's Linux machine: the Windows/PowerShell-only behaviour, and Claude Code's "on exit" behaviour (Coder chats never exit).
- Not yet tried live on gofarther.dev.

## 2026-11-23: Web search, page reading and connectors closer to Claude Code

From the comparison sheet's web and connector rows:
- **Web search** now counts 200 searches per chat (not per message), refilling about 100 an hour, and starts again after /clear, as Claude Code's own sessions do. Jobs started from GitHub still count per message.
- **Web search results** now have page titles (Coder reads each page's title itself, since Grok's search gives only links), and "only these sites" / "not these sites" lists can be any length (Grok takes 5; Coder's own code filters the rest).
- **Reading pages:** Coder now introduces itself to websites as "Coder-User (gofarther.dev; ...)", in the same style as Claude Code, so a site can allow it by name. A page that failed in the last minute is not fetched again; Coder is told it failed moments ago. Reading one of your public pages (artifacts) is now recorded as Claude Code records it.
- **A new "web-fetch" helper**, like Claude Code's: it reads up to about 48,000 characters of a page itself and answers a question about it.
- **Jobs from GitHub** with the safety checker off now refuse a page fetch that would need your OK, as Claude Code's command-line runs do (documentation sites are still fine).
- **Connectors:** a new environment setting, `CODER_MCP_HEADERS_HELPER`, runs a short command (at most 500 characters, 10 seconds) whose printed headers go with each connector call, for connectors that need a fresh token. Hooks now see a connector's full answer, not just its text. "Re-read a connector's tools" is now off unless you set `CODER_ENABLE_REFRESH_MCP_TOOLS=1`, as in Claude Code.
- **Live feeds (WebSocket watches)** on a limited network: Coder looks the address up itself first; if that fails, setting `CODER_PROXY_RESOLVES_HOSTS=1` in Environment lets the network gate do it.
- **Not possible in Coder:** making web search US-only (Grok's search has no such setting), and the `/status` organization lines (Coder has no organizations or HIPAA setup).
- Gloopy is unchanged. Not yet tried live on gofarther.dev.


## 2026-11-23: Plugin marketplaces, bigger artifacts, feedback you can send, and five commands

More of Coder now works the way Claude Code does:
- **Plugin marketplaces:** under Plugins there is a new Marketplaces tab. Paste a GitHub address (or a link to a marketplace.json file) and Coder lists that marketplace's plugins, each with Install. Downloads have the same size and time limits as Claude Code, and the same checks on what an archive can unpack to.
- **Artifacts:** a page can now be up to 16 MB (it was 512 KB). A page can also ask for a small shared database, so a sign-up sheet or checklist remembers what people add.
- **Feedback drafts:** the draft card now has Review (key 1), Send (key 2, pressed twice) and Dismiss (key 0), with a "Send transcript" box. Sent reports go to Coder's own feedback inbox. After you dismiss one, Coder asks whether to stop drafting them.
- **New commands:** /rename, /security-review, /team-onboarding (writes ONBOARDING.md and shares it), /autofix-pr, and /code-review --comment (puts the findings on the pull request's lines).
- **Small ones:** /clear now reopens a chat Coder ended; the role picker answers "{}" when you approve without picking.
- Not done here: auto replies to artifact comments (Coder has no comments on artifacts yet), a Manual permission mode, and the rows that need claude.ai accounts.
- Not yet tried live on gofarther.dev.

## 2026-11-23: /goal, questions that go on without you, and GitHub events for cloud tasks

More of Claude Code's behaviour in Coder, from the comparison sheet:
- **/goal:** type `/goal` and a finish line (up to 4,000 characters), like "npm test passes and lint is clean". Coder starts at once and, after each turn, a quick check (Grok at Low effort) decides whether it is met; if not, Coder keeps going with the reason. It stops when it is met, when the check says it can't be done, or after three checks in a row where Coder did nothing. `/goal` alone shows how it's going; `/goal clear` stops it. A small "◎ /goal active" chip sits above the message box.
- **Questions that go on without you:** Settings → "Question auto-continue" (never, 60 seconds, 5 minutes, 10 minutes; never is the default). If you are away from the window that long, the question card sends what was already picked and Coder carries on by its own judgment. The last 20 seconds show a red countdown; any key or click resets it. It never counts while the window is in front.
- **Worktrees:** Coder can now step into a worktree of a repository that sits inside your repository, and won't delete a worktree while something it started there is still running.
- **Cloud scheduled tasks on GitHub events:** a cloud task can now run when something happens on GitHub (a pull request opened, a push, an issue labelled…), through Coder's own GitHub App. Same limits as before: 10 tasks, 24 runs a day, at most one run a minute per task, Low effort.
- Your limits are unchanged (10 scheduled prompts a chat, 24 runs a day, hourly cloud tasks, Low effort). Tests and screenshots only; not yet tried live on gofarther.dev.

## 2026-11-23: Five tool helpers merged, and the comparison sheet brought up to date

Five helpers' work is now together on one branch (their own entries follow, below). All of Coder's tests pass (1,782 of 1,783; the one left is the known CD12 check, which fails only because of a local .claude folder).
- **Helper agents and plugin agents together:** a plugin's agents (such as code-review's "code-reviewer") and your repository's own `.claude/agents/` helpers are now read the same way, listed together, and can both be started by Coder.
- **The sheet** ([`docs/claude-code-vs-coder.xlsx`](claude-code-vs-coder.xlsx)): 106 rows checked against the merged code. "Tool parameters & limits" is now 336 the same, 105 different, 54 Claude Code only (was 271, 122, 102). Whole sheet: 2,181 the same, 3,103 different, 12,555 Claude Code only, 92 Coder only.
- Not yet tried live on gofarther.dev.

## 2026-11-23: A few more of Claude Code's tool settings in Coder

Small gaps from the comparison sheet, closed so Coder's tools take the same inputs as Claude Code's:
- **Stopping a background command** now takes Claude Code's name for it, `task_id`, and its old name `shell_id` (Coder's own `job` still works). Hooks see `task_id`.
- **Bash** accepts Claude Code's "run outside the sandbox" switch. As in Claude Code's cloud sessions it changes nothing: commands always run on the chat's machine and are checked as usual.
- **Notifications** accept Claude Code's `status: "proactive"`, and hooks get the same result Claude Code gives (message, sent, time sent).
- **A stopped command** that ignores the stop is now forced to end after 1.5 seconds everywhere, as in Claude Code.
- Not tried live on gofarther.dev yet.

## 2026-11-23: Coder's pages and connector-resource tools now work like Claude Code's

- **Pages (artifacts):** Coder can now list your pages, read one, show one to you again, and delete one. Deleting always asks you first, even if you allowed pages. Each page can have a small icon and a one-line description. Each new version can have a short label.
- **No lost changes:** if a page changed since Coder last looked (for example, another chat updated it), Coder is stopped and shown the newest version to merge with. It only overwrites when you say so.
- **File checks:** a page file with broken characters is refused, and Coder is told the line and column to fix, as in Claude Code.
- **Not in Coder:** live data in pages and runtime versions. Coder's pages are fixed pages, so Coder says these are not available.
- **Connectors:** two new tools. One lists what is inside a connector's folder. The other re-reads a connector's tools after they change; the new tools work from your next message. Files such as pictures read from a connector are now saved in the chat's files.
- Gloopy's pages work exactly as before. Not yet tried live on gofarther.dev.

## 2026-11-23: Coder's helper agents now work like Claude Code's

Coder's helper agents (agent, list_agents, send_message, workflow) were brought in line with Claude Code's:
- **Background agents:** Coder can start a helper and keep working; it is told the helper's answer when it finishes.
- **Several at once:** helpers asked for in one go now run side by side (still at most 3 at once and 10 a job, so the cost stays capped).
- **Model and effort:** Coder can pick a helper's effort level (and model, from Coder's own list: only Grok 4.7 today).
- **Its own copy of the code:** a helper can work in a separate git worktree; it's cleaned up if it changed nothing, kept (with its branch) if it did.
- **Your own helpers:** files in a repository's `.claude/agents/` folder (name, description, tools, model, effort) are helpers Coder can use, as in Claude Code. The old name "Task" also works.
- **Hooks:** SubagentStart and SubagentStop hooks run for helpers.
- **Details:** each helper's answer now says its model, tokens, tool uses and time; workflows report their phases; messages to helpers show a short preview.
- Still not in Coder: agent teams and messaging other sessions.

Not yet tried live on gofarther.dev. No paid calls were made in the tests.

## 2026-11-23: Worktree, feedback and plugin tools now work like Claude Code's

Fourteen of Coder's tools now use Claude Code's own descriptions and inputs, and the parts that were missing now work:
- **Plugins do everything they say:** an installed plugin's hooks now run with your own hooks, and its helper agents can be started by Coder (the code-review plugin brings a "code-reviewer" agent, the testing plugin a hook that reminds Coder to add tests). Typing `/code-review:review-changes` in the message box runs that plugin's skill.
- **Search takes keywords:** search_plugins, search_skills, list_plugins and list_skills take up to 8 keyword phrases, as in Claude Code.
- **Worktrees:** a new worktree gets copies of the ignored files your repository's `.worktreeinclude` names (such as `.env`). Entering and leaving answer with Claude Code's fields.
- **Feedback drafts:** each draft joins your queue (10 at most, the oldest dropped; each kept 30 days). A chat shows three draft cards, then just a count. Nothing is ever sent.
- **Ending a chat:** your hooks and "deny" rules can't block end_conversation, unless you deny every tool, as in Claude Code.
- **Dark mode:** the Plugins and Skills panels are now dark when your device is.
Not tried live on gofarther.dev yet.

## 2026-11-23: Coder's scheduling tools now work like Claude Code's

- **Your time zone:** "0 9 * * *" now means 9am where you are, not 9am UTC. The page sends your device's time zone with each message.
- **Spread-out times:** like Claude Code, repeating jobs start a little late (up to half the gap, at most 30 minutes) and one-time jobs at :00 or :30 up to 90 seconds early. Every answer says when the job will really run.
- **Keep or not:** a job lasts only until you clear the chat (/clear), unless Coder was asked to keep it ("durable").
- **Cloud tasks started from outside:** Coder can give a cloud scheduled task a web address. Make its secret token with **Make token** in the new `/scheduled` view (shown once; Coder never sees it). Each call starts one run: at most one a minute, and they count in the same 24 runs a day.
- **Run logs:** Coder can read what a cloud task's last 3 runs did, page by page.
- **`/scheduled`:** type it in a Coder chat to see this chat's scheduled jobs and your cloud tasks, and to cancel, turn off or delete them.
- The caps are the same: 10 jobs a chat, 24 runs a day, cloud tasks at most hourly, Low effort. Not yet tried live on gofarther.dev.

## 2026-11-23: The Claude Code vs Coder sheet now knows Coder's 28 new tools

The sheet ([`docs/claude-code-vs-coder.xlsx`](claude-code-vs-coder.xlsx)) still said Coder had no helper agents, workflows, scheduling, worktrees, artifacts, connector resources or plugins. Each of those rows was checked against Coder's code and corrected.
- **Tools tab:** 51 the same, 39 different, 3 Claude Code only (was 35, 15, 43).
- **Tool parameters & limits tab:** 271 the same, 122 different, 102 Claude Code only (was 229, 76, 190).
- **Elsewhere:** about 50 more status changes and about 280 reworded Coder entries (Plugins, Skills & subagents, Scheduled tasks, Artifacts, Mods and others).
- Rows marked "Different" say how: helpers wait for each other instead of running in the background, an agent's model and effort are ignored, the caps, cron in UTC, nothing in GitHub jobs.
- Every updated row's note says it hasn't been tried live on gofarther.dev yet.

## 2026-11-23: Coder can publish pages (artifacts) and read connectors' resources

Four more Claude Code tools in Coder's chats:
- **Artifact**: Coder can turn an HTML or Markdown file into a private page. It asks you on a card first. The chat then shows a card with Open. If you want to share it, Coder can add a public link that anyone can open, and take it away again. Gloopy's pages work exactly as before; Coder's are kept separately.
- **List and read connector resources**: some connectors offer documents or data ("resources") besides their tools. Coder can now list them and read one. Pages meant for an app to draw are left out of the list, as in Claude Code.
- **Wait for connectors**: when a connector is still connecting or waiting for you to sign in, Coder can wait for it (only when tool search is off, as in Claude Code).

None of these work in jobs started from GitHub. Not yet tried live on gofarther.dev.

## 2026-11-23: Plugins and skills, like Claude Code

You asked for every Claude Code tool. This adds its nine plugin, skill and onboarding tools.

**What's new:**
- **Real plugins.** A plugin is a bundle (skills, commands, agents, hooks, connectors) you install or remove in one go. Coder has a small catalog of seven to start: code-review, testing, frontend, database, project-tracking, monitoring and docs-writer. Installed plugins work in all your chats. A plugin's connectors (for example Neon and Supabase) are added to your Connectors, and you sign in there with Connect.
- **Sidebar:** Plugins ▾ now starts with **Plugins**, a panel to browse, install and remove plugins. **Skills** now lists the repository's skills, your saved skills, your plugins' skills and skills you can add.
- **Cards in the chat:** Coder can suggest plugins (Install, Not now) and skills (Add, Not now), propose new skills it wrote for you to review and save, and show a role picker (Frontend, Backend, Full-stack, DevOps, or type your own) that installs a matching plugin.
- **Onboarding guide:** Coder can share the repository's ONBOARDING.md as a link. It asks you first.

Tested on a test copy of the page (plugins-tools.test.mjs), with screenshots. It isn't live until you say deploy, and it hasn't been tried with Grok on gofarther.dev yet.

## 2026-11-23: Coder can hand work to helper agents, and run workflows

Coder now has Claude Code's agent tools:
- **Agent**: Coder starts a helper agent for a big or separate task (a general helper, a read-only searcher, or a read-only planner). It works in its own conversation and comes back with one report. You see its steps in the chat under its name.
- **SubagentHandback**: how a helper gives its final report back.
- **ListAgents** and **SendMessage**: Coder can see the helpers it started and send one a follow-up; the helper carries on with everything it already knew.
- **Workflow**: a small script that runs many helpers (side by side where it can) and gives one combined result, for jobs like checking many files.

**Cost limits:** at most 3 helpers at the same time and 10 in one job, workflows included. Helpers use the chat's own model and effort (Low unless you set it). The limits can be changed on the machine (`CODER_MAX_SUBAGENTS_AT_ONCE`, `CODER_MAX_SUBAGENTS_TOTAL`). Helpers can't ask you anything: a step that would need your OK is refused. Not available from GitHub.

Not yet tried live in the browser.

## 2026-11-23: Five more Claude Code tools in Coder: worktrees, feedback, ending a chat, review findings

- **Worktrees:** Coder can now make a separate working copy of the repository (a "worktree") when you ask it to, work there, and leave it, keeping it or deleting it. Before deleting one that has work not saved to GitHub, it stops and asks you on a card.
- **Feedback drafts:** when something in Coder keeps going wrong, or you ask, Coder writes a feedback draft as a card in the chat with a Copy button. Nothing is sent anywhere by itself.
- **Ending a chat:** Coder can end a chat only if someone keeps being abusive after a warning, or if you ask it to and confirm. After that the chat takes no new messages; start a new chat to go on.
- **Review findings:** `/code-review` now shows its findings as a tidy list card (file, line, what is wrong, how it goes wrong, how serious).
- Not yet tried live in the browser on gofarther.dev; that needs a deploy.

## 2026-11-23: Coder can schedule work (Claude Code's scheduling tools)

Coder now has Claude Code's five scheduling tools:
- **Scheduled prompts in a chat** (CronCreate, CronDelete, CronList): "every 30 minutes, check the build" or "at 5pm, remind me". Each run is a new message in that chat, sent only when the chat is free. Repeating ones stop by themselves after 7 days.
- **Self-paced loop** (ScheduleWakeup, for /loop): Coder picks when to look again, between 1 minute and 1 hour.
- **Cloud scheduled tasks** (RemoteTrigger, for /schedule): "every weekday at 9, review open pull requests". Each run starts a new chat on the repository.

**Cost limits** (every run is a paid Grok call): at most 10 scheduled prompts per chat, at most once a minute; cloud tasks at most once an hour (10 of them); at most 24 scheduled runs a day per chat, and 24 a day across cloud tasks; every run uses Low effort. Each limit can be changed with a Worker setting. Not yet tried live in the browser.

## 2026-11-23: Plugins and More in Coder's sidebar

You sent a picture of the Claude app's sidebar and asked for the same in Coder, under Repositories, but without Search and Artifacts.

**What's there now:**
- **Plugins ▾** folds open to show Connectors, Skills, Hooks and Permission rules.
  - Connectors opens the connectors page.
  - Skills lists the open chat's repository skills (type / to use one).
  - Hooks opens Settings with Advanced already open.
  - Permission rules opens the rules list.
- **More ▾** folds open to show Settings and Notifications.

Tested on a test copy of the page (sidebar-menu.test.mjs). It isn't live until you say deploy.

## 2026-11-23: The Claude Code vs Coder sheet, from all of Claude Code's docs

You asked for everything from Claude Code's docs, in the layout from your picture. The file is [`docs/claude-code-vs-coder.xlsx`](claude-code-vs-coder.xlsx), with a short guide in [`docs/claude-code-vs-coder.md`](claude-code-vs-coder.md).

**What's in it:**
- 17,931 rows, one per feature, setting or behaviour, each with what Claude Code does, the docs page, what Coder does, and whether it's the same, different, missing from Coder, or only in Coder.
- A Summary tab with an icon per section, a tab per section, and an Everything tab.
- A Changelog tab with every changelog line word for word (10,322 lines), each linked to its row.

**How complete it is:**
- Helpers went through all 209 pages five times; each pass found less missing (19%, then 11%, 7.7% and 6.3%).
- The last independent check, on 12 fresh pages, found 98% of their items in the sheet, even counting every example value and line of sample code.
- What was still missing was small: example values, sample code, full message wordings. Every gap a check found was added.

**Coder things the checks noticed (not changed):**
- When Coder summarizes a long chat in the middle of a job, it gives your summary hooks an empty text where Claude Code gives "nothing" (null); Coder's other automatic summary already gives null.
- Coder runs a command even on a full disk; Claude Code doesn't start it. Coder's way lets a command that frees space still run.
- A Skill permission rule written with a space, like Claude Code's `Skill(deploy *)`, matches nothing in Coder; Coder understands `Skill(deploy*)` and `Skill(deploy:*)`.
- Coder's message when the AI is overloaded leaves out Claude Code's last sentence pointing to the status page.

## 2026-11-23: Live test of the 8 "Claude Code way" batches, and the notebook fix

You said deploy, so all 8 batches went live (deploy 277) and I tried them on gofarther.dev with Grok on Low, in two throwaway chats (both deleted after).

**Worked live:**
- Coder's commands see Claude Code's labels: CLAUDECODE=1, the chat's session id, CLAUDE_EFFORT=low.
- /model and /effort switch at once; a wrong value lists the right ones. /context shows its grid. /export saves the chat as a text file.
- Coder now searches with plain commands (rg), not its own search tool, as Claude Code on Linux does.
- The card for the .claude folder offers "Yes, and allow Coder to edit its own settings for this session"; after picking it, the next file there went through without asking.
- Coder sent a file: a card with its name, caption and Download.
- A CLAUDE.md in the repository is read, also after /clear.
- Share: Public opens a read-only page; Private again and the link stops working.
- Rewind "Restore code only" put the file back with no commit, and the next message's save took it to the branch.
- /clear starts a fresh conversation: Coder no longer knew the earlier messages.
- Attaching a file: Coder read the attached CSV and listed its prices.
- Queued for later waited for a 45-second command to finish, then went out as its own message.
- Send now: with a command running, the command went on in the background and Coder answered at once; with the command's approval card still waiting, the job stopped and the message went out next.
- Auto's refusal of a dangerous delete could not be tried live: Grok refused both deletes itself before Coder's check was reached (the check is covered by tests).

**Fixed (not live until you say deploy):**
- **Notebook editing was broken.** Every notebook edit failed with "give a path": Coder's check before the edit only knew how to describe a write or an edit, so the notebook's path and cell never reached the machine. Fixed, with a test that runs the real tool through Coder's loop (it fails the same way without the fix).
- **A shared chat's page said "Connect GitHub to start."** on the left. Now it says you are viewing a shared chat, and New chat and Repositories go back to your own page.

**Noticed:** right after the deploy, the first new chat took over 30 seconds to open; after that, about 4 seconds each.

## 2026-11-22: Claude Code way, batch 8

I checked this batch's 12 items against Claude Code's docs (read again today, changelog up to version 2.1.330) and Coder's code. Five are built, three were already the same (in whole or in part), and the rest need your answer.

**Built, the way Claude Code does it:**
- **Coder can send you a file.** Claude Code's cloud sessions have a tool that sends a file to you (a report, a screenshot, a built file) with a short caption. Coder has it now, with Claude Code's own instructions for it. The file shows in the chat as a card with its name, size and caption, and Download (and Preview for a picture). If Coder marks it as news you'd want while away, you also get a notification. Files are kept with the chat, like the files you attach; none is ever deleted. At most 5 MB each. (A screenshot is in the chat.)
- **/export**, as in Claude Code: type it and the chat is saved to your computer as a plain text file, in Claude Code's layout (your messages after "> ", Coder's answers and steps after "⏺"). "/export notes" names the file. No AI call.
- **Hooks get the conversation file.** Claude Code hands every hook the path of a file holding the conversation so far (`transcript_path`), in its own format. Coder now writes that file on the chat's machine just before your hooks run, in the same format, and passes its path. Hooks and Coder can read it but not change it. Gloopy's chats don't have it.
- **A setting for how much one read gives.** As in Claude Code, `CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS` in an environment (or a repository's `.claude/settings.json`) sets it; unset, it stays at about 25,000 tokens.
- **Limited network is exactly Claude Code's list.** Coder used to reach four extra download sites on Limited (Debian's two package sites, go.dev and sh.rustup.rs; you kept them on 7 November). Claude Code's list doesn't have them, so they are gone. If a setup script needs one, add it under Allowed domains.

**Already the same:**
- Reading a web page: Claude Code reads pages with its small model, or with the chat's own model at the chat's own effort when the small one can't be used. Coder has only Grok 4.7, so it already does the second.
- A chat you haven't named takes its plan's title when you approve the plan (done on 20 November).
- /btw, /clear, /context, /compact, /model, /effort, /init, /review, /rewind and /autocompact are already there.

**Waiting for your answer:**
- Claude Code reads web pages with a smaller, cheaper model. Do you want me to add a cheaper Grok model just for reading pages? (It changes which paid model is called.)
- Claude Code runs the whole setup script as admin. Coder can't do that the same way: its sandbox keeps admin out of your project and home folders (so your files stay yours), and a script run as admin there could not write into the project (`npm install` would fail). Today the script runs as Coder's user with `sudo` working for anything. Keep it that way?
- Claude Code loads each instruction file whole (up to 4 MB each); Coder loads up to 100,000 characters in all (your choice on 8 November). Very big files would cost more Grok on every message. Switch to Claude Code's way?
- Claude Code shows a "+42 −18" count of changed lines, and lists its edits before they are saved, in the right-hand panel you removed on 16 November. Where should the count go (for example on the "See changes" button), and should See changes list a running job's edits as Claude Code does? I can show screenshots of options.
- Claude Code's `/goal` keeps working until a condition is met; each check is an extra AI call, so every goal would cost more Grok. Do you want it, and with what limit?
- A repository's settings can set the starting effort (`effortLevel`) in Claude Code; that could run Grok above your Low default and cost more. Allow it?
- Claude Code names a new chat with one tiny AI call from the first message (and names it again from an approved plan the same way). Coder uses the first words, and the plan's heading, with no AI call. Use one tiny Grok call per new chat?
- Claude Code also has /recap (one AI call), /branch (copy a chat), /loop and /schedule (repeats, each a paid job), /memory (a terminal screen) and /cd (move the chat's folder). The first four cost money or were already asked; /memory and /cd only make sense in a terminal. Do you want any of them?

- Tests: `coder/test/cc-way-batch8.test.mjs` (the page parts in a real browser). Older tests that checked the old way now check the new one: the four extra sites, Coder's tool list and the held-back tools (now with the file tool), and the "/" list (now with /export). Full test suite: 1701 of 1701 pass. Not tried live on gofarther.dev yet; not deployed.

## 2026-11-22: Claude Code way, batch 7

I checked this batch's 12 items against Claude Code's docs (read again today), its changelog (up to version 2.1.330) and Coder's code. Five are built, two were already the same, and five need your answer.

**Built, the way Claude Code does it:**
- **A dangerous delete in Auto is refused at once.** On 13 November we copied the 2-minute question card from Claude Code in a terminal. Its docs say that away from a terminal (its apps, its web page, its cloud runs) Auto refuses such a delete straight away, and Coder is a web page, so Coder does that again now. Your own "always ask" rule for a command still asks you, with no time limit, and `CODER_DISABLE_DANGEROUS_RM_TIMEOUT` still lets the checker decide. Old chats keep their "Blocked · no answer within 2 minutes" lines.
- **Limited network is a fixed list.** In Claude Code's cloud, Limited means the default list plus the sites you add, nothing else. Coder no longer lets a command in Auto open an extra site for itself (that only exists in Claude Code on a person's own computer). If Coder needs another site, it asks you with the environment card, as Claude Code's cloud does. The old code is kept, switched off, in case you want it back.
- **Rule files that are shortcuts (links) now load,** as in Claude Code: a rules folder or rule file that links to another place inside the project, and a CLAUDE.md that links to AGENTS.md. A link that leads outside the project is not loaded, and the chat says so (Claude Code loads those only after an approval Coder doesn't have). Each file is checked where it really is, so your "never read" rules still hold, and a link that loops is passed by.
- **/context**, as in Claude Code: type it and the chat shows what fills the conversation, as a grid of 100 squares and Claude Code's list (System prompt, System tools, MCP tools, Memory files, Skills, Messages, Free space, Autocompact buffer), with the instruction files and memory by name. No AI call. It is counted at the end of each answer, so it shows "as of Coder's last answer"; /clear empties it. (A screenshot is in the chat.)
- **Share a chat by its link**, as Claude Code's sessions on a personal plan: the chat's ▾ menu has Share, with Private (the start) or Public, and Claude Code's warning ("Check your chat before sharing. Chats may contain code and credentials from private GitHub repositories."). Public means anyone signed in to Coder can open the link. They see the chat as it is when they open it, read only, with your GitHub name; they can't type in it or answer anything. Set it back to Private, or delete the chat, and the link stops working. Gloopy's chats can't be shared. (Screenshots are in the chat.)

**Already the same:**
- An unknown /word is already answered "Unknown command: /word" without going to Grok (done on 21 November), which is what Claude Code's docs say.
- A rule on one exact web search (`WebSearch(query:...)`) works the way Claude Code's own program does. Its docs say such rules take nothing in brackets, but its own rule checker suggests `WebSearch(claude ai)`, so I left Coder as it is.

**Waiting for your answer:**
- Coder refuses to fetch web pages at private network addresses (you kept this on 14 November, so a web page can't steer Coder at machines inside our Fly.io network). Claude Code only refuses "localhost"-style names. Keep Coder's stricter rule?
- Claude Code can repeat a request inside a chat on a timer (`/loop`, for example "check the deploy every 5 minutes"). Every repeat would be a paid Grok job. Do you want it, and with what limit?
- Claude Code can run a saved task by itself (on a timetable, from a web link, or when something happens on GitHub), each run a new chat. Every run would be paid Grok time with nobody pressing send. Do you want it, and how many runs a day?
- Claude Code loads "helper" definitions from a repository's `.claude/agents` folder, but Coder's chats don't have helpers yet, and every helper means extra Grok calls. Shall I add helpers first (then load these files), or leave both out?
- Claude Code's docs only show the terminal's plan buttons, and Coder's card already uses them. Can you send a screenshot of Claude Code's web plan card (Reject / Revise… / Accept / Accept and use auto mode, and the plan in a side panel with comments) so I can copy it exactly? The side panel would also bring back a right-hand panel, which you removed on 16 November.

- Tests: `coder/test/cc-way-batch7.test.mjs` (the page parts in a real browser); older tests that checked the 2-minute card and the per-command sites now check the new way. Full test suite: 1693 of 1693 pass. (One Gloopy browser test, GL122, sometimes fails on its own, with or without these changes; it passed in this run.) Not tried live on gofarther.dev yet; not deployed.

## 2026-11-22: Claude Code way, batch 6

I checked this batch's 12 items against Claude Code's docs, its changelog and, for the search tools, Claude Code's own Grep and Glob tried on real folders. Six are built, two were already the same, and the rest need your answer.

**Built, the way Claude Code does it:**
- **Rewind and Undo no longer make a commit.** "Restore code" (and the Undo button under an answer) now puts the files back on Coder's machine with no new commit and nothing pushed, as Claude Code's checkpoints do. Your next message's save takes them to the branch, in that job's own commit. Until then GitHub still shows the later work, as with Claude Code. Nothing on GitHub is ever deleted. If you rewind again later, the files go back exactly as the earlier rewind left them. The Rewind box and the chat line say this.
- **/clear, /reset and /new.** As in Claude Code, these start a fresh conversation in the same chat: Coder forgets the conversation so far, but the machine, its files, the branch and the memory all stay. The chat still shows everything above a grey line, and the Rewind list starts again from there. The old conversation is kept, not deleted. No Grok call. Sent while Coder works, it waits until the job is done. Your SessionEnd and SessionStart hooks run with "clear" at the next message.
- **Add a repository to a chat that has already started.** "+ Repository" now also works between messages, not only before the first one, as Claude Code can add a repository to a running session. The next message opens it. It can't be added while Coder is working, and a repository can still only be taken out before the first message. (Claude Code can also let the AI add one by itself; that part is not built.)
- **Switches for memory and instruction files.** As in Claude Code, you can set `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` in an environment (or `"autoMemoryEnabled": false` in a repository's `.claude/settings.json`) to turn Coder's memory off; `CLAUDE_CODE_DISABLE_AUTO_MEMORY=0` turns it back on over the repository's setting. `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1` stops all instruction files (CODER.md, CLAUDE.md, AGENTS.md, rules) and the memory. With memory off, your saved memory is left exactly as it was.
- **The search tools and the .git folder.** I tried Claude Code's own Grep and Glob: Grep skips .git when searching the folders around it but searches inside .git when asked to, and Glob lists .git like any hidden folder. Coder's grep and glob (now used only by helper checks) do the same. Files named like credentials stay off limits, and writing in .git is still refused.
- **What `gh` can change, written down truthfully.** Coder's own git pushes can only touch the chat's branch. But `gh` commands, like Claude Code's, can change other branches or merge pull requests in the chat's repositories. Claude Code's docs say the guard is GitHub's branch protection, so please turn on branch protection for `main` on GitHub. The README now says this.

**Already the same:**
- With "Trust this repository's settings" unticked, a repository's own hooks still run. That is what Claude Code does in its cloud and in its scripted runs.
- A desktop pop-up already shows while a card waits ("Coder needs your approval"), and auto-fix already refuses a pull request whose own branch is the main branch, in Claude Code's words.

**Waiting for your answer:**
- Coder has a few extra safety guards Claude Code's docs don't mention (a warning when reading web pages, a line on the repository's instruction files, and jobs started by writing @coder on GitHub can't use your saved keys). Keep them?
- Claude Code's docs say its "never run" and "always ask" command rules don't catch the same program run by its full path or inside another shell. Coder catches both, as you approved on 11 November. Keep Coder's stricter way?
- In Claude Code you ask the AI to rebase or merge main when a pull request has a conflict, because it runs git itself. Coder's AI can't change git history (Coder's app makes the commits, for safety). Shall I add a step where Coder's app merges the newest main into the chat's branch and Coder then fixes the conflicted files?
- Repositories that keep big files in Git LFS get small stand-in files in Coder. Claude Code's cloud docs don't say it downloads them, and downloading uses your GitHub LFS allowance (paid past the free part). Download them, or just say plainly that LFS isn't supported?
- Claude Code's docs don't show what its web approval card looks like, and Coder's card already uses Claude Code's own words ("Yes", "Yes, and don't ask again for …", "No"). Should I change it to "Allow Coder to use X?" with Always allow and Deny? A screenshot of Claude Code's card would help.

- Tests: `coder/test/cc-way-batch6.test.mjs`; older tests that checked the old rules (the Rewind commit, repositories fixed after the first message, grep and glob never in .git) now check the new. Full test suite: 1687 of 1687 pass. Not tried live in the browser yet; not deployed.

## 2026-11-22: Claude Code way, batch 5

I checked this batch's 12 items against Claude Code's docs, its changelog (up to version 2.1.330) and its own program. Six are built, one was already the same, and the rest need your answer.

**Built, the way Claude Code does it:**
- **A notebook tool.** Coder can now change one cell of a Jupyter notebook (replace it, add a new one, or delete one), as Claude Code's NotebookEdit does, with its checks and its words. Coder must read the notebook first. A code cell that is replaced loses its old outputs, as in Claude Code. Your rules for editing files (`Edit(...)`) cover it too, and Rewind can put it back. Like Claude Code, Coder only loads this tool when it needs it, so it adds nothing to an ordinary message.
- **No separate search tools.** Claude Code on Linux (where its cloud runs) has no Grep or Glob tool: it searches with `find` and `grep` as commands. Coder now does the same, so your hooks and rules see searches as commands. Coder's helper checks (agent hooks) keep their own search tools, as Claude Code's do, and Gloopy is not changed.
- **A switch to turn off Rewind's file copies.** As in Claude Code, `CLAUDE_CODE_DISABLE_FILE_CHECKPOINTING=1` in an environment, or `"fileCheckpointingEnabled": false` in a repository's `.claude/settings.json`, turns them off. Then Rewind offers no "Restore code" for those jobs. Whichever one turns it off, the other can't turn it back on.
- **Memory made harmless before Coder reads it.** As Claude Code does, hidden characters are taken out of Coder's memory, and text that pretends to be one of Coder's own notes or headings (like "(Note from Coder's app" or "THE OWNER'S STYLE") is marked so Coder doesn't take it as real. This covers the memory list, your style lines and memory files Coder reads.
- **A repository you haven't trusted can't switch off your hooks.** Before, one line in a repository's settings could turn off the hooks you set in Settings. Now that only works once "Trust this repository's settings" is ticked, as in Claude Code since version 2.1.323. The repository can still turn off its own hooks.
- **`@coder review`, said right.** The Repositories page and Coder's tips said anyone with write access can comment `@coder review`, but it also needs a Coder account. They now say "People who use Coder and have write access". And as Claude Code does, someone who can't start a review (and isn't the pull request's author) now gets a short note saying no review was started and who can ask for one. Before, they got no answer.

**Already the same:** typing `/permissions` (or `/allowed-tools`) opens the mode menu, as it does on Claude Code's web page.

**Waiting for your answer:**
- When we go over permission rules, should the `/permissions` menu also get a "Permission rules" line? Claude Code's web page doesn't have one.
- Should jobs started from GitHub be stopped from changing Coder's memory, and should the chat say when a job changed it? Claude Code has neither.
- In Claude Code, every setting you add to an environment (even PATH or NODE_OPTIONS) reaches the commands. In Coder those few names could also reach the admin programs that build the sealed sandbox, so doing it safely means changing how every command starts. Shall I make that change?
- Agent teams (several AIs working on one job) are switched off by default in Claude Code, and each teammate is extra Grok calls. Add them later, or leave them out?
- Ultrareview (many AI reviewers, each finding double-checked) costs many Grok calls per run; Claude Code charges about $5 to $25 a run. Add it, started only when you ask?
- Claude Code has no 60-step or 45-minute limit on one message. Removing Coder's limit could let one message spend more Grok. Remove it (with a limit you can set), or keep it?
- In Accept edits, Claude Code's program lets simple file commands (like `touch` or `mkdir`) run without a card on the web, but `curl` should still ask, as it does in Coder. Can you send the same 60-`curl` message in Claude Code on the web, so we know for sure before I change Coder's cards?

- Tests: `coder/test/cc-way-batch5.test.mjs`; older tests that checked the old rules (the repository's hooks switch, the old review wording, grep and glob in the chat's tools) now check the new. Full test suite: 1682 of 1682 pass. Not tried live in the browser yet; not deployed.

## 2026-11-22: Claude Code way, batch 4

I checked this batch's 12 items against Claude Code's cloud docs, its changelog (up to version 2.1.330) and its own program. Five of them are built (six changes, below), one was already the same, and six need your answer.

**Built, the way Claude Code does it:**
- **Ctrl+Enter really queues for later.** While Coder works, the box said "Ctrl+Enter to queue for later", but Ctrl+Enter did the same as Enter. Now that message waits until the job is over (it shows "Queued for later"). Enter still hands your message to Coder in the same job, as before.
- **Send now** on each waiting message, as Claude Code's cloud sessions have. What waits goes to Coder at once, and its running command moves to the background. If nothing can move (Coder is still writing), the job stops and your messages go out next, as in Claude Code.
- **Any file can be attached**, not only pictures, as in Claude Code's cloud sessions. Up to 25 MB each and 20 with one message. They are saved in the project's `.coder-files` folder (never saved to your branch), and Coder is told where. Coder is also told if one could not be saved (for example a full disk) or if more than 20 were attached. The files are kept with the chat; nothing is deleted on its own.
- **A repository set up for Claude Code now gives Coder its instructions.** When there is no CODER.md, Coder reads CLAUDE.md, .claude/CLAUDE.md, CLAUDE.local.md and .claude/rules, as Claude Code does. CODER.md still comes first. Before, CLAUDE.md was never read, even the one /init writes. (Your preferences note says Coder reads CLAUDE.md; that is now true.)
- **No more fixed caps on instruction files.** Rule files load at any depth (before: at most 50 files, 5 folders deep). A folder's own instructions are now looked up when Coder works on a file in it, as Claude Code does, so ones in build folders, past the first 30, or made during the job now load too.
- **The plan card's second button now says "Yes, auto-accept edits"**, Claude Code's words, instead of "Yes, and accept edits". It does the same as before.

**Already the same:** when one of your hooks blocks something, Coder calls it "[command hook]". Claude Code's docs show the hook's command there, but its program (checked in version 2.1.330) names hooks this way in cloud sessions, just as Coder does.

**Waiting for your answer:**
- Claude Code on the web runs no code-checking servers (lsp) at all, but you asked for them in Coder twice. Remove them to match, or keep them?
- If you keep them: do you want a setting to switch them off for one project? Claude Code has no such setting in the cloud.
- Claude Code can have a second AI check each job's changes, and each commit, for security problems. It costs extra Grok calls on every job. Add it?
- Claude Code's cloud sessions can't be copied ("forked"); only its terminal and computer sessions can. Do you still want a Fork button in Coder?
- Claude Code names a new chat with one tiny extra AI call (like "Fix login button color"). Do the same in Coder, for one tiny Grok call per new chat?
- Verified (signed) commits need a signing key that you make and type in as a secret, and its public half added to a GitHub account. Shall I set it up, and on which account? (The co-author line on commits is already done.)

- Tests: `coder/test/cc-way-batch4.test.mjs`; five older tests that checked the old wording or the old rule (CLAUDE.md never read, the old button name, the old way of finding a folder's file) now check the new. Full test suite: 1675 of 1675 pass. Not tried live in the browser yet; not deployed.

## 2026-11-22: Claude Code way, batch 3

I checked this batch's 12 items against Claude Code's cloud docs. None of them could be built without one of your answers, so no code changed this time. The full test suite still passes (1662 tests, 0 failures).

- Seven were already your own choices from earlier (the 24-hour background limit, the tool search wording, the network checkpoint machine, repository hooks in GitHub jobs, the thumbs buttons, more code-checking languages, and "approve and start fresh"). They wait for your answer.
- A limit on how many web requests a chat makes: Claude Code has no such limit, so I left it.
- A log of what a hook did, and a screen to see or edit Coder's memory: in Claude Code these are terminal-only screens (`/hooks`, `/memory`); Claude Code's cloud page says terminal-only commands are not available there. Left out unless you want them.
- The second AI checking file changes in Auto mode costs one extra Grok call per change, and deleting a chat's Fly.io disk copies deletes stored data, so both wait for your word.

## 2026-11-22: Claude Code way, batch 2

- You can now type "/model" or "/effort" with a choice after it (for example "/effort high") to switch at once, as in Claude Code. Alone, each says what is set and the choices. Nothing goes to the AI. Both are in the "/" list.
- Coder's notify tool now also answers to Claude Code's name for it, PushNotification, so a rule or hook written for Claude Code reaches it. Its wording and its limit of 3 stay as they are.
- Removing a chat whose push to GitHub failed: the page now asks "Remove anyway and lose N commits?" and does it on yes. Before, the message said "delete it anyway" but there was no button.
- Already as Claude Code: a busy chat is stopped and removed in one step. The changed-files box with Undo stays as you asked.
- Left for you to decide (money, or Claude Code lacks it): see the questions in this batch's summary.
- Not live-tested in the browser yet.

## 2026-11-22: Claude Code way, batch 1

You said "Go Claude Code way", so for this batch of audit items Coder now does what Claude Code does, unless doing that would cost money, delete data or need your secrets.

- **Claude Code's labels in every command:** commands now also get `CLAUDECODE=1`, `CLAUDE_CODE_SESSION_ID` and `CLAUDE_CODE_REMOTE_SESSION_ID` (the chat's id) and `CLAUDE_EFFORT` (the effort level), as well as Coder's own. Scripts written for Claude Code now work without changes. A repository's settings cannot change them.
- **A warning before a chat is summarized:** when the chat gets near the point where it is summarized automatically, Coder shows a grey line once per job, in Claude Code's words: "Context left until auto-compact: N%". If auto-compact is off, the line is "Context low (N% remaining) · Run /compact to compact & continue".
- **"Yes, and allow Coder to edit its own settings for this session":** when Coder asks before changing a file in the project's `.claude` folder, the card now has Claude Code's extra button. If you pick it, Coder can change other files in `.claude` for the rest of that job without asking again. Commands still ask.
- **Already the same as Claude Code:** writing over a file that is not plain text is refused (as in Claude Code's own program), and the admin rights inside the sealed sandbox match Claude Code's cloud machine.
- **Waiting for you** (these cost money, change a choice you made, or Claude Code does not clearly have them): the setup copy timing, auto-fix for teammates' reviews, automatic recaps, removing the Blocked sites list, workflows with many helpers, a warning when a chat is not being saved, and a monthly limit on code review spending.
- Tests: `coder/test/cc-way-batch1.test.mjs`. Not deployed yet.

## 2026-11-22: git config reads match Claude Code

- Only `git config --get` runs without asking, as in Claude Code. `--list`, `--get-regexp` and `--get-all` ask again (the extra ones added in round 9 were taken out, your words: "do it how claude code does it"). Writes still ask. Full suite: 1655 of 1655.

## 2026-11-22: round 10 live checks

- After the deploy, all four round 9 fixes passed live on gofarther.dev: unknown /command, `/autocompact` alone, memory folder `ls -la` with no card, `git config --get-regexp` with no card.

## 2026-11-21: fixes for the round 9 live failures

- **Unknown / command:** the page only reported it after the machine had named the repo's skills, and it names them only when the repo has some, so in a chat with no skills `/nosuchthing` went to Grok. Now, once the chat has had an answer, no skills step means no skills: Enter empties the box and says "Unknown command: /nosuchthing". (In a brand-new chat with no answer yet, a /name still goes as typed, because it could be one of the repo's skills.)
- **`/autocompact` alone (and /compact, /init, /review, /btw, /rewind):** Enter on a command's whole name now runs it, as in Claude Code, instead of picking the list entry and leaving `/autocompact ` in the box. Tab still picks; Enter on part of a name still picks the entry.
- **Memory folder:** the earlier fix reached every command check except the main one that decides whether to ask, so `ls -la` on the memory folder still asked. It reaches that one too now. Read, grep and glob on the memory folder itself also stay allowed when reads outside the project are blocked.
- **`git config` reads:** `--get-regexp`, `--get-all`, `--list` and `-l` now run without asking, like `--get` (Claude Code counts `git config --get` as read-only, and these only print settings). Writes such as `git config x y`, `--unset`, `--add`, `--file`, `-e` still ask.
- Tests: coder/test/round9-live.test.mjs (the page ones type real keys in the browser). Not deployed yet.

## 2026-11-21: round 9 live check of the four items: branch entries pass, /autocompact set/clear pass; unknown /command, memory-folder ls (still asks) and bare /autocompact fail (docs/live-tests/2026-11-21-audit-fixes.md)

## 2026-11-21: the four open items from the live round

- **Branch entry in .git/config:** not a leftover. `coder/testingforclaude-c51d` is the test repo's default branch on GitHub (an early Coder chat made it while the repo was empty). The entry is git's normal tracking for the main branch, as in Claude Code's clone, and pull requests correctly go into that branch, so no pull-request bug. To be safe, each chat's git settings now keep a branch entry only for its own branch and its base branch; any other is removed. Rename the repo's default branch to `main` on GitHub if you want PRs to go there.
- **Unknown / command:** done as Claude Code's docs say ("Enter submits your text as typed and reports Unknown command"). Typing `/nosuchthing` and Enter now empties the box and the chat says "Unknown command: /nosuchthing", with "Did you mean /…?" when one is close. Nothing goes to the AI. "No commands match" still shows while typing, as in Claude Code.
- **Memory folder:** commands like `ls -la` and `cat` on this chat's own memory folder no longer ask. Only that folder; not another repo's, not the folder above it, not through a link out of it. Writing there by command is as before.
- **/autocompact:** new, as Claude Code's: `/autocompact 500k` (or `200000`, `1M`, or a bare `200` meaning 200,000; at least 100K) sets this chat's auto-compact window; `/autocompact auto` goes back to the default; `/autocompact` alone says the current one. It shows in the / list. Your own CODER_AUTO_COMPACT_WINDOW variable still wins, as Claude Code's variable does.
- Tests in coder/test/open-items-1121.test.mjs and setup-copy.test.mjs. Not tried live in the browser yet; not deployed.

## 2026-11-21: checked live, each chat's git settings name its own folder

- Round 8 live check passed: a new chat's `.git/config` and git commands point only at its own folder, no token. One leftover: a branch entry from the setup copy (`coder/testingforclaude-c51d`) is still in the file.

## 2026-11-21: a chat's git settings name only that chat

- Found live: a chat started from the saved setup copy had `core.worktree` pointing at the folder of the chat that made the copy (git writes it when the repository is first made, and the copy kept it). Now every time a chat's repository is got ready, it is set to that chat's own folder, and any remote other than origin, or one with a login in it, is removed. Each chat already had its own git folder (not shared). Tests added.

## 2026-11-21: .git fixes checked live

- Deployed; live on gofarther.dev reading .git/HEAD and .git/config works (no token shown) and writing in .git is refused at once with no card. All pass.

## 2026-11-21: .git reading and writing fixed

- Reading .git/HEAD now works: on the live machine the chat's .git is a small file pointing to its git folder elsewhere, and the read tool now follows it, only to that chat's own folder (never another chat's, never anything named for credentials).
- Writing or editing in .git is now refused straight away, with no "sensitive file" card first. Commands are unchanged.
- New tests in coder/test/git-dir-fixes.test.mjs; full suite 1647 pass, 0 fail. Not deployed yet.

## 2026-11-21: Round 6 live checks

- After deploying, 8 of 9 live checks passed: secret card, secret file, @ folders, pull-request reason, /init, /review, /btw and archive.
- Still failing: Coder's read tool can't open .git/HEAD ("no such file"); writing to .git is refused but a card asks first.

## 2026-11-21: Round 5 failures fixed the Claude Code way

- **Permission card:** when a command looks like it holds a secret, the card offers only Yes and No (no "don't ask again"), and the secret is hidden everywhere on it.
- **Saving to GitHub:** before a save or push, the files being added are checked for secret-looking values. If one is found, nothing is committed or pushed, and the chat names the file and says what to do (remove the secret or the file, then save again).
- **.git:** Coder's read tool can open files in .git now (like Claude Code); writing there is still blocked.
- **@ list:** folders show up too, with a "/" at the end (docs2/).
- **Failed pull request:** shows GitHub's own detail (e.g. "No commits between main and …"), also when GitHub only gives a field and code.
- **New commands:** /init (makes or updates CLAUDE.md), /review (reviews the branch's changes), /btw (a side question answered from the chat, no tools, works while Coder is busy, never added to the chat). /autocompact not added (you asked for none; note: Claude Code's docs do list an /autocompact command now).
- **Archive:** the ⋯ on a chat in Recents has Archive. Archived chats go under "Archived (N)" at the bottom, with Unarchive. Nothing is deleted.

## 2026-11-21: Round 5 live checks

- Tested 24 more audit fixes live (Grok on Low): 15 passed. Failed: "don't ask again" shows a secret, a key file is pushed, .git can't be read, @ list has no folders, failed PR hides GitHub's detail, /btw /autocompact /init /review missing, no Archive.
- Details: docs/live-tests/2026-11-21-audit-fixes.md (Round 5). Test PR #36 left open on the test repo.

## 2026-11-21: Delete fixes tested live

- Deployed (run 44862172185) and tested live in the browser, Grok on Low, all passed: a failed delete (server error or no connection) now shows "The chat was not removed" with the reason, and the chat stays as it was, card still waiting, no false "Stopped". A real delete while a card waits removes the chat for good.

## 2026-11-21: A failed delete says so, and stops nothing

- **The box "The chat was not removed" now always shows** when a delete fails: a refusal, a server error, no connection, or a sign-in check that broke on the way. It opens before the page redraws, so nothing can hide it.
- **A failed delete leaves the chat exactly as it was.** The server stopped a busy chat's job before the one check that can still refuse the delete (unpushed work that would not push), so a refused delete left the chat in Recents looking stopped ("Stopped", "not run"). The job is now stopped only once the delete will go through. The page changes nothing about the chat until the server says it is gone.

## 2026-11-21: A chat waiting on its card can be deleted

- **Delete works at any time now, like Claude Code.** Deleting a chat that was busy (working, or waiting on a permission card) was refused with "stop it first", and the page didn't show that. Now Delete stops the job first, the way Stop does, then deletes the chat as before (only that chat's records; its branch and pull request stay on GitHub). If a delete still fails, a box says why.

## 2026-11-21: Fixes from the live test

- **A. The Rewind list is no longer empty.** Each message's place was saved one step too early, on the "starting up" or "skills" line Coder's machine puts just before your message, and the list only takes places that are messages. Now the place is saved on the message itself when the job ends, and the page also finds the message just after such a line, so chats saved before the fix list their messages again. Checked /compact too: it clears the places of the messages it summarized on purpose (they are one summary now and can't be gone back to one by one); messages after it are listed as usual.
- **B. The "Co-authored-by:" line is on every commit.** The end-of-job save sent your GitHub name, but a push Coder made in the middle of the job (push_branch, or a pull request) didn't get it, and that commit then had only the Coder-Chat line. The job now gets it from the start too, so every push carries it (GitHub's private address, ID+login@users.noreply.github.com).
- **C. A mode picked before the first message stays.** Your first message now carries the mode the page shows, so the chat starts in it and the chip no longer goes back to Auto.
- **D. An unknown slash command is not sent twice.** The message box is now emptied on the page itself the moment a message goes out (and still gets the text back if sending fails).
- **E. Memory folder named after the repository.** Memory was already kept per repository (that is why it held facts from earlier chats, as Claude Code's project memory does), but the folder on Coder's machine was named after the chat. It is now named after the repository, the same way as where it is stored. Saved memory is kept exactly where it was and loads as before; nothing was deleted.
- **F. Plan files.** Checked: the plan file is already kept outside the repository (in Coder's own folder beside the memory, like Claude Code's ~/.claude/plans) and is found again after a restart. The file the test committed was notes/plan-test.txt, which the test's own message asked for, not the plan. A test now guards this.
- Tests: coder/test/live-fixes-1121.test.mjs, and old checks updated for the new code. Not deployed yet.

## 2026-11-21: Live test of the audit fixes

- Deployed (run 267) and tested live in the browser, Grok on Low: 11 passed, 2 failed, 2 not tested. Steps and results are saved in docs/live-tests/2026-11-21-audit-fixes.md so the same can be run in Claude Code and compared.
- Failed: the Rewind list can be empty (A), and no co-author line on Coder's commits (B). Seen once: a mode picked before the first message went back to Auto (C). Not fixed yet.

## 2026-11-20: Bigger Claude Code fixes, part 13

- **Coder's memory is now a folder of notes, like Claude Code's:** MEMORY.md is an index (one line per memory) and each memory sits in its own small file beside it, marked as being about you, your feedback, the project, or where to find things. Only the index loads when a chat starts; Coder opens a note when it needs it. The notes are kept per repository between chats, a note gets a "modified" time when Coder changes it, and Coder is told to skip what the code or git history already shows. Old memories load as before (as the index). Gloopy's notes are unchanged.
- **Already done before:** a job started from GitHub already neither sees nor changes the repository's memory (that now covers the new note files too), and after Rewind's "Summarize up to here" the chat's size was already counted fresh.
- Looks: nothing changes on the page.
- **Deploy's tests fixed (2 failed only on GitHub's machine):** a connector question that runs out of time now always says it timed out (the timer, not the clock, decides), and old setup layers are cleared even when the tests don't run as root; both checked as a non-root user, 10 times each.

## 2026-11-20: Bigger Claude Code fixes, part 12

- **/compact and /rewind wait for Coder instead of being refused:** sent while Coder works, /compact now waits in line (grey, "Runs when Coder is done", with ✕ to take it back) and runs by itself once the job ends, as Claude Code queues a command and runs it after the turn. It is never handed to the running job. If the chat is still too short to summarize, it leaves the line with that reason as a note. /rewind while Coder works shows a small grey line "Rewind opens when Coder finishes", and the Rewind list opens by itself when the job ends; a new message or Stop forgets it.
- **A message sent while Rewind or Undo is still working is no longer lost:** while a summary is made or files are put back, the chat is now held. The page greys out Send and shows "Rewinding…" or "Summarizing…"; a message typed then stays in the box with a short note, and Coder's server refuses to start it until the rewind is done. The rewind's end is written over the chat as it is then, and if a job somehow took the turn meanwhile, nothing is written over it. The hold always ends, also when something fails, and counts for nothing after five minutes.
- **Messages sent while Coder worked are in the Rewind list:** a message Coder read part-way through a job now appears in /rewind (and has the rewind button under it) with "No code restore" under it, as in Claude Code. Picking it offers Restore chat and the two Summarize choices only; to put the code back from that job, you rewind to the message that started it (Coder says so if asked).
- **You are named as co-author on Coder's commits:** each commit Coder makes for your chat (saves, Undo, Rewind, pushes) now ends with a "Co-authored-by:" line naming you with GitHub's private address for your account, so GitHub shows you on it, like Claude Code's cloud sessions. The author stays Coder's. A repository whose .claude settings turn attribution off, or set includeCoAuthoredBy to false, leaves the line out.
- **Already done before:** a Rewind or Undo that put back no file at all already said "Failed to restore the code: No files were restored" and kept the jobs so it can be tried again (part of an earlier batch); nothing more to do.
- **Needs your word: signed commits.** Claude Code's commits show "Verified" on GitHub because each one is signed with a key kept off the session's machine. Coder can do the same: a signing key you make and type in yourself as a Worker secret, Coder's machine asking the Worker to sign each commit, and you adding the matching public key to a GitHub account whose verified email is Coder's commit address. Shall I build it, and which GitHub account should hold the key?
- Looks: grey "Rewind opens when Coder finishes" / "Rewinding…" / "Summarizing…" lines at the end of the chat; "No code restore" under such messages in the Rewind list; Send greyed while a rewind works. Full test suite: 1625 of 1625 pass. Two code bugs found by the tests and fixed: the new grey Rewind line's style was not kept inside Coder's own page area (now it is), and a Stop that came before Grok's first answer saved a copy of Coder's instructions on the wrong kind of message, where it was never used (now left off). The other failing tests pinned the old wording of the code and were updated. Not deployed or merged; not yet tried live in the browser.

## 2026-11-20: Bigger Claude Code fixes, part 11

- **Two messages at the same instant no longer lose an answer:** if two different messages reached an idle chat a fraction of a second apart, the second could undo the first's start. Now the chat is marked as busy only if nobody else marked it first; the later message then waits in the queue, as any message sent while Coder works does (Claude Code: "the message queues until Claude reads it"). A start that fails also puts the chat back only if it was still its own. Nothing changes on the page.
- **A working folder added while Coder works counts at once:** adding a folder under Working folders while a chat of that repository is running now tells that chat straight away, and Coder can use the folder from its next step (like Claude Code's /add-dir mid-answer), instead of only from the next message. A folder that isn't there gets the usual "not used" note, once. Removing a folder mid-job still waits for the next message (Claude Code only describes adding).
- **Not done yet, needs your word:** (1) Code review's on/off switches: today, if someone turns on automatic review for a repository and you later remove them, reviews keep running on your Grok key and only they can switch them off. Claude Code puts every repository's review switch in one list the organization owner controls, with an off switch for everything. Shall I do it that way, or simply stop a removed person's reviews automatically? (2) Deleting a chat whose disk became its environment's saved setup copy leaves copies of that chat's files on Fly.io for up to two weeks. Claude Code deletes a session's data when you delete it. Shall deleting the chat delete those copies too (the next new chat in that environment then runs the setup again, so it starts slower once)?
- **Left for its own batch:** very long chats keep all their steps in one file, which the Worker reads whole to open, start and save a chat. Claude Code stores steps as small parts added one after another. Changing this touches about twenty places, some shared with Gloopy's chat, so it gets a batch of its own.

## 2026-11-20: Bigger Claude Code fixes, part 10

- **The setup script's help says sudo works:** the Environment window used to say only plain `apt-get install` lines run as admin and "other sudo commands don't work". On today's machines the whole script runs as admin, like Claude Code's, so the help now says: "The script runs as admin on Ubuntu 24.04, so apt-get install -y jq, sudo and other admin commands work on any line." (Coder itself already accepted such scripts on admin machines; a test now pins that.)
- **Disconnect GitHub button:** the Repositories screen (sidebar → Repositories) now has a "Disconnect GitHub" button under "Signed in as". It asks first, saying, like Claude Code, that Coder forgets its copy of your sign-in so chats lose GitHub access until you connect again, and that the sign-in itself stays valid on GitHub until you remove Coder under GitHub's Settings > Applications > Authorized GitHub Apps. After Yes, the page goes back to "Connect your GitHub".
- **The Rewind list says what each message changed:** under each message in /rewind there is now a small grey line, like Claude Code's: "2 files changed", "No code changes", or "Code changes unknown" (for older jobs from before Coder kept that list).
- **Code review reads its instructions more safely:** which copy of a repository's REVIEW.md a review follows now depends on branch protection, the way Claude Code decides it. Unprotected repositories get only the main instructions file; a branch someone could push to freely can no longer quietly change what a review reports; when protection can't be checked, the review runs without REVIEW.md and says so on its check. Very long instruction files with too many links are skipped, and a skill's file is used without its header.
- **Waiting for your answer: a spending limit for code review.** Claude Code lets you set a monthly spending limit for automatic code reviews, skips reviews with a note on the pull request once it is reached, and shows what reviews cost this month. Shall I add the same to Coder, and what monthly limit should it start with (or none until you set one)?
- Looks: a "Disconnect GitHub" button on the Repositories screen with its are-you-sure box; a grey line under each message in the Rewind list; new help text in Environment → Setup script. Full test suite passes apart from older tests that already failed before (IN4, IN9, CD132) and one Gloopy test that passes on its own. Not deployed or merged; not yet tried live in the browser.

## 2026-11-20: Bigger Claude Code fixes, part 9

- **A step waiting for your Yes no longer says "Ran":** while a permission card waits, its step now reads "Run npm test · waiting for you" (or "Write", "Edit", "Fetch" …) instead of "Ran …", and it stands on its own row, so "Ran 2 commands" counts only commands that really ran. A step you refused reads "Run … ✕ refused" too. Claude Code fixed the same thing but does not say its exact words, so tell me if you'd like different ones.
- **The chat stays where you scrolled:** while Coder works, a new step used to pull you to the bottom, and other redraws threw you back to the top. Now, like Claude Code, the chat (and the See changes panel) stays where you left it; only if you are already at the bottom does it follow new steps. Sending a message still takes you to the bottom.
- **Sending again after a failed send can't run your message twice:** if a send failed (connection lost, server trouble) and you press Send again with the same message, it now carries the same id, so Coder's server knows it is the same message and starts it once, as Claude Code's cloud sessions do. If the connection dropped, the page also looks at the chat once in case the message did start.
- **Long chats draw faster:** a long chat now draws only its newest steps (about the last 400), with a small round "Show earlier messages (N hidden)" button at the top for the rest, so each redraw no longer grows with the whole chat. Claude Code's full-screen view only draws what is on screen the same way. This is a first step: the page still redraws the drawn part on each update; caching finished turns would be a bigger follow-up.
- **The @ file list refreshes:** a failed load of the file list is no longer kept as an empty list (the next @ asks again), the list is fetched again in the background when a job ends (so files Coder just made show up), and again when it is over a minute old. The server now says when GitHub could not list the files instead of answering with an empty list.
- Looks: the only new thing on the page is the "Show earlier messages" button above a long chat; waiting steps now read "Run …". Full test suite passes, apart from three older tests (IN4, IN9, CD132) that already failed before. Not deployed or merged; not yet tried live in the browser.

## 2026-11-20: Bigger Claude Code fixes, part 8

- **A command you approve after the machine restarted no longer runs in the wrong folder:** if Coder had moved into a folder (say `sub`), asked you about a command there, and the machine restarted before you said Yes, the command used to run in the project's top folder instead. Now, like Claude Code, it runs in the folder it was asked in, and if that folder is gone it is not run at all; Coder is told why and can ask again.
- **A deploy no longer makes every chat run its setup script again:** the setup's "already ran" notes used to sit on the machine's system disk, which a deploy replaces, so every old chat ran its setup again at its next message. They now sit next to what the setup installed on the chat's own disk, so they last exactly as long as the installed tools: same tools after a deploy, no re-run (Claude Code's "wake with files kept"); new tools or a new disk, it runs again (Claude Code's "rebuilt machine"). One last re-run per chat can still happen right after this change is deployed, because the old notes were already on the replaced disk.
- **A setup script can no longer hide a chat's own unsaved files:** when the setup ran in a chat that already had new, unsaved files, those files were marked as "made by the setup" and left out of every save, push and pull request. Now Coder notes which new files were already there before the setup runs and leaves out only what the setup itself made.
- **Waiting for your answer: named answer styles.** Claude Code lets you pick a ready-made answer style (Concise, Explanatory, Learning or Proactive) with `/output-style`, and a repository can add its own styles. Coder only remembers styles you ask for in words ("always keep it short"). Should Coder add the ready-made styles and `/output-style`, and follow a repository's own style files, while keeping your saved styles?
- **Waiting for your answer: desktop app updates.** Claude's desktop app updates itself. Making Coder's do the same needs a newer Electron and an update library (a big download), and on Mac it only works if the app is signed with an Apple Developer account ($99 a year). Do you want that, or Windows-only self-updates with a "new version available" link on Mac for now?
- No change to how the page looks. Full test suite passes, apart from the two older stop tests (IN4, IN9) that already failed before. Not deployed or merged; not yet tried live in the browser.

## 2026-11-20: Bigger Claude Code fixes, part 7

- **A repository can change or hide Coder's credit line:** like Claude Code, a repository's `.claude/settings.json` can now say `"attribution": false` (no "Coder-Chat" line on commits and no "Made with Coder" line on pull requests), give its own commit or pull-request text, or keep the lines but leave out the chat link. The older `includeCoAuthoredBy: false` works too. With none of these set, nothing changes: your chat link stays on, as you chose.
- **Instruction files can pull in other files:** a CODER.md (or AGENTS.md, or a rules file) that says `@AGENTS.md` or `@docs/guide.md` now loads that file too, as Claude Code does: paths count from the file's own folder, up to four steps deep, each file once, never from outside the project, and an `@` inside code is left alone.
- **Instruction files your rules forbid are no longer given to Grok:** if a "do not read" rule covers an instruction file, Coder now leaves it out and says so in the chat ("Instruction file not loaded (a Read deny rule covers it)"), as Claude Code does.
- **A repository's language and effort cap:** a repository's settings file can now set `language` (Coder always answers in it) and `maxEffortLevel` (a higher effort is lowered to the cap, and the chat says so). These cost nothing extra.
- **Waiting for your answer:** Claude Code also lets a project's settings file set the *starting* effort (`effortLevel`). That could make a project run Grok above your Low default, which costs more. Should Coder copy that one too, or keep only the language and the cap?
- **Switching a running job's network to Full:** already fixed in an earlier pass; nothing new needed.
- No change to how the page looks. Full test suite passes, apart from the two older stop tests (IN4, IN9) that already failed before. Not deployed or merged; not yet tried live in the browser.

## 2026-11-20: Bigger Claude Code fixes, part 6

- **Undo works after a failed push:** if Coder's push to GitHub failed but its commit was already made (and a later push sent it), the job could not be undone, rewound or turned into a pull request, because Coder only remembered commits from pushes that worked. Now the commit is remembered as soon as it is made, as Claude Code's checkpoints are, and marked "not on GitHub yet" until a push sends it.
- **A crash no longer wipes the chat:** if Coder's own program hit an unexpected error in the middle of a job, the chat's memory of the conversation was replaced with nothing. Now the conversation is kept as far as it got (any half-finished step is marked as stopped), the chat shows "Coder stopped because of an unexpected error", Coder is told about it next time, and the work is committed as "Coder: work in progress (job stopped by an error)" instead of the raw error text. (Grok's usage for such a crashed job is still not counted; small, left for later.)
- **A repository's settings change applies mid-job:** when a job changes the repository's `.claude/settings.json` variables, the next command already gets the new values, as in Claude Code (your own variables still win, and a removed variable stays until the next message). Command settings that come from them, like timeouts and output size, update too.
- **File-change hooks run as the file changes:** a FileChanged hook now runs within about a second of the watched file changing while Coder works (even in the middle of a long command), instead of waiting for Coder's next step. Changes made while no job runs still run the hook with the next message.
- **Waiting for your answer:** Claude Code can use "helper" definitions a project keeps in its `.claude/agents` folder (like a "code reviewer" helper). Coder can't, because Coder's own chats don't have helpers yet (only Gloopy has them). Do you want Coder to get helpers first and then load these files, and should it read them from `.claude/agents` like Claude Code (or from a `.coder` folder)?
- No change to how the page looks. Full test suite passes, apart from the two older stop tests (IN4, IN9) that already failed before. Not deployed or merged; not yet tried live in the browser.

## 2026-11-20: Bigger Claude Code fixes, part 5

- **A slow security pattern can't freeze the chat:** already fixed in an earlier pass (a repository's own security rule that looks like it could run forever is skipped, as Claude Code does). Nothing new needed.
- **File rules now see a rarer way of writing files:** Coder's commands run in zsh, which has a few extra ways to write to a file. Coder's permission check now reads them the same way zsh does, so your deny rules, the protected-file question and the outside-the-project question all apply to them too.
- **A full disk can't empty a file:** when Coder writes or edits a file, it now saves the new text to a temporary file next to it and swaps it in only once it is complete, keeping the file's permissions. Where that swap isn't possible, it keeps the old text and puts it back if the save fails. So a file is never left empty or half-written if the disk fills, as in Claude Code.
- **Waiting for your answer:** (1) Git LFS: repositories that keep big files in Git LFS get small placeholder files in Coder. Should Coder fetch the real files the way Claude Code does, even though that downloading counts against the repository owner's GitHub LFS allowance? (2) Environment variables: when you change one, Coder uses it from the chat's very next message; Claude Code keeps the old value until the chat's machine sleeps and wakes. Copy Claude Code, or keep Coder's quicker way?
- Not deployed or merged; not yet tried live in the browser.

## 2026-11-20: Bigger Claude Code fixes, part 4

- **Hook rules last for one chat:** when a repository's own hook approves a command and adds an "allow" rule, that rule now lasts only for the chat it was made in, as in Claude Code's cloud. Before, it was saved into your lasting rules for that repository. "Always allow" that you pick yourself on a card is still saved as before.
- **Coder sees your files as they are:** text that only looks like a key (for example `pk_live_...` or a `Bearer ...` line) used to reach Grok as "[hidden]", so a file Coder rewrote whole could end up with "[hidden]" written into it. Now Grok gets what its tools give back, as Claude gets it in Claude Code, and the hiding happens only in what the chat shows you. In a change shown under a step, a line where only hidden text changed now shows once, marked "(hidden text changed)". To keep a real secret file away from Coder, add a rule such as `Read(./.env)`; the docs page now says so. Note: Grok (xAI) now sees key-shaped text in the files it reads.
- **PowerShell safety:** a PowerShell command that defines its own function under the name of a built-in command is now refused, with a note asking Coder to pick another name, as Claude Code does. (Only matters when PowerShell is switched on.)
- **Search safety:** a small timing gap in searches that respect your Read deny rules was closed the way Claude Code closes it; a search caught in it is refused and can simply be retried.
- **Repository security rules written for Python:** a repository's security-check rules are written as Python patterns. Coder now reads them the Python way (flags like `(?i)` and `(?m)`, named groups, start and end markers), and a rule it still cannot read is named in the chat instead of being skipped silently.
- Full test suite passes, apart from two older tests about stopping Grok mid-answer (IN4, IN9) that already failed before these changes. Not deployed or merged; not yet tried live in the browser.

## 2026-11-20: Bigger Claude Code fixes, part 3

- **Old chats keep their instructions after a deploy:** like Claude Code, a chat now remembers the instructions it started with and keeps using them after a deploy changes Coder's instructions. The new instructions take effect after the chat's next summary (or in a new chat). This keeps Grok's cache working for old chats. The saved copy is never sent to Grok.
- **Help page wording fixed:** the docs page no longer says Auto's second AI checks "each step". It now says it checks commands, web fetches and web searches; file changes, and steps your own rules or hooks allow, skip it.
- **Waiting for your answer:** AI-made chat titles (one small extra Grok call per new chat), removing the 60-step / 45-minute cap per message, and having the checker also look at file changes in Auto (one small Grok call per file change) all cost money, so they are not done yet.
- **Not done yet:** putting back files git ignores (like .env.local) with Restore code and Undo. It touches four parts of Undo/Rewind and is left for its own pass.

## 2026-11-20: Bigger Claude Code fixes, part 2

- **A picture the AI refuses no longer breaks the chat:** if Grok refuses a picture (too big, for example), Coder now removes that picture, shows "API Error: an image in the conversation could not be processed and was removed.", and carries on. Before, the picture stayed in the chat and every later message failed. If the resend is refused too, the turn stops as before.
- **Repository skills:** Coder now reads a repository's skills (.claude/skills/<name>/SKILL.md and .claude/commands/*.md), as Claude Code does. Coder is told each skill's name and description and loads one when the task fits (a "Skill" step in the chat). You can run one yourself by typing /skill-name; once Coder has answered a message in that chat, the repository's skills also show in the / menu under Coder's own commands. Skill(name) rules in your permission rules can deny a skill or ask first. The extra front-matter options (allowed tools, separate helper, hooks, paths) are not read yet.
- **Push and pull request follow your rules:** Coder's own Push and pull request steps (and its push before it answers) now count as `git push` and `gh pr create`, so a Bash(git push *) or Bash(gh pr create *) rule that denies or asks now applies, and in Auto mode the safety checker looks at the push first (so "don't push" in the chat is respected). With no rule, a push to the chat's own branch still goes without a card, as in Claude Code's cloud sessions.
- **Already done earlier, nothing to change:** a repository set to start in Plan mode while Auto is off, and long unusual commands going straight to their card.
- Full test suite passes. Not deployed or merged; not yet tried live in the browser.

## 2026-11-20: Bigger Claude Code fixes, part 1

- **Chat named after its plan:** when you approve Coder's plan, a chat you have not named yourself now takes the plan's title (its first real heading, or its first line), as Claude Code does. No extra AI call. A chat you, a hook or Coder renamed keeps its name. The chat shows "Renamed chat ... after its approved plan".
- **Approval cards show everything:** a command or file change on an approval card used to stop at 40 lines. Now the card gets all of it (up to 2,000 lines). It shows the first 40, then a "Show all N lines" button opens the rest in the same scrolling box. If something is still too long to show, the card says so and offers only a one-time Yes, with no "don't ask again", as Claude Code does.
- **Hooks can add or remove working folders:** a PermissionRequest hook that approves something can now also add or remove working folders for the rest of that job (Claude Code's addDirectories / removeDirectories). Coder checks each folder the same way it checks your saved extra folders, never removes the project folder, and says what changed in the chat.
- **"Don't ask again" rules are saved straight away:** a rule you take on a card is now stored when you take it, not only when the job ends. If it cannot be stored, the chat says "That rule could not be saved, so Coder will ask again next time." A job cut off mid-way still stores its rules.
- **Waiting for you:** Claude Code lets an "agent" hook (a helper AI that checks Coder's work) run commands such as the tests; Coder's can only read and search. Shall Coder's helper run commands too, under the same safety rules and sandbox as Coder's own, refusing anything that would need your approval?
- Full test suite passes. Not deployed or merged; not yet tried live in the browser.

## 2026-11-20: Claude Code fixes, batch 26

- **Repository settings:** a repository's own .claude/settings.json can now set four more things, as Claude Code allows: loading instructions from extra working folders, how many times Coder retries a failed call to Grok, and the safety option that strips credentials from commands (with its script limits). A repository can only turn that safety option on, never off. Tests: batch26.test.mjs.
- **Not done this batch (each needs a bigger piece of work, or your choice):** keeping the chat when Coder's loop crashes, applying changed repository variables mid-job, the switches that turn instruction files and memory off, watching files for FileChanged hooks right away, repository attribution settings for commits and pull requests, a warning line when the chat's backup saves keep failing, withholding instruction files a Read deny rule covers, @file imports in instruction files, and the ready-made answer styles (needs your yes).

## 2026-11-20: Claude Code fixes, batch 11

- **PowerShell printing commands:** Write-Output, Write-Host, echo and similar no longer ask in Accept edits or Plan just because the text has an apostrophe; only commands that take file paths are checked that way, as in Claude Code. Test added.
- **Search:** a pattern with a line break (without the multi-line switch) now says the search program refused it, instead of "no files found". Matching lines and counts now come back sorted by file path, so asking for the next page never repeats or skips results. Tests added.
- **Network lists:** "*.example.com" now means every subdomain only, not example.com itself, on every list (allowed, blocked, a command's own list, saved keys), as Claude Code reads it. A command's own list now accepts a bracketed IPv6 address such as "[::1]". Tests added.
- **Environment variables box:** an empty value ("A=") no longer swallows the next line, and a paste of more than 50 variables is now refused with the usual message instead of being cut silently. Test added.
- **Admin sandbox:** when its layer on the kept disk cannot be made, the real reason is shown, and a failed start is tried again at the next message, so "send another message to try again" is true. Test added.
- **Already done earlier:** skipping risky-looking security-rule patterns.
- **Left for another sitting:** the real reason when the sealed network room fails, GitHub source archives through a command's own host list, a second check of the search's hidden folders just before it starts, and reading security rules written for Python's patterns (each needs a bigger change).
- Full test suite passes. Not deployed or merged; not yet tried live in the browser.

## 2026-11-20: Claude Code fixes, batch 4

- **New switch, CODER_DISABLE_FILE_MENTIONS:** set it to 1 in a chat's environment and files you @-mention are no longer read into your message; Coder gets just their names with a note to read them itself, so your "before a tool runs" hooks see those reads (Claude Code's CLAUDE_CODE_DISABLE_FILE_MENTIONS). A repository's own settings cannot turn it on. Test added.
- **Already done earlier, nothing to change:** clearer AI error wording, the "summary failed" reason, Plan start with Auto off, and the long-command shortcut.
- **Left for another sitting (bigger changes to hooks and safety checks):** repeated background start-of-chat hook text, a chat-wide limit on AI-run hooks, the safety checker for protected files in Auto, Stop hooks running twice when Coder pushes, and the checker reading the full project instructions.
- Full test suite passes. Not deployed or merged; not yet tried live in the browser.

## 2026-11-19: Claude Code fixes, batch 30

- One of the ten audit items in this batch fixed, with a test; nine left (below). Gloopy, connectors and MCP were not touched. Not deployed or merged, so not yet tried live in the browser.
- **Rewind's Summarize follows the "summaries off" switch:** when a chat's environment sets DISABLE_COMPACT, the Rewind box no longer offers "Summarize from here" or "Summarize up to here", and the server refuses them too, as Claude Code does. (The rest of that item, making Rewind's summary on the chat's machine with /compact's own prompt, is left for later.)
- **Need your choice first:** repeating prompts on a timer (/loop), /goal, workflows of many helpers, agent teams, a repository's own helper definitions, and Git LFS files (each costs Grok calls, needs helpers first, or uses your GitHub LFS allowance). **Left for their own batches (bigger changes):** messages sent while Coder works missing from Rewind, a repository's skills, and the missing hook events with softer warnings for unknown ones.

## 2026-11-19: Claude Code fixes, batch 29

- One of the ten audit items in this batch fixed, with a test; nine left (below). Gloopy, connectors and MCP were not touched. Not deployed or merged, so not yet tried live in the browser.
- **Hooks are told the chat's own name:** when you rename a chat (or a hook or Coder renames it), hooks that run when a job starts or a message is sent now get that name as `session_title`, as in Claude Code, so a hook that names chats can avoid overwriting yours. The automatic name from the first message is not passed.
- **Left for you to look at (screens you design):** archiving chats, a chat with no repository, the pull request's state on its link, a Memory screen with an off switch, and a /usage running total. **Left for their own batches (bigger machine/server changes):** a message sent just before closing the tab that never starts, an old question card coming back, a picture lost when the machine stops, and the server's last-resort summary skipping summary hooks.

## 2026-11-19: Claude Code fixes, batch 28

- Three of the ten audit items in this batch fixed (two of them the same problem), each with a test; seven left (below). Gloopy, connectors and MCP were not touched. Not deployed or merged, so none of it has been tried live in the browser yet.
- **Auto-fix no longer loses review comments:** when several review comments or failed checks arrive while Coder is busy in that chat, each one now waits and is handed to Coder once the chat is free (for up to 2 hours), instead of only the first being used and the rest thrown away. As in Claude Code, every event reaches Coder. They still never join a turn that is already running (your choice of 2026-11-09).
- **Code review's messages on GitHub, Claude Code's way:** where code review is off, `@coder review` now gets no reply at all; someone without write access gets Claude Code's exact tip, but not on their own pull request; findings that can't sit on a line go under an "Additional findings" heading.
- **Left for you to decide:** a daily/monthly cap on Grok spending; a monthly limit and usage page for code review; who controls code review once someone is removed; deleting a chat's saved setup copies when the chat is deleted. Also left: which branch's REVIEW.md to trust (needs a check of the GitHub app's permissions), a working folder added mid-job counting at once (a bigger machine-side change, for its own batch), and two messages sent to one chat at the same instant (the fix runs through code Gloopy shares, which this batch may not touch).

## 2026-11-19: Claude Code fixes, batch 27

- Five of the nine audit items in this batch fixed (one in part), each with a test; four left (below). Gloopy, connectors and MCP were not touched. Not deployed or merged, so none of it has been tried live in the browser yet.
- **A message stays with its own chat:** if you send a message in one chat and switch to another before the answer comes back, the other chat is no longer changed by it, and Enter there now sends to that chat. If the message fails, it goes back into its own chat's box, with the error shown when you open that chat again. (Claude Code never sends typed text to the wrong conversation.)
- **An open chat notices work started elsewhere:** while a chat is open and idle and the tab is visible, the page takes a light look every 20 seconds (and at once when you come back to the tab), so an @coder job from GitHub, an auto-fix or a message from your phone shows without a click. Not in Gloopy's tab.
- **@coder's GitHub comment follows the work:** while a job from GitHub runs, its "On it" comment now shows Coder's checklist (or its last 8 steps' names), updated only when it changes, at most once a minute. No command output ever goes to GitHub. The final answer still replaces it at the end.
- **GitHub login renewal (in part):** two requests renewing your GitHub login at the same moment now renew it once and share the result, and a renewal that fails for a moment keeps using the old login while it still works, instead of asking you to connect GitHub again. Still to do: a "try again in a minute" message in place of "connect GitHub" when GitHub's service is down and the old login has run out.
- **Setup script editor:** the setup script box in environment settings now has line numbers and Bash colours (comments, quotes, variables, keywords, commands), like Claude Code's. Copy and Choose file stay.
- **Left for you or for later:** /init, /review and /security-review (waiting on your answer); pushing to other branches (waiting on your answer); /btw side questions (each one would be a new Grok call, so it needs your OK); the desktop app updating itself (Mac needs the paid Apple certificate first, and it means moving to a newer Electron); /clear (a bigger change across the page, Worker and machine, left for its own batch).

## 2026-11-19: Claude Code fixes, batch 25

- Three of the ten audit items in this batch fixed (one of them in part), each with a test; seven left (below). Gloopy, connectors and MCP were not touched. Not deployed or merged, so none of it has been tried live in the browser yet.
- **Reading big files in parts:** Coder can now read a piece of a text file over 20 MB when it names where to start and how many lines, as Claude Code does; only that piece is held in memory. Reading such a file whole is still refused.
- **Rules in subfolders:** a subfolder's own `.coder/rules` files now load once Coder reads or changes a file in that subfolder (a rule with `paths:` only for the files it names), like Claude Code's `.claude/rules` in subfolders.
- **PowerShell deletes (in part):** short settings such as `-rf` or `-r -fo` no longer hide what a PowerShell delete is aimed at, so the checks for system folders, home and wildcards apply, and a file command whose target can't be seen now asks. A safety tightening. Still to do: the same checks for the Linux `rm` program run from PowerShell, and the protected-folder question for PowerShell deletes.
- **Left for later (too big for this batch):** an activity log of what each chat's machine reached; Coder's own shell reader handling more command shapes without the "could not be checked" card; asking (instead of refusing) when a file tool reaches outside the project; page titles in web search results; keeping Undo working when a push fails; finding subfolder instruction files on demand without the count limits.
- **Needs you:** checking websites against a list of dangerous sites before Coder opens them needs a list service of your own (for example Google Safe Browsing, with a key you sign up for). Want one, and which?

## 2026-11-19: Claude Code fixes, batch 24

- Four of the ten audit items in this batch fixed, each with a test; six left (below). Gloopy, connectors and MCP were not touched. Not deployed or merged, so none of it has been tried live in the browser yet.
- **Very long commands:** a command whose variables grow into a huge amount of text is now refused with Claude Code's own message (use shorter values or a file), instead of tying up Coder's machine. A safety tightening.
- **Rules with many stars:** your permission rules with lots of `*` are now matched in one quick pass, so an odd rule can no longer freeze a chat's machine on a long command. A safety tightening.
- **Hook answers checked:** if a hook answers in JSON with a wrong field (for example "continue": "no" instead of true or false), Coder now shows a "Hook JSON output validation failed" notice and uses none of that answer, as Claude Code does. A hook set to block on failure blocks.
- **Auto mode stops show as stopped:** when Auto mode's second AI gives no answer ten times in a row and Coder stops, the chat is now marked as stopped (a small red "!" in the chat list), and the desktop notification says "Coder stopped" instead of "Coder finished". Sending a new message works as before. (Screenshot still to show you.)
- **Need your choice:** the 60-step / 45-minute cap per message (removing it removes a cost cap); whether Auto's second AI should also check file changes or only the help page wording be fixed; a rate limit on a chat's internet requests; and letting Grok see key-looking text inside files it reads (today it sees "[hidden]", which can end up written back into your files).
- **Left for later:** bringing back git-ignored files on Restore code / Undo, and keeping an old chat on its original instructions after a deploy. Both are bigger changes across the machine and the Worker.

## 2026-11-19: Claude Code fixes, batch 23

- Two of the ten audit items in this batch fixed, each with a test; eight left for later (below). Gloopy, connectors and MCP were not touched. Not deployed or merged, so none of it has been tried live in the browser yet.
- **Message checks:** your "check my message" hooks (UserPromptSubmit) now also run on a message you send while Coder is still working, as in Claude Code. A hook can block it (the chat says so) or add notes to it.
- **Saving to GitHub:** new files that usually hold passwords or keys (such as .env or private key files) are now left out when Coder saves the chat's work, and Coder is told not to leave them in the project. Example files like .env.example are still saved, and a file the repository already keeps is still saved. A safety tightening.
- **Left for later:** sending files to you from Coder's chat, a /context window, a /debug log for hooks, letting agent hooks run commands (needs your yes), hooks that add or remove working folders, full approval cards with no 40-line cut, dropping a picture Grok refuses, and making Coder's own push and pull-request steps follow your rules and Auto's checker. These are bigger changes, and the page ones need screenshots for you first.

## 2026-11-19: Claude Code fixes, batch 22

- Five of the ten audit items in this batch fixed, each with a test; five left for later (below). Gloopy, connectors and MCP were not touched. Not deployed or merged, so none of it has been tried live in the browser yet.
- **Saved permission rules:** when a chat finishes, the "always allow" rules it reports are now only added. They can no longer remove your "never" or "ask" rules, so a Never rule always wins, as in Claude Code. Moving a rule yourself in the rules list still works.
- **Auto-fix** now refuses a pull request whose branch is the repository's main (default) branch, with Claude Code's words: "cannot run on the default branch".
- **Memory between chats:** a job started from GitHub (an @coder comment or auto-fix) no longer reads or changes the repository's memory, a safety tightening.
- **Rewind and Undo:** when no file at all could be put back (every one skipped), the note now says "Failed to restore the code: No files were restored", and the later jobs are kept so you can try again.
- **Context count after "Summarize up to here":** the messages kept after a summary no longer carry their old size, so the chat is counted at its new, smaller size.
- **Left for later:** a waiting message lost in a rare race when a job ends; a mode pick made while a message is starting being undone; two chats on one repository overwriting each other's memory notes; folders in the @ list; and a /autocompact command. These need bigger changes (and page screenshots for the last two).

## 2026-11-19: Claude Code fixes, batch 21

- Eight of the ten audit items in this batch fixed, each with a test; two skipped (below). Gloopy, connectors and MCP were not touched. Not deployed or merged, so none of it has been tried live in the browser yet.
- **Code review:** a review whose AI never answered now ends as "Code review failed" (or "Code review timed out"), never "found no issues", and the next push or `@coder review` reviews again. If one AI pass fails but another answers, its findings are still posted. A finished review always shows its check on the pull request, even if GitHub refused the earlier tries to create it.
- **A failed push at a job's end** (or an ended GitHub connection) now leaves the chat counting the work that is only on Coder's machine, so the Push button, the background push and Delete's warning all apply, instead of the work being quietly forgotten.
- **A machine that restarts during a job** frees the chat at once, instead of showing "Setting up a cloud container" for up to 8 minutes.
- **After a job is lost**, messages waiting in line now go out next (ones Coder had already read are not sent again), and on Fly.io Coder and you are told the job's file changes are still in the folder and will be saved with the next job, instead of "gone".
- **Stop pressed while a message is still starting** (for example from another tab) now just cancels that message: the earlier message is no longer repeated, and Coder is not told a finished job was cut off.
- **/compact and Rewind's Summarize** keep your focus words whole, as typed (was: squeezed to one line and cut at 300 characters).
- Skipped, needing your design call on the page: queuing `/compact` and `/rewind` sent while Coder works (needs a new "Rewind opens when Coder finishes" line), and holding the message box while Undo or Rewind is working (refuse or queue, plus a new "Rewinding..." line).

## 2026-11-19: Claude Code fixes, batch 20

- All ten audit items in this batch fixed, each with a test (one only in part, below). Gloopy, connectors and MCP were not touched. Not deployed or merged, so none of it has been tried live in the browser yet.
- **@coder on GitHub** now posts the answer to the request that started it, never the answer to a later message in the same chat. A job whose own turn has ended is answered even while the chat's next turn runs.
- **If GitHub fails once** while Coder posts its @coder answer, the answer is kept and posted the next minute (until the job's 2-hour limit), instead of the "On it" comment staying forever.
- **Grok's "wait" and "don't retry" signals** now reach Coder's machine: it waits as long as asked, gives up at once when told not to retry or to wait more than a minute, and Coder's own permanent refusals (such as no AI key on the server) are no longer retried for minutes.
- **Code review, like Claude Code's:**
  - **Re-run** on the "Coder Review" check on GitHub now starts a whole review (never for a fork, and only for someone with write access).
  - A review cut off midway runs once more, and its check says so in Claude Code's words; if it is cut off again, the check ends as "Code review failed" and says to comment `@coder review`. A review that hits an error also ends as "Code review failed" (was "could not finish").
  - If Coder's GitHub app cannot sign in for a review, it is tried again the next minute, then ends as "Code review failed", instead of staying "queued" forever.
  - Changed files GitHub gives no diff for (pictures, very large files) are no longer downloaded, and other files are read only up to 512 KB.
  - Findings GitHub refused as line comments now get marks on their lines in "Files changed".
  - A finding whose thread you resolved on GitHub is cleared: no longer counted, listed or replied to, and an empty push then gets a fresh review.
  - `@coder review stop` also cancels a review a push lined up that has not started yet, and closes its check saying why.
  - A bot's `@coder review` comment gets a short tip saying who can ask for a review. The "no new changes" check now carries the counts line for scripts.
  - Partly done: the tips on pull requests can now be turned off per repository on Coder's server (`tips: false`), but the tick box on the Repositories screen is not added yet, since the page's design is yours to direct.

## 2026-11-19: Claude Code fixes, batch 19

- All ten audit items in this batch fixed, each with a test. Gloopy, connectors and MCP were not touched. Not deployed or merged.
- **@coder on GitHub** is now also heard in a review's summary and in a new issue's title or text, as Claude Code's GitHub app is. A name like @coder-bot no longer counts as @coder. If the GitHub App does not send "Issues" and "Pull request review" events yet, tick them in its settings (coder/README.md says where).
- **Who may start @coder on GitHub** is checked more carefully: GitHub is asked each time whether the person who wrote it can change the repository, the same check Claude Code makes.
- **A pull request GitHub would not open** now says GitHub's own reason (for example "No commits between main and coder/x") and gives a link to open it on GitHub, in the chat, to Coder, and on the Create PR button.
- **The repository list** now shows all your repositories, not only the first 100 per account (up to 2,000). If some could not be listed it says so; if your company's GitHub single sign-on hides some, it says so with a "Connect GitHub again" button.
- **Phone notifications** now hide your saved passwords and keys the same way the saved chat does.
- **When Coder's machine stops in the middle of a step**, Coder now keeps that round and is told which step was cut off, with "outcome unknown", so it checks before running it again (Claude Code does the same).
- **Environment window:** a refused Archive now shows why inside the window, instead of nothing.
- **A new approval card** no longer takes the keyboard while you are typing somewhere else (the Rename box, a comment, a settings window), so a number you type there cannot answer the card by accident. With nothing being typed, the card still takes the keyboard as before.

## 2026-11-19: Claude Code fixes, batch 18

- Three of the ten audit items in this batch fixed, each with a test; one was already fixed in batch 17 (the "No newline" line count); five skipped. Skipped: keeping your scroll place while Coder works, and refreshing the @ file list, need a real-browser test harness and are left for their own batch; sending the same unchanged message after a failed send with the same id is pinned by a Gloopy test, which this batch was told not to touch; a Disconnect GitHub button and file counts in the Rewind list are new pieces of the page, which you direct; whether Coder may propose any sudo line in a setup script changes one of its safety checks, so it is your call. Gloopy, connectors and MCP were not touched. Not deployed or merged yet, so none of it has been tried live in the browser.
- **An answer with very many small tables** no longer stops the chat from being drawn; a table over 200 rows shows the first 200 and "… N more rows", as Claude Code does. A message that still cannot be formatted shows as plain text, and the page no longer retries every 150 ms when drawing fails.
- **See changes, Compare against:** picking two branches quickly no longer shows the first branch's changes under the second one's name.
- **See changes, Compare against:** if the branch list fails to load once, it is asked for again the next time you open See changes, instead of only offering the base branch.

## 2026-11-19: Claude Code fixes, batch 17

- Nine of the ten audit items in this batch fixed, each with a test; one skipped: what a step waiting for your answer should say instead of "Ran" or "Wrote" is your choice of words, as Claude Code's exact words are not written down. Gloopy, connectors and MCP were not touched. Not deployed or merged yet, so none of it has been tried live in the browser.
- **Your typed message stays with its own chat**, even if you switch chats while one is still loading or fails to open.
- **A message sent just as Coder finishes** no longer says "not sent" when it did go out.
- **Text typed on the landing page** is now waiting in the box right after you sign in, not later.
- **When a message cannot go out** the red line says "Connection lost" or "Server error", as Claude Code does, and that your message is back in the box.
- **A picture that cannot be opened** now says so and suggests re-saving it as PNG or JPEG, instead of "too big".
- **See changes:** the "No newline at end of file" line is no longer counted, so a comment on a line after it carries the right line number.
- **/ commands:** /undo and /checkpoint open Rewind, /allowed-tools opens the mode menu, a word inside a name matches, and "No commands match" shows when nothing does.
- **A step cut off when the chat's machine stopped** now says "no result was recorded", stands on its own row, and opens to show what it was going to run.
- **Initialized session ›** now shows what the setup script printed, in a small scrolling box under "Ran setup script".

## 2026-11-19: Claude Code fixes, batch 16

- Six of the ten audit items in this batch fixed, each with a test; four skipped. Three wait for your word: reading only the first 200 lines of the memory file, whether a repository may raise the web-search limit you pay for, and what to do about a read-only chat's work when you remove it. The fourth, opening chat links outside the desktop and phone apps, needs Coder's GitHub App name built into those apps first. Gloopy, connectors and MCP were not touched. Not deployed or merged yet, so none of it has been tried live in the browser.
- **Network changed mid-job:** a tighter network setting that cannot be applied to a running job now fails closed, as a job's start already did. The chat says so, and no longer says the change went through.
- **Security warnings on edits:** each warning now comes once per file for the whole chat, not again after every message, as in Claude Code.
- **A file named HEAD in a repository:** counting unsent commits, listing a job's changed files and Undo's list of files no longer break on such a repository.
- **Extra working folders:** like Claude Code, Coder now loads only their main instruction files and their general rules. It no longer loads their AGENTS.md, file-specific rules or subfolders' files.
- **Git snapshot:** at the start of a chat (and after a summary), Coder now sees its branch, its uncommitted files and the last five commits, as Claude Code does. `CODER_DISABLE_GIT_INSTRUCTIONS=1` turns this off.
- **Sign out:** signing out now renews an old login first and checks that the server really ended the session, trying again once. If it could not, the page tells you your other devices may still be signed in.

## 2026-11-19: Claude Code fixes, batch 15

- Six of the ten audit items in this batch fixed (one only in part), each with a test; four skipped (below). Gloopy, connectors and MCP were not touched. Not deployed and not merged yet, so none of it is tried live in the browser yet.
- **Settings files:** a special file put where a repository's settings file goes can no longer freeze the chat's machine; it is skipped at once, as in Claude Code.
- **Saved outputs:** clearing old saved outputs no longer deletes the output of a background command that is still running.
- **Rule files:** a rule's `paths` written on one line with commas now works, and a pattern like `src/**/*.{ts,tsx}` in a `[list]` is kept whole, as in Claude Code.
- **Memory:** the memory file's header block and hidden HTML comments no longer reach Grok. (They still count toward the file's stored size limit; changing that limit is your call.) Coder is now told, in Claude Code's terms, what to remember and to skip what the code, git history or CODER.md already show.
- **Speed:** the shell's startup file is read once per machine start (and again after the setup script runs), not before every message, as in Claude Code.
- **Skipped:** switching a running job to Full (already fixed in batch 14); a command approved after a restart whose folder is gone (needs changes in how a paused card is taken up, left for its own batch); the two setup-script items (where the "setup already ran" notes are kept after a deploy, and keeping the chat's own new files out of the setup's ignore list), which change the admin sandbox's disk layout and need a live deploy check, so they are left for their own batch.

## 2026-11-19: Claude Code fixes, batch 14

- Eight of the ten audit items in this batch fixed, each with a test; two skipped (below). Gloopy, connectors and MCP were not touched. Not deployed and not merged yet, so none of it is tried live in the browser yet.
- **Saved work is never thrown away:** if git cannot read a chat's repository, or the repository holds commits not yet pushed, Coder now stops with a message and keeps it, instead of clearing it. A first download that was cut off part way no longer blocks every later message.
- **Big repositories:** Coder's own download of a repository is no longer stopped after 3 minutes. It is stopped only if it has made no progress for 3 minutes.
- **Stop:** pressing Stop just as a job finishes now keeps the finished job (its answer and its commit), as in Claude Code.
- **Network:** switching a running job to Full now really lets its commands reach every site at once, instead of only from the next message.
- **Settings:** when a repository's settings file sets the summary size both ways, the variable now wins, as in Claude Code. The command-output limit now reads numbers written as `64_000`, `64,000` or `1e5`. Claude Code's own switch names (like `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS`) now work in the Environment window too. The low-disk and low-memory warnings can now be set per environment with Claude Code's variables (`CLAUDE_CODE_WARN_DISK_FREE_GIB`, `CLAUDE_CODE_WARN_MEMORY_FREE_GIB`); these beat the Settings choice.
- **Skipped:** reply language, effort and effort cap from a repository's settings file (the starting effort could raise Grok spending, so it needs your word); a switch to turn off the file snapshots behind Rewind (it changes the machine, the server and the page together, so it is left for its own batch).

## 2026-11-19: Claude Code fixes, batch 13

- Six of the ten audit items in this batch fixed, each with a test; four skipped (below). Gloopy, connectors and MCP were not touched. Not deployed and not merged yet, so none of it is tried live in the browser yet.
- **Web pages:** a web address over 2,000 characters is now refused straight away, before you are asked to approve it, as in Claude Code.
- **Commands:** when the folder Coder's commands were in has been deleted, the next command is no longer run in the project's main folder. It is stopped with a message, and Coder can send it again, as in Claude Code.
- **Long command output:** the saved file of a very long output now keeps its real last lines, and only Coder's own hidden marker line is taken out.
- **Setup script:** on the machines without the admin sandbox (local runs and tests), the script now runs whole and unchanged, like everywhere else, instead of having its install lines taken out.
- **Instruction files:** a subfolder's instruction file that is still in the chat is no longer added again with every message. A subfolder's AGENTS.md now loads only when the project has no CODER.md at its top, and only when Coder reads a file there. A repository's `.claude/settings.json` can now leave instruction files out with `claudeMdExcludes`, as in Claude Code.
- **Skipped:** using a GitHub token you set yourself for GitHub's command-line tool (it changes how GitHub sign-in is routed, so it needs your word); a warning when instruction files are too long (the limits are Coder's own choice, so they need your word); personal instructions for all your repositories (a new feature with new text on the Environment page, which you direct).

## 2026-11-19: Claude Code fixes, batch 12

- Six of the ten audit items in this batch fixed, each with a test; four left for later (below). Gloopy, connectors and MCP were not touched. Not deployed and not merged yet, so none of it is tried live in the browser yet.
- **Read and write:** a read that fails or shows nothing no longer counts as having read the file, so Coder still cannot write over a file it only partly saw. A notebook over 256 KB can now be replaced once it is read. Writing over a read-only file now works the way editing one already did, and the file stays read-only.
- **Big reads:** when Coder asks for a whole large file, how much comes back now depends only on the room left in the chat, not on a fixed 400,000-character limit.
- **File names:** files and folders whose names start with two dots (like `..cache`) are no longer refused as outside the project. A real `../` still is.
- **Hooks:** a safety gap in how read and edit name their file was closed, so a hook always sees the same file the tool uses.
- **Left for later:** a rare way of writing a file from a zsh command (needs changes across three safety readers); saving files so a full disk can never leave them empty; a setting for how much one read returns; and letting the file tools open the `.git` folder, which would let Coder read the repository's settings file, so that waits for your word.

## 2026-11-19: Claude Code fixes, batch 11

- Seven of the ten audit items in this batch fixed, each with a test; three skipped (one was already fixed in batch 10; the clearer reason when the sandbox cannot start, and one very rare search refusal, are left for a later batch). Half of one more is left too: GitHub's source-archive downloads for a command's own site list. Gloopy, connectors and MCP were not touched. Not deployed and not merged yet, so none of it is tried live in the browser yet.
- **PowerShell:** printing a message, such as `Write-Output "It's done"` or `echo /health`, no longer asks you in Accept edits or Plan. Commands that write files still ask as before.
- **Search:** a search pattern with a line break now says the pattern was refused (and why) instead of "No files found". Matching lines and counts are now in file-path order, so asking for the next page carries on cleanly, with nothing repeated or skipped.
- **Network lists:** a `*.example.com` entry now means its subdomains only, not example.com itself, as in Claude Code. A command's own list of extra sites now accepts IPv6 addresses written in brackets.
- **Environment variables box:** an empty variable (`A=`) no longer swallows the line under it, and a paste of more than 50 variables is now refused instead of silently cut.
- **A repository's own security rules:** rules written the Python way (as Claude Code reads them) are now translated, and a rule that cannot be read is named in the chat instead of dropped silently.

## 2026-11-19: Claude Code fixes, batch 10

- Nine of the ten audit items in this batch fixed, each with a test; one skipped (below). Gloopy, connectors and MCP were not touched. Not deployed and not merged yet, so none of it is tried live in the browser yet.
- **Permission rules:** a rule on a search tool's input with a star after the colon, such as `Glob(pattern:*.env)`, can now be saved. Deny and ask rules on a Monitor's own inputs now also apply to monitors that listen to a web address.
- **Safety checks on commands:** several gaps were closed in how Coder works out which files a copy really reads and writes, and in how PowerShell commands are checked (short command names, text searches, and commands PowerShell itself cannot read, which now always ask you first, Auto included). Copying a file that only has an edit-deny rule on it is no longer refused, as in Claude Code.
- **Auto's checker** is now shown your uncommitted work before two more everyday git commands that can throw it away.
- **Read cards** on a link now say which file the link leads to.
- **Skipped:** refusing PowerShell commands that define a function named like a built-in command. Claude Code only says it refuses "some" of them, without the list or its wording, so this waits until its real behaviour can be checked.

## 2026-11-19: Claude Code fixes, batch 9

- Eight of the ten audit items in this batch fixed, each with a test; two skipped (below). Gloopy, connectors and MCP were not touched. Not deployed and not merged yet, so none of it is tried live in the browser yet.
- **Safety checks on commands:** three gaps in how Coder decides whether a command only reads were closed, around sed (including its backup copies) and running git in a folder that is not the project. These now ask you first, as Claude Code does.
- **Hooks:** the mode is now sent only to the hook events Claude Code sends it to; a crashed Node or Python hook's notice shows the real error line, and a PreToolUse hook whose command is missing says its check may not have run.
- **Talking to Grok:** a call now waits up to 10 minutes (was 4) and is tried again if it runs out of time, like Claude Code; the retry line names a rate limit or a lost connection from the first try; an answer Grok cut off at its length limit keeps its words, runs none of its steps, and ends with an error so you can say "continue". Worth a live try with a request that forces a very long answer. Note: a retry is another paid Grok call.
- **Skipped:** rules for helper agents (Coder has no helpers yet; to do with that work), the "[settings]" label on a hook's question card (a design change for you to direct).

## 2026-11-19: Claude Code fixes, batch 8

- All ten audit items in this batch fixed, each with a test. All are about hooks (your own scripts that run at set moments). Gloopy, connectors and MCP were not touched. Not deployed and not merged yet.
- **A broken hook on a finished task** (one that cannot start, crashes or times out) now only shows an error, and the task is still ticked off, even when the hook is set to block on failure.
- **An end-of-answer or finished-task hook whose script file is missing** no longer keeps Coder working round after round; it shows an error instead.
- **When a blocking hook gives its reason two ways**, Coder now uses the reason in its structured answer, as Claude Code does.
- **A hook that blocks your message** can now keep your typed text out of the block note (suppressOriginalPrompt).
- **Hooks before and after a summary** can no longer show a line in the chat or stop /compact by asking to stop; they can still block it the normal way. A long hook output before a summary now reaches the summary up to 10,000 characters, not 2,000.
- **Folder-change and file-change hooks** that report a problem now show it in the chat.
- **Agent hooks** can no longer end Coder's turn by calling the work impossible; only prompt hooks can, as in Claude Code.
- **When a chat ends**, a hook without its own time limit keeps the short 1.5-second limit, even if another hook has a longer one.
- **When Grok is overloaded**, hooks are told "server_error", Claude Code's word for it today.

## 2026-11-19: Claude Code fixes, batch 7

- All ten audit items in this batch fixed, each with a test. Gloopy, connectors and MCP were not touched. Not deployed and not merged yet.
- **Auto mode's safety check** now sees a long command and its whole list of extra sites, and the permission card lists every site (in a box that scrolls). Its answer is read more carefully, so a mixed answer counts as a block.
- **Auto mode sets aside more wide allow rules**, as Claude Code 2.1.327 does (rules starting with a wildcard, under your home folder, behind a wrapper like `timeout`, or naming a program by its path or version). Narrow rules such as `npm test` stay.
- **Commands are no longer refused just for containing a word** like shutdown, reboot or mkfs (for example in a grep or a commit message). If such a program is really run, it asks, or goes to the safety check in Auto, like any other command.
- **Long output shown in the chat** is never cut through the middle of an emoji.
- **Summaries:** when a summary request has to be shortened, the earlier summary is kept. A reply that is not really a summary is asked for again instead of replacing the chat.
- **Rule file patterns:** brace patterns are expanded once, with Claude Code's budget, so a crafted rules file can no longer freeze the chat's machine. Square brackets like `[abc]` now work as in Claude Code.

## 2026-11-19: Claude Code fixes, batch 6

- Eight of ten audit items fixed, each with a test. Gloopy, connectors and MCP were not touched. Not deployed and not merged yet.
- **An answer that mentions the old hidden suggestion tag** is now shown whole. Only an old saved suggestion on the very last line is hidden. The unused instruction for it was removed.
- **News for Coder, like a background command that failed,** is no longer lost when a resumed turn ends with No or Stop.
- **Old pictures are dropped in batches** (past 24, down to 16), like Claude Code, so screenshot-heavy chats have fewer slow, full-price turns.
- **A search with no matches** is no longer called a failure when the command has inline text or a comment after it.
- **The dangerous-delete check** was made more accurate: it follows a folder change made inside brackets, and harmless deletes inside the project no longer get the card.
- **The dangerous-delete card** gives Claude Code's short one-line reason for mounted drives.
- **A harmless command Coder can't read** (for example one with an unclosed quote) is no longer called a dangerous delete; Coder is told it may send it again written plainly, in Claude Code's words.
- Left for the owner: a warning before a chat is summarized (how it should look is the owner's call), and whether rules a repository's own hooks add should last for one chat only.

## 2026-11-19: Claude Code fixes, batch 5

- Five of ten audit items fixed, each with a test. Gloopy, connectors and MCP were not touched. Not deployed and not merged yet.
- **/compact on a very short chat** (one message, with or without its answer) now says "Not enough messages to compact." as Claude Code does, and makes no paid summary.
- **Up to 100 files** named with @ in a message are now read (it was 10), like Claude Code. They still share one read's worth of text.
- **A suggested next message that is only a tag** (like `<none/>`) is no longer shown under the box.
- **Stopping a very long background command** now shows Grok only its start and end, to save room.
- **A hook's rule changes** are now limited to the place the hook names, so the owner's own rules stay in force.
- Left for later: chat titles made by Grok (needs the owner's yes for the extra call), Coder reading its own help page, limiting re-reads of the same picture, cancelling slow model hooks at their time limit, and Stop hooks running twice after file changes.

## 2026-11-19: Claude Code fixes, batch 4

- Four of ten audit items fixed, each with a test. Gloopy, connectors and MCP were not touched. Not deployed and not merged yet.
- **When a call to Grok fails, the chat now says what kind of failure it was**, in Claude Code's words: a server problem ("usually temporary, try again in a moment"), too busy, too many requests, timed out, or a refused request. "Could not be reached" is now only for a real connection failure.
- **When a too-long chat can't be shortened**, the error now says why the shortening failed, as Claude Code does.
- **A repository set to start in Plan mode** now starts in Plan even when Auto mode is turned off (it used to start in Accept edits).
- **Very long, unusual commands** no longer keep the chat's machine busy for seconds: a command over 10,000 characters goes straight to its question card, and a few slow checks were made fast.
- Left for a later batch: Stop hooks running twice after file changes, background start hooks repeating their text, a chat-wide limit on prompt and agent hooks, a switch for @-mentioned files, protected-file edits in Auto, and the Auto checker reading the whole instruction file.

## 2026-11-19: Claude Code fixes, batch 3

- Nine of ten audit items fixed, each with a test. Gloopy, connectors and MCP were not touched. Not deployed and not merged yet.
- **Safety checks tightened** in a few places where a file write could reach a protected file (through a folder link, or after changing folder first) without the usual question. These now ask, or are refused in jobs started from GitHub, the way Claude Code does.
- **"Yes, and don't ask again" on a command that holds a password or key** now allows it for this chat only and does not save it with the repository's rules.
- **Setup scripts may use sudo on any line** when the chat has the admin sandbox, as Claude Code's whole setup script runs as admin.
- **Stop hooks** now run every time; after 8 blocks in a row the turn ends with a note. A new environment setting, CODER_STOP_HOOK_BLOCK_CAP, changes the 8 (0 means no limit).
- **A hook that says "stop" before a step** now lets that step run first, then stops, unless it also blocks the step.
- **If a hook adds more than 50 deny or ask rules in one chat**, its allow rules are dropped too, so nothing is let through by mistake.
- **Coder is told not to write stray @names** on GitHub, which would notify strangers.
- Not done: storing a "don't ask again" rule at the moment it is chosen (with a warning if storing fails). It touches the live save, the end-of-job save and the page, and is left for the next batch.

## 2026-11-19: Claude Code fixes, batch 2

- Seven of ten audit items fixed, each with a test. Gloopy, connectors and MCP were not touched. Not deployed and not merged yet.
- **With the "block reads outside the project" setting on, Coder can read its own memory file again**, as Claude Code keeps its own files readable. Other files next to it are still refused.
- **Node 20 and 21 are now on Coder's machine** (in /opt/node20 and /opt/node21), as on Claude Code's cloud machine. This needs the machine's tools to be rebuilt on the next deploy.
- **The push tool's description no longer tells Grok that work stays on the machine**; it now says a turn's changes are pushed for it at the end.
- **The setup notes (README) are up to date**: all seven deploy secrets in a table (names only), the GitHub App's setup as numbered steps with every permission and event, the nine Settings with today's defaults, and a sentence saying the read block covers bash commands only, as in Claude Code.
- Not done in this batch: GitHub-started jobs applying your Deny and Ask rules, renaming a chat after an approved plan, and the "allow the whole .claude folder for this chat" choice. Each needs a bigger change and is left for the next batch.
- Please check the GitHub App's ticked boxes against the steps in the README, since the live app's settings page can't be read from here.

## 2026-11-19: Nine fixes from the audit (batch 1), made the way Claude Code does it

- Nine items from the 2026-11-18 audit fixed, each with its own test. Gloopy, connectors and MCP were not touched. Not deployed and not merged yet: it waits for your "deploy", then a live check with Grok.
- **A machine in the middle of a long job is no longer stopped because one "are you busy?" check went unanswered.** It now counts 10 quiet minutes from the last time the machine said it was working, as Claude Code pauses a machine only after a few minutes without activity.
- **A command stopped at its time limit always answers now**, even when it left a program running in the background that kept its output open. Such programs are ended too, and Stop ends them as well.
- **A repository's own security-check rules skip patterns that could run for a very long time**, as Claude Code's do. A note at the start of the job says which rules were skipped.
- **Several ways a single odd tool call could end the whole job now just give that call an error, and the turn goes on**, as in Claude Code. This covers commands Coder cannot fully read (they ask instead), tool input that is not in the expected shape, tool and program names that clash with names built into the programming language (these now ask, or get "No such tool available"), input values that cannot be turned into text (the safety checker's summary is covered too), and a hook whose answer cannot be read (it now shows a hook error notice).
- **When Grok sends several commands at once and one of them changes folder, the ones after it wait for it**, so they run in the new folder, as in Claude Code 2.1.321.
- **Skipped, waiting for you:** when you change an environment variable, Coder uses the new value from the chat's next message; Claude Code keeps the old value until the chat's machine has slept and woken again. You left this open on 2026-11-11. Do you want Coder to copy Claude Code here, or keep its quicker way?

## 2026-11-18: Fixed: a new chat's second message could empty its disk (audit T1)

- Your words: "ok fix that one".
- In an environment with a saved setup copy, a first message sent while the chat's machine was still starting could make the second message wipe the chat's disk (unsaved files, unpushed commits, installed tools) and run the setup again.
- Now the machine ignores the early start's late note once the chat has had a message, and it never wipes a disk that already holds the chat's own project.
- Two new tests (CD153f, CD153g). Not deployed yet: it waits for your "deploy", then a live check.

## 2026-11-18: Second full audit, and Coder checked against Claude Code

- Your words: "just a complete check on everything, also skip gloopy only, and make sure also that almost all the code we have matches claude code pls".
- It was read-only. Nothing in the code was changed, deployed or merged. No Grok calls were made, no sign-in emails were sent, and nothing was sent to the live site.
- How it was done: one reviewer for each part of Coder and for each Claude Code topic, a separate skeptic to re-check every finding, two deeper checks on the serious ones, then a critic's list of what was missed and a second round on those gaps. Duplicates were merged, and every merged entry was checked again against its sources. When the weekly limit of the first model was reached, the rest ran on another model.
- The model's safety filter stopped two reviewers (ways past the command checks, and ways out of the sandbox) and some deeper checks. Both areas got an ordinary quality review instead.
- **The report is not in this repository.** The repository is public, and the report describes problems that are still live. It is on your private page in Claude (linked in the chat), with a box to tick for each thing you want fixed.
- Nothing gets fixed until you choose what to fix.

## 2026-11-18: The saved copy lasts across deploys, and a new chat fetches its repository from it, like Claude Code

You said "first, finish this", about the two last differences from Claude Code's saved setup.

**1. A deploy no longer throws away the environment's saved copy.** Before, every deploy made a new Coder version, and a copy made by an older version wasn't used: the next new chat ran the setup script again and saved a new copy. Claude Code's docs say its saved setup is rebuilt only when the setup script or the allowed hosts change, or after about 7 days. Now:

- Each deploy's version name also says which tools image it is built on (the big image with every tool, which is built again only when the tools change, or once a month).
- A copy lasts while the tools stay the same. A deploy that only changes Coder's own files keeps it. New tools (a tools change, or the monthly rebuild) still start it fresh.
- The same goes for what the admin sandbox installed on a chat's own disk: it now lasts across deploys too, as long as the tools are the same.
- The ready spare machines, including the one made from a copy, are moved to the new version in place after a deploy. Their disks stay, so the first new chat after a deploy is still fast.

The first deploy of this change still starts every copy fresh once, because the old copies don't say which tools made them.

**2. A new chat takes the repository from the copy and fetches it, instead of cloning it.** Claude Code's start-up log says "Fetching repository" when a session starts from its saved setup, and "Cloning repository" when it has none. Before, Coder deleted the repository on the copy and cloned it fresh, so what the setup made inside it (node_modules, say) was gone and Coder had to install it again. Now:

- Right after the setup runs, Coder writes down what it made, in the repository and beside it.
- A new chat on the same repository keeps the copy's checkout. Coder fetches the main branch from GitHub, puts the files back to the main branch as GitHub has it, and removes everything of the first chat's own: its changes, new files, commits, branches, stash and memory. Only the repository's own files and what the setup made stay.
- The start-up list says "Fetching repository" while it happens, then "Restored saved setup" and "Fetched repository".
- Coder is told that what the setup made in the project folder is there.
- A copy of another repository, an older copy without the setup's list, or one that can't be fetched is cloned fresh, as before.

Tests: CD151e (`coder/test/fly.test.mjs`), SP6 (`coder/test/spares.test.mjs`), CD147b (`coder/test/sandbox.test.mjs`, the real sandbox), CD153c and CD153d (`coder/test/setup-copy.test.mjs`, with real git: the first chat's work is really gone, and GitHub's newer main branch is there), and two in `coder/test/startup-line.test.mjs` (the page, screenshots).

## 2026-11-18: The saved copy shows as Claude Code's start-up steps, not as notes in the chat

You said "match claude code pls". I read Claude Code's own start-up log from your earlier Claude Code sessions in env-test and "isibi-app tools test". It shows the saved setup as two steps:

- "Saving setup for next time", when a session makes the copy.
- "Restored saved setup", when a session starts from it.

It writes no message about it in the chat. Coder wrote notes in the chat instead: "Setup: this chat started from the environment's saved copy (made …), so the setup script did not run again.", plus other notes when the copy couldn't be used. Now:

- A chat that started from the copy shows "Restored saved setup" in its "Initialized session ›" list, between the machine and the clone.
- A chat that makes the copy shows "Saving setup for next time" there.
- The other notes are gone from the chat. Why a copy wasn't used is still saved with the chat's start-up record, so I can check it.

Tests: CD153, CD192 and CD192b updated in `coder/test/setup-copy.test.mjs`; two new tests in `coder/test/startup-line.test.mjs`.

## 2026-11-18: A setup longer than about 5 minutes isn't saved as a copy, like Claude Code

You said "match pls". Claude Code's docs: "When setup completes within roughly five minutes, Anthropic snapshots the filesystem", and "When setup takes longer than that, the environment isn't cached." Coder now only saves a copy when the setup finished within about 5 minutes.

The live test showed something I had missed: Coder has stopped the setup script at 5 minutes since 6 November. A stopped setup counts as failed, so a longer setup was never saved as a copy anyway. The new check is a second guard. Claude Code's docs give the same 5-minute budget: when sessions "hang or time out during setup", "the script is likely exceeding the roughly five-minute time budget". When a setup fails, the session "starts without whatever the script failed to install", which is what Coder does too.

The Setup script editor now says so: "Keep it under about 5 minutes. Then Coder saves a copy of what it set up, and new chats start from that copy without running it again. A script still running at 5 minutes is stopped, and no copy is saved." (The first version said a longer one "runs in every new chat", which was wrong; corrected.)

Tested live in env-test: its setup script was made to take 5 minutes 20 seconds. The first chat (14:42) had its setup stopped at 5:00, and Coder said the setup had failed. No copy was saved: the second chat, 16 minutes later, ran the setup again. env-test's own script was put back at 15:04.

Tests: CD153b in `coder/test/setup-copy.test.mjs`.

Also: the Gloopy test GL140 sometimes failed by chance. It checked that the page never shows a card's security code ("777"), but the page's timestamps can contain 777 too. Now it only looks for 777 on its own.

## 2026-11-18: Why new chats never started from env-test's saved copy, and the fix

Three new chats in env-test each ran the setup script, and none started from the environment's saved copy. The cause:

1. When you open a new chat, the page starts its machine right away, before your first message, so it is ready sooner.
2. At that moment Coder only used the saved copy if it was already marked "finished". Right after a chat saves a copy, it is marked "not finished yet", because Fly.io takes a minute or two to finish it. Only the next chat's first message asked Fly and learned it was finished. By then that chat's machine already existed without it.
3. That chat then ran the setup on its fresh disk and saved another copy over the finished one, marked "not finished" again. Every chat repeated this, so no chat opened from the page ever used the copy.

The fix:

- When a new chat's machine starts early, Coder now asks Fly whether the copy is finished, as the first message already did. If it is, the machine is made from it.
- If a chat's machine was already made without the copy, it runs the setup but no longer saves a new copy over the finished one. The chat says why: "Setup: this chat's machine was already started without the environment's saved copy, so the setup script runs here."
- Once Fly finishes a copy, the every-minute run now makes the spare machine from it. So the next new chat in that environment starts in seconds. Before, that spare was only made after a chat had already waited for the copy.

A saved copy belongs to one version of Coder's machine. After each deploy, the first chat in an environment runs the setup again and saves a new copy.

Tests: CD151c and CD151d in `coder/test/fly.test.mjs` (CD151b updated), CD152b and CD192b in `coder/test/setup-copy.test.mjs`.

Tested live in env-test after the deploy, three new chats:

- 13:21, the first chat after the deploy: there was no copy yet for the new version, so it ran the setup and saved the copy (13:22). Its machine had the message after 8.4 seconds.
- 13:32: started from the copy and skipped the setup (the chat says so). But its machine took 95 seconds: the spare machine from the copy wasn't ready yet, so its disk was made from the copy then and there.
- 13:40: took the spare machine made from the copy. Its machine had the message after 2.9 seconds, and it skipped the setup.

So the first chats in the 10 to 20 minutes after a new copy can still wait. In that time Fly finishes the copy, then the spare machine's disk is restored and Coder's 6.9 GB image is downloaded onto its server.

## 2026-11-18: New chats in an environment with a setup script start fast, the Claude Code way

A new chat in env-test took 108 seconds to answer "Hi.". The timings showed where: about 80 seconds went to making the chat's machine. Its disk was being restored from the environment's saved copy, on a server that first had to download Coder's 6.9 GB image. Claude Code's docs: "New sessions start with your dependencies, tools, and Docker images already on disk, and skip the setup script step."

Coder already keeps the saved copy. Now it also keeps a spare machine ready for each environment's copy: its disk already restored from the copy, its image already on its server, and stopped (a stopped machine costs only its disk). A new chat in that environment takes the spare and starts in seconds; the next spare is then made in the background. The first chat after a new copy still waits; the ones after it don't. At most 3 such spares are kept (one per environment copy, the oldest goes first), each recycled after 7 days.

Also: the chat used to stay busy about 12 seconds after Coder's answer, while it asked Grok for the suggested next message. Claude Code makes that "a short background request". Now the page is told Coder has answered as soon as the answer is out.

Tests: CD151b in `coder/test/fly.test.mjs`, SP3 in `coder/test/spares.test.mjs`, PS9 in `coder/test/prompt-suggest.test.mjs`.

## 2026-11-18: Coder waits for a machine that is slow to wake

Rerunning group 3, a new chat failed with "Coder's machine on Fly.io did not answer. Try again in a minute." The retry worked, but its first answer took 107 seconds: the machine was slow to start. Claude Code keeps waiting while its machine starts. Coder now does the same. When the machine hasn't answered yet, the message never reached Coder, so the Worker waits until the machine answers and sends it again, for up to a minute. Only after a full minute of silence does the chat show the error.

Tests: CD126b in `coder/test/fly.test.mjs`.

## 2026-11-18: Coder asks to watch a pull request it just opened

Your group 3 Claude Code recording ended with "Should I watch it for new comments, reviews and CI results?". Coder had a line asking for this in its instructions, but Grok skipped it in the live run. Claude Code's own instructions say "After creating a PR, ask the user if they'd like you to watch it". Now the message Coder gets right after opening a pull request also reminds it to end by asking that. If you say yes, Coder turns on Auto-fix for that pull request. It doesn't ask for a pull request that only got updated, or for jobs started from GitHub.

Tests: PN9 in `coder/test/push-now.test.mjs`.

## 2026-11-17: The Undo under an answer was sometimes missing

Group 2 retest: after several jobs in one open chat, the Undo button under the b.txt answer never appeared. The button finds its message by its place in the chat. When a job is saved, Coder's own lines ("Pushed to the branch…", "Undid the last job…") go into the saved chat, so the saved places and the places on the open page drifted apart, and the button could not find its message. Opening the chat again fixed it, which is how this was found. Now, when a job ends and the page's copy has drifted, the page loads the saved chat, as it already does for a job saved in another tab.

Tests: `coder/test/undo-button-reload.test.mjs`.

The first live run after this fix found a side effect: the page sometimes reloaded the chat while Coder's save was still finishing, took it as still running, and sat busy for 5 minutes after a one-line answer. The rewind menu also closed under the test's click. Now the reload never makes the page wait again: if the save is still finishing, it looks again 3 seconds later (up to 5 times), and it is skipped if a new job has begun. The Undo button itself worked in that run.

## 2026-11-17: Groups 1-3 retested with the new push; one fix

Groups 1 and 3 passed with the push inside the job. In group 2, the first push of a new chat took 37 seconds (GitHub was busy, so it was retried) and was then reported as "nothing new to push", although it had gone through. Coder believed the push had failed, tried git by hand and went off track for 9 minutes. A push of a new commit is now reported as pushed even when it only got through on a retry. Running the undo steps again on their own worked: undo ✓ and the file was back as before.

Tests: PT7 in `coder/test/push-in-turn.test.mjs`.

## 2026-11-17: Coder writes its answer after the push

Live test: the Push ✓ step showed, but Coder's answer said "not pushed". It had written its answer before the push ran. Claude Code pushes first and then writes its answer, knowing how the push went. Coder now does the same: its first answer is set aside without being shown, the push runs, and Coder is asked once more for its answer with the push's result in front of it. That is one more Grok call on jobs that changed files.

Tests: PT6 in `coder/test/push-in-turn.test.mjs`.

## 2026-11-17: Coder pushes inside the job, the Claude Code way

In the two-repo test the page sat on "Saving to the branch…" for 8 minutes after Coder had answered. The push to GitHub happened in a hidden step after the job, and that step is where the page waited. You asked to do it the way Claude Code does.

Claude Code commits and pushes itself before it finishes, as a step you watch with its own result. Coder now does the same. When a job changed files, a "Push" step appears in the chat with ✓ or ✕, and only then is the job done. So nothing is left to send to GitHub after the job. If the push fails, you see the ✕ and the push is tried again when the job is saved. Jobs started from GitHub (auto-fix, @coder) and read-only chats work as before.

The push result now names every repository. Before, it named only the first, so in a two-repo chat Coder tried git by hand in the second one.

Tests: `coder/test/push-in-turn.test.mjs`.

Later the same day: the first live try showed no Push step. Coder's machine always describes which repos are read-only, even when none are, and the new check took that description to mean "read-only", so it skipped the push. Fixed, with a test for that case.

## 2026-11-17: A Grok answer cut off mid-way is retried

Group 5's first run: "The AI could not be reached: terminated". The connection to Grok dropped after its answer had started arriving, and Coder only retried connections that failed before any answer. Now a cut-off answer is asked for again too, like Claude Code's retried connection errors (the owner's Stop and the call's own time limit still end it). Test: `coder/test/model-cutoff.test.mjs`. Also: the account had reached Coder's 50-chat limit, so 44 old test chats on canias7/testingforclaude were deleted with the owner's OK.

## 2026-11-17: Pushes retried like Claude Code (the 429 error)

In the suggestions test, one push said "Not sent to GitHub: ... error: 429". The 429 ("too many requests") came from GitHub itself; Coder's gateway passes it on. Coder tried 3 times in 8 seconds and gave up. Now, like Claude Code's cloud ("retrying network errors up to 4 times with exponential backoff (2s, 4s, 8s, 16s)"), every git step that reaches GitHub (clone, fetch, push) is tried up to 5 times over about 30 seconds. Test in `coder/test/round5.test.mjs`.

## 2026-11-17: Auto-fix and @coder tested live; two fixes the Claude Code way

Tested live on gofarther.dev with Grok: auto-fix on a failing check (PR #31 in testingforclaude: Coder fixed the bug by itself about 2 minutes after the check failed, and the check went green) and an @coder comment on GitHub (Coder replied within seconds, pushed the change and answered "Done"). The GitHub App already had the permissions and events it needs (Checks, Issues, check run and comment events). Two fixes, Claude Code's way (the owner: "do it how claude code does it"):
- When auto-fix is turned on, Coder now looks at the pull request's checks right away; one already failing is fixed at once (before, only a new failure started a fix).
- Commit titles: when a turn changed files, one short extra request to Grok writes a git commit title in the imperative ("Fix sum to add instead of subtract"), instead of Coder's whole first sentence.
Tests: `coder/test/autofix-start.test.mjs`.

## 2026-11-17: Suggested next message, Claude Code's way

The owner: "build it claude code way". The retest showed only 1 answer in 11 came with a suggestion: Coder was asked to add a hidden line at the end of its answer, and Grok mostly left it out. Now, like Claude Code, after the answer is on screen Coder makes one short extra request to Grok (same chat, instructions and tools, so the cache is reused) asking only for the next message. It comes in a moment later as its own step and shows grey in the box. Not in plan mode, from GitHub, or in Gloopy. A small extra Grok cost per turn. Like Claude Code's `CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION`, `CODER_ENABLE_PROMPT_SUGGESTION=false` turns it off on the machine (the machine tests set it, as they count Grok's requests). Tests: `coder/test/prompt-suggest.test.mjs`.

## 2026-11-17: Suggested next message shows again

In the retest, no suggestion ever showed in the box. Coder made them, but the page only showed one when Coder's answer was the last line of the chat, and since auto-push a "Pushed to the branch" line follows every answer. The page now looks past those status lines. Test in `coder/test/pr-update.test.mjs`.

## 2026-11-17: Retest of groups 1-3: two small fixes

Groups 1, 2 and 3 were re-run live with Grok on the new version and recorded. Two things were found and fixed:
- The new pull request steps (mark ready, comment, reply, resolve) all worked on GitHub, but the page showed a red ✕: the machine dropped the server's "it worked" flag. Now kept.
- The Undo button in the changed-files box said "b.txt is back as it was" for a file it deleted. It now says "b.txt removed", like the Undo-the-last-job line.

## 2026-11-17: Live stream for the chat, like Claude Code's page

The owner: "can we do it this way". The page no longer asks "anything new?" every second. It opens one live connection (`/api/coder/projects/:id/stream`), and the Worker sends each new step down it as soon as the machine has it. The machine's `/state` can now wait up to 25 seconds for news (`wait`), so steps show up straight away. A stream ends when the job is over, or after 5 minutes; the page opens the next one at once, drops one that has been silent for 70 seconds, and goes back to the old checks after 3 failed streams (or when the server has no stream). Same page in the desktop and phone apps, so they get it too. Gloopy still uses the checks. Tests: `coder/test/poll-never-stops.test.mjs`.

## 2026-11-17: The "stuck" chat was the page, not the server

In group 1, message 2's job finished in about 25 seconds, but the page kept showing it working until the test script gave up at 900 seconds and sent the next message, which the server started at once. The page's check loop could stop for good if one request never answered or drawing the chat threw an error. Now each check has a 90-second limit and the next check is always set while the chat runs. Tests: `coder/test/poll-never-stops.test.mjs`.

## 2026-11-17: Pull requests like Claude Code (groups 3 and 4 fixes)

Found in the side-by-side test. Not the GitHub app's permissions: Coder's own gateway blocks GitHub's GraphQL (as Claude Code's cloud does), and GitHub can only mark a pull request ready or resolve a thread through GraphQL. Claude Code uses its own GitHub tools for that, so Coder now has one too:
- New `pr_update` tool: mark ready, back to draft, resolve a thread, reply to a comment, comment. Coder's server does it with your GitHub login, one fixed request each.
- Review comments (`pr_comments`) are posted on GitHub at once, not when the answer ends.
- After opening a pull request, Coder offers to watch it (auto-fix).
- Coder is told it already gets each command's exit code, so it stops adding `echo "exit:$?"` (which needed your OK, as it does in Claude Code).
- Undo says "removed" for a file the job had made.
- Tests: `coder/test/pr-update.test.mjs`.

## 2026-11-17: Suggested next message in Coder's box

After Coder answers, a suggested next message now shows in grey in the empty message box (like Claude Code's prompt suggestions, e.g. "now run the tests"). Tab, or the right arrow, puts it in the box; Enter sends it; typing anything hides it. None while Coder works, while a card waits, in plan mode or in Gloopy's tab. Settings has a "Prompt suggestions" switch to turn it off. It costs no extra Grok call: Coder's last answer adds one hidden line with the suggestion, which the page never shows. Tests: prompt-suggest.test.mjs.

## 2026-11-17: Undo lines say what was undone; test results come in a code block

From the side-by-side with Claude Code on the web:
- When Coder undoes its last job, the chat line no longer quotes the job's whole answer back. It names the files, like "Undid the last job: undo-test/a.txt is back as it was. Saved to the branch coder/…" (up to 5 names, else "6 files").
- The Undo button in the changed-files box now reads like an undo: "Undid this turn's changes: b.txt is back as it was. Saved to the branch …". Rewind keeps its own "Rewound to before an earlier message" wording.
- Coder's instructions now say: when reporting a test or build run, show the short relevant output (the summary lines) in a code block, as Claude Code does. The page already draws code blocks.
Tests: rewind-restore.test.mjs, coder.test.mjs (CD43), files-box.test.mjs.

## 2026-11-17: Coder pushes after every answer that changed files

Like Claude Code on the web: in your recording, after each answer that changed files Claude commits and pushes to its branch by itself, so a later "push the branch" finds nothing to push. Coder now does the same. When a turn changed files, its work is committed and pushed to the chat's branch, and the chat says "Pushed to the branch …". The push happens in the background after the answer is shown, so answers are not slower and the message box is free at once. A turn that changed nothing does not push. Read-only chats still keep their work on Coder's machine. The Push button now only shows if a push failed and work is waiting. Tests: push-later.test.mjs (PL2, PL3), save-speed.test.mjs (SV3), claude-parity.test.mjs.

## 2026-11-17: The "environment changed" line says what changed

A hidden check on the live site showed the line was true: the network really changed (a host Coder proposed was approved on its card). It just did not say what. Now it names it, for example "The environment changed: now also allows ipv4.icanhazip.com". The hidden check is removed again. Tests: list-and-env-note.test.mjs (LE4).

## 2026-11-16: No "environment changed" line at all when nothing changed

The last live run still showed it once, the first time in a job. Coder now remembers the network a job started with, so a card that changes nothing never adds the line.

## 2026-11-16: Fixed: a push mid-turn killed Coder's sandbox, and the pull request never opened

Live, push_branch then pull_request broke the rest of the turn. Three causes: (1) the mid-turn push used the end-of-turn pause, which shuts down Coder's admin sandbox and ends its processes, so every later command failed ("nsenter: cannot open /proc/…"). Now a mid-turn push only pauses everything for a moment and resumes it; nothing is ended. (2) The pull request's answer from Coder's server (its number and link) was thrown away on the machine, so Coder was told the server "did not answer". Now it gets through and the PR opens right away. (3) Because of that error the PR was not queued either, and at the turn's end a mid-turn push that found "nothing new" did not count as pushed. Now a server with no answer queues the PR, and any successful mid-turn push lets the queued PR open at the end. Tests: push-now-fix.test.mjs.

## 2026-11-16: Coder does every item in a list; no false "environment changed" line

From the one-message live test: (1) Grok skipped "Undo the last job" and "Rename the chat" as "you did not ask". Coder's instructions now say each line of a list is a request: do every item, and if one can't be done (nothing to undo), say why in its row. This depends on Grok following it. (2) The chat said "The environment changed: network Limited" after cards that changed nothing. Now that line only appears when the network or keys really changed. Tests: list-and-env-note.test.mjs.

## 2026-11-16: Coder pushes and opens pull requests right away, mid-turn

In the live test, when your list said "commit and push, open a draft pull request, read its comments", Coder said the push and the PR were "queued for the end of this turn", so it could not read the PR's comments. Claude Code on the web pushes and opens the PR right away (its git push goes through its GitHub proxy at any time). Now Coder does the same: "push" commits and pushes at once (your GitHub login still never goes to Coder's machine), and "pull request" pushes, opens it (draft if asked) and gives Coder its number, so it can read its comments in the same turn. The chat still says "Pushed to the branch …" and "Draft pull request #N opened …" once. A mid-turn push is its own commit, so Undo takes a job's commits back one at a time. Jobs started from GitHub and read-only chats work as before. Tests added (push-now.test.mjs).

## 2026-11-16: The "Suggested connectors" card now shows whenever you ask about connectors

In a live test, "Search connector tools" showed no card: Coder's tool search found the secret tool, which isn't about connectors. Claude Code shows its Suggested connectors card whenever connectors are relevant (its docs: "in-chat recommendations shown when relevant to the user's task"). Coder now has its own small tool for it, suggest_connectors, and is told to use it when you ask about connectors, integrations or MCP ("search connector tools", "what connectors do I have", "connect Linear") or want a service it has no tools for. The card is the same as before. Coder's chat only (not Gloopy, not jobs started from GitHub). Tests added (conn-suggest.test.mjs).

## 2026-11-16: Enter always sends in a new chat; card buttons work while Coder redraws

Two fixes from the live test. (1) In a brand-new chat, just after picking a repository, the page was still loading the chat when you pressed Enter, and the message was silently dropped (it stayed in the box). Now a message sent while the chat loads goes out as soon as it has loaded. (2) While Coder works the page redraws the chat several times a second; if that happened between pressing and releasing a card's button (Yes/No on a permission card, a plan, a question, a key or environment card), the browser lost the click. Now, when the button you pressed was redrawn and you release on its new copy, the page clicks it for you. Tests added (cc-page-races.test.mjs).

## 2026-11-16: A "changed files" box under Coder's answer

Like Claude Code on the web: after a turn that changed files, a small box under Coder's answer says "Created 2 files" (or "Edited 1 file" / "Changed N files"), with a row per file (its name, and +added −removed lines). More than three files: the first two and "See all", which opens See changes. "Undo" on the latest turn puts the files back as they were before your message (the same as Rewind's "Restore code only"), without asking; it is hidden when there is nothing to undo or a newer turn exists. Only in Coder's chat, not Gloopy's. Tests added (files-box.test.mjs).

## 2026-11-16: Coder can read a pull request's comments; long task lists end with a table

From the side-by-side with Claude Code: (1) Coder has a new tool, pr_read, that reads a pull request's reviews, its comments on lines (file:line, who, what) and its conversation, like Claude Code's GitHub tool. It is read on Coder's server with your GitHub login, which never goes to Coder's machine; not offered in jobs started from GitHub. Before, Coder fell back to gh commands. (2) Coder is told: when your message is a list of several separate tasks, end with a short "Check | Result" table (the chat already draws tables). (3) Checked notify: it sends a real Web Push to every browser or installed web app where you turned notifications on (Settings), skipped if you are looking at that chat. It does not send email, and the phone app from the app stores (Capacitor) has no push yet; on iPhone, push works from gofarther.dev added to the Home Screen. Tests added.

## 2026-11-16: "Suggested connectors" card, like Claude Code's

When Coder searches for connector tools (for example you ask "search your connector tools for anything about issues"), or its search finds nothing, the chat now shows a "Suggested connectors" card (with a small Beta tag): each of your connectors with its logo, its name and one button. Connect for one not signed in yet, Use for one that works but is off in this chat (pressing it turns it on for this chat: "Zapier is on for this session."), Reconnect for one that can't be reached, with a red line "Can't reach Neon right now. It may need to be reconnected." One already on just says On. "Browse more connectors" opens the Connectors page. Coder's tab only. Tests added.

## 2026-11-16: A chat no longer stays busy for minutes after Coder answers

In the all-tools test, the web search answered in about 15 seconds, but the chat stayed busy for 6 more minutes. The cause: after Coder answers, one save of the turn is allowed, and if that save got cut off, nothing else could save it until the once-a-minute cleanup. Now the save can be taken again after 45 seconds, so the next look of the page finishes it. Tested in claim-lease.test.mjs.

## 2026-11-16: Three grey notes gone from the chat

From your screenshot: (1) "Not signed in yet: Neon…" no longer shows on every message; Coder still knows and tells you only when your request needs that connector. (2) "Setup: Fly.io is saving a copy…" no longer shows; the saving still happens quietly. (3) "Ran setup …" is no longer a step in the chat; the start-up line already says "Ran setup script". If the setup fails, the step still shows so you can see why. Tests updated and added.

## 2026-11-16: The panel on the right is gone

You said "dont put this pls, i dont like it". The panel on the right (Environment, Connectors, branch) and its button no longer show. Environment and Connectors stay where they were, in the bar above the message box. Tests check that the panel and its button are not on the page.

## 2026-11-16: "Setting up a cloud container" now really shows on a new chat

- Live, the step was skipped: while Coder's computer was starting, the server waited about 5 seconds for it to answer before telling the page anything, so the step was already over. Now, in a job's first minute, the server stops waiting after 1.2 seconds and says the computer is still being set up.
- The page also uses the server's own count of turns to know a message is a chat's first.
- Checked: full test suite (1274 passing); live debug on gofarther.dev showed the step arriving at 0.9 s.

## 2026-11-16: "Setting up a cloud container" now shows from the first second

On the branch, not live yet. Needs a deploy and your test in the browser.

- The bug: a new chat's first message showed only dots and seconds for about 4 seconds, then jumped to "Cloning
  repository". The page only looked at the chat every 4 seconds while the message was being sent, so by its first look the
  container step was already over.
- The fix: while the message is being sent, the page looks after half a second and then every second. The Worker also says
  "Setting up a cloud container" while the machine has the job but isn't answering yet (instead of an error). The seconds
  count from when the Worker really began. Still only real server steps, no timers; a message on an awake machine still
  shows just the dots.

## 2026-11-16: Coder's start-up line, like Claude Code on the web

On the branch, not live yet. Not tried in the browser on gofarther.dev yet: it needs a deploy and your test.

- While a new chat starts, one grey line where Coder's answer will go says the step that is really happening, with its
  seconds and a ›: "Setting up a cloud container", "Cloning repository" (only when the machine really clones),
  "Running setup script" (only when a script really runs). The machine and the Worker report the step; the page never
  guesses one. Until a step is reported, only dots and the seconds.
- Once ready, it folds into one quiet "Initialized session ›" line; click › to see each step and how long it took.
- A step before Coder's first words shows live with its seconds ("Reading owner preferences 8s ›"); a finished single
  command folds into "Ran a command ›".
- Later messages on an awake machine: just the dots and the seconds. The old "Starting Coder's machine… / Working…" line
  is gone. Gloopy's chat is unchanged.

## 2026-11-16: Coder starts faster (your word: approved, the two speed fixes)

On the branch, not live yet. Not tried in the browser yet: it needs your test.

- **Before Coder's machine is asked** (was 1.5-2 s): the GitHub sign-in, settings, environment and memory are now read
  the moment the message arrives, and Coder no longer reads every chat to count the busy ones (there is no limit set).
  The times of each little step are now kept too (`w.*` in the step times), so the next live test shows what is left.
- **A new chat's first clone** (was 3.7 s, then 2.1 s more): it asks GitHub once instead of twice and takes only the
  newest commit; the rest of the history (50 commits, as before) comes in the background a moment later, and "See
  changes" waits for it. The network gate starts while the clone runs, and extra repositories clone at the same time.
  New step times (`m.repos`, `m.gate`, `m.room`, `m.box`, `m.setupEnd`) show where the rest goes.
- **Expected:** "asked" around 0.3-0.6 s; a new chat's clone around 1-2 s; clone-to-ready shorter by the gate's start.

## 2026-11-16: Coder's answer frees the message box sooner (your word: approved)

On the branch, not live yet. Not tried in the browser yet: it needs your test.

- **The problem:** live, the answer came at 6.3 s, "saved" at 10.7 s, but the message box was only free at about 14 s.
  The "show the answer early" step never fired, because the answer had already arrived on an earlier check.
- **Now:** as soon as Coder's machine has sent the answer, the page frees the box and the save starts in the background
  at once. The page checks again every 0.3 s while the answer is coming in or being saved (1.5 s otherwise).
- **A quicker save:** a message that changed no files skips the commit step and GitHub entirely; the save reads and
  writes its records together; memory and the waiting line are only rewritten when they changed; tidy-up happens after.
- **Unchanged:** Undo, Rewind, the unpushed count, the Push button, and messages sent while it saves (still sent once).
- Expected: box free about when the answer shows (~6.5 s instead of ~14 s); "saved" about 2 to 3 s sooner.
- Tests: SV1 to SV4.

## 2026-11-16: Coder pushes at a stopping point, and stops asking GitHub on every message (your word: approved)

On the branch, not live yet. Live after "merge and deploy". Not tried on Fly.io or GitHub yet: it needs your test in the browser.

- **No push after every message.** Like Claude Code's cloud sessions, each message's work is now saved (committed) on
  Coder's machine only, and the answer is done right away. That saves the 4 to 5 seconds the push took at every turn's end.
- **When it is pushed:** when Coder decides the work is at a stopping point (its new `push_branch` tool), when you say
  "push" or press the new **Push** button (next to See changes, it says "Push · 2 unpushed"), before Create PR, at the end
  of any job from GitHub (auto-fix, @coder, a review), before you delete a chat, and as a safety net in the background
  once 5 commits or 30 minutes are waiting. The chat then says "Pushed to the branch …" (it used to say "Saved to the
  branch" every time).
- **Nothing is lost:** See changes shows the unpushed work from Coder's machine. Undo and Rewind still work (they push
  too). Fly.io's monthly clean-up never removes a machine's disk that still has unpushed work. If a delete can't push
  first, the chat is kept and you're told.
- **No check with GitHub on every message.** Once the chat's copy of the repository is on its branch, Coder uses it as
  it is. It looks at GitHub again only on the chat's first message, for jobs started from GitHub, or when auto-fix moves
  the chat to another branch. That saves a second or two at the start of each message.
- Tests: PL1 to PL3 (and CD10 now checks the Push button).

## 2026-11-15: The machine is ready in seconds, and the box is free as soon as the answer shows (your word: approved)

On the branch, not live yet. Live after "merge and deploy". Not tried on Fly.io yet: it needs your test in the browser.

- **Why picking the repository early didn't help.** A new chat's machine was made on a new disk, and the server Fly.io
  put it on first had to download Coder's 6.9 GB image (about a minute). Starting 15 seconds early only took those 15
  seconds off.
- **Spare machines.** Coder now keeps one spare machine ready (already downloaded, then stopped, so it costs only its
  disk). A new chat takes it, gets its own lock key, and starts in a few seconds. A new spare is made right away in the
  background. Spares from an older Coder version, or older than 7 days, are removed and made again. The number of spares
  is a setting (`CODER_FLY_SPARES`, 0 to 5; 1 by default). Each chat still has its own machine and disk.
- **Coder asks the machine sooner.** The 3.6 seconds before the machine was asked were mostly about twenty storage
  reads done one after another. They are now done together.
- **The box is free as soon as the answer shows.** The save to the branch (commit, push, checks) finishes in the
  background, and "Saved to the branch" still appears when it's done. A message you send meanwhile waits in line and goes
  out right after the save, once.
- Tests: SP1 to SP5, QS1 to QS4.

## 2026-11-15: Coder's chat looks more like Claude Code on the web

- While Coder starts on a message, a grey line says "Working… 3s" (or "Starting Coder's machine… 12s") and counts the seconds, instead of three dots.
- Under each of your messages: "✓ Just now" (then 2m ago, 1h ago…), a copy button and a rewind button (it opens the rewind window for that message). Under Coder's answers: copy, thumbs up, thumbs down (they only light up on your screen; nothing is sent) and the time.
- While Coder works, the message box says "Enter to send, Ctrl+Enter to queue for later". Messages still wait in line as before, and Stop stays.
- On a wide screen, a panel on the right shows the chat's Environment (environment, repository, branch), Context and Connectors (how many are on). Click one to open its window. The small button at the end of the top bar hides or shows it, and your browser remembers.

## Waiting on you (noted 2026-11-06, your word: "Note it, i will do it later")

- **Delete the "gofarther-ml" tunnel in Cloudflare.** It linked the old open AI model server (Ollama) to model.gofarther.dev. Its address is already deleted, so nobody can reach it, but the computer running it is still on. In Cloudflare: Zero Trust, Networks, Tunnels, gofarther-ml. Its Connectors tab shows which computer it runs on. Delete the tunnel, and stop Ollama on that computer if you don't need it.
- Only when you add a new person to Coder (added 2026-11-15): check that Supabase's "Confirm sign up" email shows the code. A brand-new email gets that email, not the one you get. In Supabase: Authentication, Email Templates, Confirm sign up: it needs `{{ .Token }}` in it. If it only has a link, add the code.
- Only when you want automatic code reviews (added 2026-11-07): in GitHub's settings for the gofarther-coder app, tick the "Pull request" events and set "Checks" to read and write. `@coder review` comments work without this.
- **Connect Linear on jessica.gofarther.dev (added 2026-11-11, "note it for later im not home").** Linear's login has a "Verify you are human" check that only you can do.
  1. Sign in at jessica.gofarther.dev as the test account.
  2. Go to Connectors, Discover, Linear, Connect.
  3. Press Approve, then Continue with email with the test account's address, tick the human check and type Linear's code.
  4. Tell me, and I'll check it shows ✓ with its tools.
- **Change the test account's password (added 2026-11-11):** it was in the chat.
- Only when you want the apps in the stores (added 2026-11-07): an Apple Developer account ($99 a year) and a Google Play Console account ($25 once).

- **To go over later (your word, 2026-11-15: "this is something we are gonna go over later on, note it"): permission rules.** In Coder they're kept on our server, one list per repository, opened from the gear menu (or /permissions for the mode). In Claude Code they live in settings files (yours, and the project's .claude/settings.json). We'll decide together how ours should work.

## 2026-11-15: Coder can rename a chat, and so can you

In the live test you told Coder "hey, name this chat testing" and it had no way to. Now it does, like Claude Code renaming its session: Coder has a rename tool, the chat shows a "Renamed chat" step ("This chat is now named “testing”."), and the new name shows in the sidebar and the top bar. You can rename it yourself too: the small ▾ next to the chat's name in the top bar has Rename; type the new name, Enter saves, Esc cancels. Names are 1 to 80 characters. A job started from GitHub can't rename the chat. Not yet tried live in the browser; not deployed.

## 2026-11-15: A faster first message, and a message is never lost (your word: "a")

On the branch, not live yet. Live after "merge and deploy". Not tried on Fly.io yet: it needs your test in the browser.

- **No wait for the setup copy any more.** A new chat's first message took 97 seconds. Part of that was Coder waiting
  while Fly.io saved a copy of the setup. Now Coder starts at once, and the copy is saved after that first answer, in
  the background.
- **The machine starts when you pick the repository.** It's warming up while you type, so the first message doesn't wait
  for it. If you never send a message, it stops by itself after the usual 10 quiet minutes. It still uses the big
  16 GB machine (your "a").
- **Your message is never lost.** When a job is lost (the machine restarted), your message stays in the chat, above
  the error. Before, only the error stayed.
- **No more endless "…".** If a job is lost while your message is still being sent, the page shows the error right
  away, without reopening the chat.
- **Answers show sooner.** Coder's answer appears as soon as it is written, before the save to GitHub finishes.
- **Step times.** Each message now records how long each step took (machine start, clone, setup, Grok's answer, the
  save), so we can see where the seconds go.
- Tests: FS1 to FS6, and CD152, CD153, CD192 updated.

## 2026-11-15: The typewriter plays on the new-chat page (your words: "put the writer there too, doing funny stuff", "instead of fix bug put funny words")

- On the "New chat: pick a repository" page, Coder's typewriter now sits above the title and types all the time.
- It types funny words, a new one each line: hi mom!, eat pie, lol wut, brb nap, oh no!!, yay tea, cat bug, wow ok!, big oof, ship it.
- A red "ding!" pops at each new line. Every 10 seconds it hops, wiggles and tosses a crumpled page. Hover over it and it jumps.
- The small logo in the sidebar and chat bar is unchanged (still "fix bug"). People who turn off motion see it still.
- Checked: screenshot of the real page with these files, a recorded clip, the logo tests (11) and the full suite (1234 passing).

## 2026-11-15: Coder talks like a general assistant (your words: "more like an assistant in general … don't eliminate any of the things that we have added")

On the branch, not live yet.

- **Only the opening changed.** It used to say "You are Coder, a software developer…". Now it says "You are Coder, the owner's assistant. You help with whatever they ask: questions, ideas, writing, research, planning and hands-on work", and that it also has its own machine with your project.
- **New "How you help" lines:** work out what you want first (a question gets an answer, small talk a friendly reply, a task gets done); no tools unless the message needs them (no looking through the project to answer "hey"); short answers for simple things; when you ask how to approach something, it answers first and waits; honest rather than agreeable.
- **Every rule we added before is still there, word for word:** tools, files, background commands, scratchpad, privacy, git, pull requests, keys, environment, style requests, how it finishes. The coding steps now say "when the work is code".
- Test: LK7. All 354 tests that read Coder's instructions pass.

## 2026-11-15: The empty chat no longer says "What should we work on in ?" (your word: "fix")

On the branch, not live yet. Live after "merge and deploy".

- Seen in the live sign-in check: when a chat's repository wasn't known yet (no repository picked, or the chat still
  loading), the empty chat asked "What should we work on in ?".
- Now it asks **"What should we work on?"** until the repository is known, then **"What should we work on in
  owner/repo?"** as before.
- Test: TW10 (a real browser: the question while the chat loads, then with its repository). TW2 updated.

## 2026-11-15: Sign-in is a code we email, no password (your words: "no passwords , just email codes pls")

Live on gofarther.dev (deploy 194, your words: "ok yes"). Checked live, with no Grok call (sign-in doesn't use Grok):

1. **Sessions from before:** the test browser stayed signed in after the deploy, and Coder answered as usual. Nobody has
   to sign in again.
2. **The new card:** in a fresh browser, only the email box and **Email me a code**. A real code went to the test
   account. **Send a new code**, pressed at once, got Supabase's own "For security purposes, you can only request this
   after 57 seconds.", so no second email was sent.
3. **The code you sent me:** it signed in and Coder opened. Coder answered with the session's proof and refused the same
   session without it.
4. **A window left open from before** (checked on my side against the new server, not live): its old card still signs
   in. Its "Create an account" works too, and whatever is typed in the password box is ignored.

Not tried live: **Use another email** (it only changes the card; tested on my side), a brand-new email (needs another
inbox), and the limit of 5 codes (it would send 5 emails).

- **The card asks only for your email.** Press **Email me a code**, type the code from the email, press **Sign in**.
  There is no password box any more.
- **New here? The same card.** A new email's first code makes its account, so the separate "Create an account" is gone.
  Only the accounts allowed to use Coder can use it, as before.
- **On the code step:** **Send a new code** sends another one to the same email (the card says "We sent a new code."),
  and **Use another email** goes back to the email.
- **Just as safe as before:**
  - The code only works with the 15-minute ticket this page gets when the code is sent, and Coder's server still adds
    its proof to every session it makes. A session made straight at Supabase, with an old password or with a code asked
    there, still can't use Coder.
  - Wrong codes: 5 tries per email every 15 minutes, as before.
  - New: codes sent are limited too, 5 per email every 15 minutes ("Too many codes for this email. Wait 15 minutes,
    then try again."). Supabase also makes you wait a minute between two codes for the same email, and the card shows
    its words.
- **Gone:** the password step, the scrambled copy of your password that Coder kept since 2026-11-06, and "Create an
  account". Your old password still exists at Supabase, but it opens nothing in Coder. The old saved copies
  (`signin-pin.json`) aren't read any more; they can stay or be deleted.
- **After it goes live:** you stay signed in (your session and its proof don't change). Reload any open Coder window to
  get the new card. A window from before still works: it still shows a password box, but what's typed there is
  ignored and the code is sent.
- **Only when you add a new person:** a brand-new email gets Supabase's "Confirm sign up" email, not the one you get.
  It needs the code in it (see "Waiting on you").
- The desktop and phone apps show gofarther.dev itself, so they get the new card too.
- Tests: CD86 to CD89 rewritten for codes only (sending the code from the email alone, the new limit on codes sent, a
  new email's first code making its account, the old sign-up address doing the same, the card with its new buttons and
  no password box). CD22 updated.

## 2026-11-15: Gloopy's chat uses Grok's cache, like Coder's (your words: "yes pls")

Live on gofarther.dev (deploy 193, your words: "yes pls"). Checked in the test account's Gloopy chat with Grok on Low,
with Gloopy's own numbers now that they are saved:

1. **The first message after the deploy:** 1,152 of 16,730 tokens cached, as expected (the instructions changed once):
   3.2 cents.
2. **The next message:** 16,640 of 16,746 tokens cached (99.4%): 0.85 cents, about a quarter of what the same message
   cost before.
3. **A message with a command step:** 33,408 of 33,750 tokens cached (99%) over its 2 calls: 1.8 cents.

The whole check: about 6 cents. In a longer Gloopy chat the saving per message is bigger in cents: at 100,000 tokens,
about 5 cents a message instead of about 20.

- **Before:** Gloopy's instructions held the time of day and its other details (its notes about you, your schedules,
  permissions, saved logins and the rest), made again at every message. So on the first call of every message Grok read
  Gloopy's whole chat again at full price. Its saved chat also shortened tool answers over 12,000 characters.
- **Now:** its instructions are the same at every message. The details are told in the conversation instead: all of them
  at the first message, then only what changed (the time at each message, your schedules when they change, and so on).
  Its notes about you are told again when its computer starts again (it is suspended when idle, not stopped, so that
  means after a deploy) or after a summary, as Claude Code does with its memory; Gloopy's own changes to them are in the
  chat already, and only Gloopy writes them. Long answers are kept whole. So each message's request starts with the last one's, and Grok's cache serves it
  (a test checks it byte for byte).
- **Pictures** stay out of the saved chat, as before: each browser step brings a screenshot, and keeping the newest few
  (as Coder does) would change an early part of the chat at nearly every job.
- **Its token use is saved** for each message now, as Coder's chats' is.
- **Your Gloopy chat:** the first message after the deploy reads it once at full price (the instructions change once);
  from then on it is cached.
- **Summaries:** Gloopy keeps its own. Once its saved chat passes 300 KB, its older messages are summarized before your
  next message (your newest three stay whole). Each summary means one message read at full price, as with Claude Code.
  With answers kept whole, it gets there a little sooner.
- **Tests:** `test/gloopy-cache.test.mjs` (8 new), and four older Gloopy tests updated (they looked for the details in
  its instructions).

## 2026-11-15: Gloopy's tools cost only when needed too (your words: "yes fix it too")

Live on gofarther.dev (deploy 192, your words: "ok yes"). Checked in the test account's Gloopy chat with Grok on Low, all
three passed:

1. **The note:** asked, without any tool, which tools are held back, Gloopy answered "monitor, pay, request_secret,
   schedule, stop_job, vault, webhook": exactly the seven, so its long chat switched at once.
2. **Loading one:** asked to load schedule and list the schedules, Gloopy answered "tool_search loaded schedule, and you
   have 0 schedules". No card, nothing changed.
3. **Calling one without loading it:** Gloopy chose to load it first ("I need the webhook tool's schema before I can call
   it, so I'm loading it now"), as the note tells it to, and the list then worked (0 webhooks).

- **Cost of the check:** about 20 to 30 cents, my estimate: 4 messages (one before the deploy, for a number that never
  came, see below). Gloopy's first call of each message reads its whole chat at full price, as noted below.
- **Found:** Gloopy's chat doesn't save how many tokens its messages used (Coder's chats do), so its costs can't be seen
  on the page or checked afterwards. It can be saved the same way as Coder's.

- **Before:** every call Gloopy made to Grok carried all 24 of its tools (about 9,900 tokens) and its instructions
  (about 2,600), before any of the chat.
- **Now:** the seven it rarely needs are held back: pay, vault, schedule, webhook, monitor, stop_job and the key request.
  Grok sees only their names in a short note, and loads one with tool search when it needs it. Once loaded, it stays for
  the rest of the chat, summaries included. Every call is about 3,200 tokens lighter (the tool search tool itself adds
  about 350), the same way as Coder's since this morning.
- **Your Gloopy chat** switches at its next message. Gloopy has one long chat, so keeping the old way for chats from
  before (as Coder does) would have meant it never got lighter.
- **If Gloopy calls one of them without loading it first** (it may, from what it did earlier in the chat): when what it
  sent fits the tool, the call runs, as Claude Code does; if not, it is told what is wrong and to load the tool first, in
  Claude Code's words. Nothing runs in that case.
- **Unchanged:** Gloopy's helpers (they never had these tools), its connectors (they keep their own search), and what
  each tool does.
- **Found on the way, not changed:** Gloopy's instructions include the time of day, which changes with every message, so
  the first call of each message can't use Grok's cache: Grok reads Gloopy's whole chat at full price each time (up to
  about 22 cents in a long chat). Coder had the same problem and it was fixed in round 4 by moving the changing parts
  out of the instructions. Gloopy also still shortens long tool answers in its saved chat, which Coder stopped doing
  yesterday. Both can be fixed the same way as Coder's, if you want.
- **Tests:** `test/gloopy-holdback.test.mjs` (11 new).

## 2026-11-15: Whole answers, mid-job summaries and lighter calls are live, tested with Grok on Low (your words: "ok , before you run the check , make sure the cost is right ABOUT the tools")

Merged into main and deployed (deploy 190: whole answers and pictures in the saved chat, summaries from the cache,
pictures stored on their own, tool definitions kept per chat; deploy 191: the lighter calls and the count fix below).
Then one test chat of canias7/testingforclaude with Grok on Low, six checks, all passed. For this test only, the
chat's window was set to 100,000 tokens, so the summary came at about 73,600 tokens instead of 441,600. That setting
was removed after; the test environment's other variables were not touched.

1. **A long file kept whole:** Coder made a 2,000-line file and read all of it (66,000 characters). A new chat, so
   nothing was in Grok's cache yet: 21,760 of 58,215 tokens cached (37%). 8.5 cents.
2. **The next message:** "Reply with only the word ok" was 37,376 of 37,540 tokens cached (99.6%), with that whole
   file still in the chat. Before, the saved chat cut tool answers over 12,000 characters, so this message would have
   read the chat again at full price. 1.9 cents.
3. **A picture:** Coder made a red 32×32 picture, read it, and answered "red". 4 calls, 151,424 of 152,474 tokens
   cached (99%). 8 cents.
4. **The picture in the next message:** asked not to read anything again, Coder answered "red" from the chat. The
   picture was stored on its own and fetched back exactly, so 38,272 of 38,502 tokens were cached (99%). 2 cents.
5. **A summary in the middle of a job:** Coder made three more 2,000-line files and read them together. That passed
   the summary mark, so before its next call to Grok it summarized the chat ("Conversation compacted"), as Claude
   Code does in the middle of a job. Then, as Claude Code does, it brought back the files it had read: the small
   script it wrote came back whole, and the four big files only by name (each over 20,000 characters). So it read the
   last 3 lines of each again and gave the three last lines, all right. 5 calls, 118,272 of 223,872 tokens cached
   (53%: the three files were new, and the chat after a summary starts fresh). 28.7 cents.
6. **After the summary:** asked which files it had read, Coder answered "big1.txt, red.png, big2.txt, big3.txt,
   big4.txt", right, from the summary. The chat was 12,638 tokens instead of about 120,000; 98% cached. 0.7 cents.

- **Lighter calls, measured on the code now live:** the fixed part of every call is about 8,000 tokens (Coder's
  instructions 2,500, its machine note 500, the 14 tools always sent 4,600, tool search 350), down from about 16,400.
  That is about 0.4 cents less on each cached call and 1.7 cents less on one that isn't cached.
- **Cost of the whole check:** about 50 cents of Grok on Low (15 calls).

## 2026-11-14: Summaries come mostly from the cache, and the Worker never holds a chat's pictures

Now live (see the entry above). Two follow-ups to the entry below.

- **Summaries, as Claude Code asks for them:** Coder now asks Grok for a summary with the conversation itself: the same
  instructions, tools and messages as its other requests, with Claude Code's summary instructions added at the end. So
  Grok's cache serves almost all of it, and a summary costs mostly cached tokens ($0.50 a million instead of $2.00):
  about $0.22 at the 441,600 mark, plus its answer. Before, Coder sent a plain-text copy of the chat, all at full price.
  - If Grok says even that request is too long, Coder leaves out the oldest steps and tries again, up to 3 times, as
    Claude Code does. The summary then says part of the chat isn't in it. If all 3 fail, the chat says "Conversation too
    long. Use Rewind to go back a few messages and try again."
  - If Grok answers with no words, Coder falls back to its old plain-text summary request.
  - The summaries made on Coder's server (Rewind's, and the last resort before a job) stay plain text: the server doesn't
    have Coder's instructions and tools.
- **The Worker's memory:** a Cloudflare Worker has 128 MB. With pictures kept in the saved chat, a chat with 24 pictures
  is about 20 MB, and I measured what the server held at once with one:
  - starting a message, saving a job, Undo and Rewind: 108 to 129 MB of memory for the code alone (200 to 275 MB all
    told), so these would have failed;
  - each request to Grok passing through the server: 108 MB.
- **The fix:** each picture is now stored on its own, and the saved chat only names it. Coder's machine sends a job's new
  pictures at its end and fetches them back at the next message, so Grok gets exactly the same bytes and the cache still
  holds. The server also passes requests to Grok on without unpacking them. Now each of those fits in under 48 MB,
  measured with the same 20 MB chat, and a test checks it.
  - If a picture can't be stored or fetched back, it is left out and the chat says so.
  - The page never downloads a chat's conversation, only its steps (checked).
- **Limits now** (instead of the ones in the entry below): a saved chat up to 8 MB of text, the server's last-resort
  summary past 6 MB, the copy saved while a job runs up to 4 MB.
- **Gloopy:** unchanged. The 500K window and the 92% stay as they are, waiting for your answer on a smaller window.
- **Tests:** `test/worker-memory.test.mjs` (new, 5: each server route run with a 48 MB limit), `test/autocompact.test.mjs`
  AC9 (the summary request and its fallbacks), and the files around them updated and passing.

## 2026-11-14: The saved chat keeps everything as sent, and long chats are summarized the way Claude Code does it (your words: "yes copy claude code")

Now live (deploy 190; see the 2026-11-15 entry at the top).

- **The cache:** after each message, Coder's saved chat used to shorten any tool answer over 12,000 characters and swap
  each picture for a note. So the next message's request no longer matched the last one from that point, and Grok read
  the rest of the chat again at full price. Now Coder saves the chat exactly as it sent it to Grok, as Claude Code's
  transcript keeps every tool result and picture. The next message starts with the last one, byte for byte. Pictures
  keep their limit: the newest 24, up to 18 MB. Your earlier pictures now count toward it too; the ones in your newest
  message always stay.
- **A big job never loses the chat:** Claude Code's auto-compact, copied with its numbers. Before every request to Grok,
  Coder counts the chat's tokens from what Grok said the last request used, plus an estimate of anything after it. At
  441,600 of Grok's 500,000 tokens, Coder summarizes the whole conversation. (Claude Code's rule: the window less 20,000
  kept for the answer is 480,000, and its cloud sessions summarize at 92% of that, a share they set for themselves. On a
  computer, Claude Code would wait until 467,000.) Grok is told in Claude Code's words, and the chat shows "Conversation
  compacted". Then, as in Claude Code, the files Coder was working on are read again (up to five). The plan file, your
  instructions and memory (fresh from disk) and the hooks come back too. If Grok ever refuses a request as too long,
  Coder summarizes and tries once more. After 3 failed summaries in a row, Coder stops trying for that job. If the chat
  fills up again within 3 steps, 3 times in a row, the job ends with Claude Code's "Autocompact is thrashing" message.
  The cache now breaks only at a summary.
- **Settings you can use** (Claude Code's, with Coder's names), in the chat's environment or the repository's settings:
  - `DISABLE_COMPACT`: turns off /compact too.
  - `DISABLE_AUTO_COMPACT`, or `autoCompactEnabled: false`: a full chat then stops with "Context limit reached".
  - `CODER_AUTO_COMPACT_WINDOW`: a window from 100k to 1M tokens. 200k makes Coder summarize at 165,600.
  - Not the percentage: as in Claude Code's cloud sessions, Coder sets it itself (92), whatever you set.
- **Your choice (2026-11-15, your word: "440k"):** Coder keeps Grok's full window and summarizes at about 441,600
  tokens, as above, not at 200k.
- **Limits I raised so nothing in between drops a big chat** (the Worker's ones since lowered again, with the pictures
  kept apart: see the entry above):
  - Coder's machine now takes 48 MB at once (was 8 MB).
  - The Worker keeps a Coder chat up to 40 MB (was 400 KB). It only summarizes before a job past 32 MB (was 300 KB), as
    a last resort.
  - The copy saved while a job runs can be up to 16 MB (was 4 MB) and leaves pictures out. If it is still too large,
    only that copy is skipped; the steps still go.
  - If the machine stops after a summary in the job, the Worker now saves the summarized chat. Before, it would have
    added that piece to the old chat.
  - Grok's own request limit (30 MB) is unchanged.
- **Gloopy:** unchanged.
- **Cost:** each message now sends long answers and pictures whole, so it has more tokens. Those tokens are at the
  cached price ($0.50 instead of $2.00 a million). A long chat can now grow to 441,600 tokens before a summary. Before,
  it was summarized at 450,000 characters, about 130,000 tokens with Coder's instructions and tools. At the top, one
  request is now about $0.22 when cached and $0.88 when not (about $0.07 and $0.26 before). Setting
  `CODER_AUTO_COMPACT_WINDOW=200k` keeps chats smaller if you prefer.
  - A summary now reads up to 1.4 million characters of the chat (it was 150,000), at full price: at most about $0.90.
    It is usually far less, because each tool answer goes in cut to 1,500 characters. And it only happens near the
    441,600 mark.
  - Claude Code's own summary request reuses the cached chat. Coder's sends a plain-text copy, so it isn't cached.
    (Copied since: see the entry above.)
- **Tests:** `test/autocompact.test.mjs` (new, 8). `test/cache-prefix.test.mjs`: CP9 (a long read, an @-file, a read's
  picture and yours, then the next message byte for byte) and CP10 (a summary mid-job, the only break).
  `test/live-save.test.mjs`: CD121b (the machine lost after a summary in the job). The files around them were updated
  and pass.

## 2026-11-15: Tools cost only when needed (your words: "make sure the cost is right ABOUT the tools, only calling them when necessary")

- **What every call to Grok carried before any of the chat:** about 16,000 tokens: Coder's instructions (about 3,000)
  and 20 tools (about 13,000). Six of those tools, the five environment tools and the key request (request_secret),
  were about 8,400 tokens on every call, though Coder needs them only when the network or a key is the problem.
- **Now:** those six are held back like web fetch, web search, the task tools and the others: Grok sees only their names
  in a short list, and loads one with tool search the moment it needs it. Every call is about 8,400 tokens lighter,
  about half of the fixed cost. Claude Code's cloud sends its own versions of these tools on every call; Coder doesn't, to
  save that cost.
- **Chats from before keep them** in their requests (taking them out would make Grok read those chats again at full
  price); new chats start without them.
- **Still sent every call:** bash, read, write, edit, grep, glob, ask_user and Coder's own GitHub tools (pull_request,
  review, undo and the others), about 4,600 tokens, as Claude Code sends its core tools.
- **Tests:** the tool-search list test, and the files that use these tools.
- **Fixed with it (2026-11-15):** when Coder counts a chat's size with no answer from Grok to count from (a chat's
  first request, or right after a summary), it counted every one of the chat's tools, the held-back ones too, though
  those are never sent until loaded: about 12,000 tokens too many. Close to the summary mark, that could make a second
  summary right after one, for nothing. It now counts the tools the request really carries. The summary tests now
  measure what a request carries first, so they hold whatever the tools weigh.

## 2026-11-14: Grok's cache: each tool keeps the definition it was first sent with

Now live (deploy 190; see the 2026-11-15 entry at the top).

- **What the live test showed:** after Coder loaded web_fetch and you said No on its card, the next message (a command,
  then Stop) had only 1,152 of 20,420 tokens cached. The same happened to the turn that answered your `!cat …` command
  after Settings' hooks were set back to none. 1,152 is what a brand-new chat's first call gets: Grok had nothing of the
  chat then.
- **What I found with a pretend Grok:** in those messages Coder sends each request as the one before it plus the new
  messages, byte for byte (the system message, the tools, the earlier messages). The No, the Stop, the machine starting
  again, the `!` command and the hooks change change nothing in it. So the live breaks came from Grok's side (its cache
  lost the chat while the card or Settings waited), or from a setting that changed a tool between the two messages.
- **The fix:** some settings did change the tools between two messages: the background limit in Settings, the command time
  limits, the output limits, background commands off, the network gate, web_fetch's cache time, a connector's description
  or its length limit. Each one made Grok read the whole chat again at full price. Now every tool keeps the definition the
  chat first sent it with, as Claude Code keeps its tools for a session. It is kept in the chat's record, so it also holds
  after a summary or a machine restart. A connector tool whose inputs changed is sent as it is now, and so are Coder's own
  tools after a deploy that changes them.
- **Still breaks the cache, unchanged (your call):** loading a tool with tool_search (Grok has no deferred tools, so the
  whole prompt is read again once); a tool result over 12,000 characters or a picture, which the saved chat shortens after
  the message; a deny rule on WebSearch or `CODER_ENABLE_TASKS` changing the system message; PowerShell turned on mid-chat.
- **Fixed after, as asked:** the bash tool's description is meant to say zsh when Coder's
  commands run in zsh (they do on Coder's machines unless `CODER_SHELL` says bash), as Claude Code's names your shell. It
  was given your `!` command instead of the machine's shell, so it never did. Now it says zsh. A chat's first message sends
  the right one and keeps it; chats from before keep what they sent until a new version of Coder's tool code, which this
  fix is, so each of them reads its prompt again once after the deploy.
- **Tests:** `test/cache-prefix.test.mjs` (new, 8), and the files around it all pass.
- **Cost:** nothing; it saves Grok reading a chat again after a setting change.

## 2026-11-14: Rounds 4, 5 and 6 are live on gofarther.dev, tested with Grok on Low (your words: "yes pls")

Merged into main and deployed (deploy 189). Then one test chat of canias7/testingforclaude with Grok on Low, ten checks,
all passed:

1. **Environment lookup:** Coder found "Live test 10 Nov"; opened, the step shows the answer as a table.
2. **Cheaper messages:** on the second message, 18,048 of Grok's 18,156 input tokens (99%) came from its cache.
3. **Long output:** `seq 1 300000` (1.9 MB) was saved to a file; Coder saw "Output too large (1.9MB)." with the start and
   end.
4. **Binary file:** read refused a `.zip` in Claude Code's words.
5. **No:** the fetch card offered "Yes, and don't ask again for example.org"; after No, the two reads beside it kept
   their results and the fetch was "not run".
6. **Stop:** Stop cut a running command (exit 137); asked afterwards, Coder quoted Claude Code's "stopped while it ran"
   text.
7. **Card words:** "Permission rule Read(./notes/**) requires confirmation for this command." and "Coder requested
   permissions to read from …/notes/a.txt, but you haven't granted it yet."
8. **Environment window:** the Description row is there; the description isn't repeated at the top.
9. **Hooks get full paths:** Grok asked for `README.md`; the hook got `/data/work/testingforclaude-njpkw12i/README.md`.
10. **`.bmp` and `~/`:** `t.bmp` refused as a binary file; `~/.bashrc` refused as outside the project.

- **Found, being looked at:** the cache misses once more than it should after Coder loads a tool through tool search,
  and once after Coder answers your own `!` command (1,152 of about 20,000 tokens cached on those messages, then back to
  98-99%). A helper is reproducing it on my side, without paid calls.
- **My test script's mistake, not Coder's:** my last check was sent while Coder was still answering my `!` command; its
  card waited, the job paused after 5 minutes as designed, and answering the card finished it.
- **Cost:** about 15 Grok messages on Low.

## 2026-11-14: Round 6: Claude Code's way on the open questions (your words: "do what claude code does")

On my branch with rounds 4 and 5, not deployed yet. Four helpers, each with follow-ups. All 1,181 tests passed after
merging.

- **After No or Stop:** Coder's record gets Claude Code's line "[Request interrupted by the owner for tool use]". Stop
  while Grok is still writing cuts the answer off and drops it. Stop during your own `!` command keeps the command in
  Coder's memory of the chat, but not its output. Stop on a card that waited while the machine slept tells each
  unanswered step you don't want it done right now.
- **Auto mode:**
  - If the safety checker can't answer ten times in a row, steps already running finish and keep their results, and the
    rest are skipped in Claude Code's words. Commands still running move to the background.
  - After 3 blocks in a row (or 20 in a chat), Coder no longer pauses: it asks you about the blocked step, in Claude
    Code's words, and your Yes starts the count again.
  - If you change the mode while a step is being checked, you get that step's normal card.
- **Checks before your hooks:** read, write and edit now check their input before your hooks or any card, in Claude
  Code's order and words, so a step that would fail anyway never asks you. New checks from Claude Code:
  - device files and pipes are refused;
  - edit says "Did you mean …?" for a missing file;
  - a file must be read first when reading it would need your approval;
  - an edit that breaks `.claude/settings.json` is refused;
  - tokens or keys written into Coder's memory file are refused;
  - `.bmp` and `.tif` pictures are refused, as in Claude Code (it shows png, jpg, gif and webp).
- **Paths:** read, write, edit and lsp treat `~` as Coder's home and ignore spaces around a path, like Claude Code. Files
  outside the project are still refused. Your hooks now get the file's full path.
- **Hooks:**
  - A hook with `if: "WebFetch(domain:…)"` now never runs, as in Claude Code; use `if: "WebFetch"` or no `if`.
  - PowerShell commands that write the chat's plan file no longer ask.
  - The once-per-round PostToolBatch hook sees each call as Coder wrote it.
- **Cards in Claude Code's words:** rules ("Permission rule X requires confirmation for this command"), plan mode
  ("Cannot write to … while in plan mode"), protected files, hooks that ask, WebSocket watches. Where no one can answer,
  Coder is told Claude Code's ask. The Environment window shows a description once. Coder no longer tells Grok "the
  permission mode is now …", because Claude Code doesn't.
- **Connectors:**
  - Coder speaks the newer connector version (2026-07-28) with servers that support it. It checks which version once,
    when it reads a connector's tools, as Claude Code checks once per connection.
  - A server that forgot Coder's session gets the call again once.
  - There are no long connector jobs ("tasks"), as in Claude Code's cloud.
  - Cards show a connector tool's display name.
- **Needs approval connector tools now ask in every mode, Auto included,** with Claude Code's line "Coder requested
  permissions to use <tool>, but you haven't granted it yet." Allow rules and hooks that run before a step no longer skip
  that question; set the tool to Always allow on the Connectors page instead. This reverses my 2026-11-11 note that Auto
  goes ahead.
- **Already like Claude Code, no change:** hooks may call any connector tool except one set to Blocked or switched off in
  the chat.
- **Kept on purpose:** an empty page number from Grok counts as none (Grok fills unused fields that way); Coder still
  names itself "Go Farther" to connector servers.
- **Cost:** nothing new; one extra quick check on the machine per write or edit.
- **Not tried live yet:** that's for the deploy.

## 2026-11-14: Round 5: the leftover differences (your words: "Yes pls")

On my branch with round 4, not deployed yet. Four helpers. All 1,136 tests passed after merging.

- **No and Stop keep finished steps:** when you say No on a card or press Stop, steps that already finished keep
  their real results. A step still running is told it was stopped while it ran; steps not started are told they
  were rejected, in Claude Code's words. A card left waiting saves the finished steps first, so answering it later
  never runs a search or a check twice.
- **Hooks at the same time:** your PreToolUse hooks for a reply's read-only steps now run side by side. A read,
  write or edit your deny rules block is refused before your hooks run, as in Claude Code. PowerShell still runs
  one step at a time: Claude Code does the same (that finding was wrong).
- **Cards in Claude Code's words:** read, write, edit, grep and glob cards now say "Coder requested permissions to
  read from …". Question cards hold back previews over 2,000 characters with Claude Code's line. The plan card
  says "with a changed input" only when a hook really changed it. "Exited Auto Mode" is told only when Auto ends.
- **Environment window:** each environment's description is a row you can edit.
- **File rules and hooks:** a hook's `if` on a file counts from the folder Coder is working in and compares the
  whole path, as Claude Code's. Searching the project under a `Read(**)` deny rule now runs and finds nothing
  (it used to refuse). Commands that write the chat's own plan file don't ask any more.
- **Connectors:** a connector's question card can show the connector's own title; Coder answers a connector that
  asks which folders it works in; a connector's long task that needs your input is cancelled, as in Claude Code's
  cloud; a broken answer stream is picked up where it stopped; the newest connector version (older ones still
  work).
- **Web fetch:** its card for a site offers "Yes, and don't ask again for <site>".
- **Tool search:** tools Grok got at the start of a chat stay for the whole chat, as in Claude Code.
- **Cost:** nothing new. Fewer repeat paid calls (no second search or check after a pause). One extra tiny
  Worker request per connector call.
- **Not tried live yet:** that's for the deploy.

## 2026-11-14: Round 4: your choices (your words: "On yes start", "yes pls do both")

On my branch, not deployed yet. Five helpers, then two extras you said yes to. All 1,109 tests passed after merging.

- **A bug fixed:** saving the Environment window no longer changes a value with a backslash before "n" (like
  `C:\new\tmp`, or a key written with `\n`). Every value now comes back exactly as saved.
- **Environment lookups show as a table** in the chat (the design is ours: Claude Code doesn't publish its table's look).
- **Cheaper chats:** Coder's opening instructions to Grok now stay exactly the same for the whole chat, as Claude Code's
  do. What changes (the folder, the date, the repo's instructions, Coder's memory) goes into the chat as short notes,
  only what changed. So Grok keeps reusing what it already read. Changes to the repo's instructions or memory reach
  Grok after the chat's machine restarts or after a summary, as in Claude Code.
- **Hooks:** hooks can call your connectors ("mcp_tool" hooks). A card now shows at once while your permission hooks
  run, and whichever answers first wins ("Allowed · by your PermissionRequest hook"). In GitHub jobs your permission
  hooks get to allow or refuse before Coder refuses.
- **File rules match exactly like Claude Code's:** `Read(src/*)` only matches that place; letter case doesn't matter;
  `Read(**)` refuses each file instead of taking the read tool away; relative rules count from the folder Coder is in.
  Coder's own plan file under `.claude/plans` no longer gets the "protected file" card.
- **Long command output** is saved to a file, and Coder sees its start and end, as Claude Code does (it used to be cut).
- **Write and edit** refuse UTF-16 files and files with null bytes; **read** refuses Claude Code's 121 binary file
  types (`.zip`, `.db`, `.bin` …) in its words. Coder still shows `.bmp` and `.tif` pictures.
- **Small ones:** the background-update heading when news arrives with your message; the shell setup lines and web
  fetch's "proxy refused the connection" are Claude Code's; Coder's own Accept edits note is gone.
- **Found wrong, no change:** Claude Code's cloud shows no startup warning for broken rules (it only logs them), so
  Coder keeps warning when you save one.
- **For you to decide:** should hooks from a repository's settings be allowed to call your connectors without asking
  (Claude Code's cloud allows it)? Should a hook be able to call connector tools that normally ask first, including
  real-money ones, without a card (Claude Code only stops tools set to Blocked)?
- **Cost to know:** each existing chat re-reads everything once after the deploy, then the savings start.
- **Not tried live yet:** that's for the next deploy.

## 2026-11-14: Round 3 is live on gofarther.dev, tested with Grok on Low (your words: "On yes start")

Merged to main and deployed. The first deploy stopped at its own test run: one new test (SR15) expected a file its own
user couldn't read, which holds when tests run as root but not on GitHub's runner. I fixed the test (not Coder) and the
second deploy passed. Tested live in one new chat on the test repo, with Grok on Low:

1. **grep and glob in a subfolder:** glob with the pattern `a/*.txt` inside the folder `deep` found both files.
   Before round 3 it said "No files found". Passed.
2. **Several steps at once, in Auto, with quick searches:** one reply read README.md, listed the .md files and made two
   quick web searches; all four worked, and xAI took the quick search (one search each, with links). Passed.
3. **Tool search after the shorter answer:** Coder loaded the task tools, then created the task and ticked it
   (Tasks 1/1 done). Passed.
4. **A new message closes a waiting card:** a command card was left alone until the job paused after 5 minutes; then
   I sent "Never mind, don't run it". The card showed "Closed · you sent a new message before answering", the step
   "not run", and Coder answered at once ("skipped"). Passed.
5. **Claude Code's words for a risky delete:** `rm -rf $CODER_TEST_UNSET/` got Claude Code 2.1.325's full text (the
   variable could be empty and become `/`; how to rewrite it safely) on its card. Passed.
6. **The Environment window** shows the new Repositories row. Passed.

Nothing new to fix. Cost: about 10 Grok calls on Low, 2 quick searches and a few safety checks.

## 2026-11-14: The third check against Claude Code's docs, fixed (your words: "yes pls all of that")

On my branch, not deployed yet. Six checkers compared our tools with Claude Code's newest docs and program, and seven
helpers fixed what they found. Then two more checkers read every docs page and about 1,500 changelog entries for
anything missed (that list is waiting for your answer, below).

- **grep and glob:** a search inside a subfolder with a folder in the pattern (like `src/*.js`) now finds the files.
  A folder Coder can't open gives Claude Code's error instead of "No files found".
- **Your extra working folders** now work with read, write, edit, grep, glob and lsp (never their `.git`), and your
  "deny" and "ask" rules apply there too. Before, Coder was told it could work there but its tools refused.
- **Allow rules like `Read(*)` or `LSP(*)`** now cover only the working folders, as in Claude Code 2.1.325, and saving
  one shows Claude Code's warning. The plain tool name still covers everything.
- **lsp:** its instructions and hover answers have Claude Code's blank lines back; its card uses Claude Code's words.
- **Several steps at once:** when Grok asks for several read-only steps in one reply (reads, searches, web pages, web
  searches, read-only commands and connector tools), they now run at the same time, as in Claude Code. A step that
  changes something runs alone, in order. Also fixed on the way: in Auto, read-only commands no longer start before
  the safety checker has answered.
- **Web search:** 200 searches per message, fresh each message, as Claude Code's cloud (was 200 per chat, refilling
  100 an hour). New quick/full choice: quick is one search and Coder is told to use it by default; full is up to 8,
  as before. Empty page reads, long error messages and one "not run:" fixed. Coder now has Claude Code's line about
  never guessing web addresses.
- **Cards:** in the first 5 minutes a message still waits behind a card. Once the job has paused, a new message closes
  a waiting permission or plan card (Coder is told it didn't run and nobody refused it) and is answered at once, as in
  Claude Code. Stop on a paused card uses Claude Code's words. Words you type with Yes reach Coder exactly as typed.
- **Cheaper mode changes:** the mode instructions moved out of Coder's fixed opening into the chat, as Claude Code does,
  so switching modes no longer makes Grok re-read the whole chat at full price. The plan-mode reminder now comes in
  full the first time and every 5th message, with a one-line reminder in between.
- **Environments:** hooks and rules can use Claude Code's names (`mcp__claude-code-remote__…`). After a move, Coder is
  told whether the machine really took the new network. Update refuses the same setting names as create. The setup
  script now starts in the folder above the repositories, as Claude Code's (`cd <repo-name>` first); scripts saved
  before today keep starting inside the repository until you edit them. The Environment window shows and edits which
  repositories each environment is for, and archiving warns that its keys stay in running chats.
- **Tool search:** each loaded tool's instructions now go to Grok once instead of twice: about 20,800 characters
  (8,300 tokens) less per message with all 12 loaded. No more limit of 40/80 connector tools (only Grok's own 350 per
  request when tool search is off). Coder gets Claude Code's words when a connector leaves, comes back, waits for
  sign-in or fails, and a failed connector's tools aren't offered. New setting `CODER_MAX_MCP_DESCRIPTION_LENGTH`.
  The /docs page has a Tool search section.
- **Connectors can ask you things**, as in Claude Code: a card names the connector; fill in its fields and Submit, or
  Open link, finish there, then "I'm done, continue"; Decline refuses. What you type isn't kept in the chat. Your hooks
  can answer or block these questions.
- **Copied texts:** a checker compared about 500 texts we copied from Claude Code with its program and found 22 that
  had lost blank lines or sentences, or had older wording. All are fixed now (the safety refusals for risky deletes,
  auto mode's messages, the PowerShell instructions, the note about changed files, and others).
- **Costs to know:** a quick search is about half a cent, a full one up to about 4 cents (xAI's prices), plus Grok's
  tokens. A long chat can now make more searches in total (200 every message). The search note adds about 110 tokens
  per message. A connector question card keeps the chat's machine awake while it waits (up to the call's 30 minutes).
  If a card pauses the job, steps that ran next to it run again when it resumes (a web search can be paid twice).
- **For you to decide:** keep or drop Coder's own note for Accept edits mode (Claude Code has none); whether Gloopy
  should get the quick/full search and the per-message count; old setup scripts (they switch to the new folder when
  edited, or I convert them all now).
- **Tests:** about 120 new and many updated; after merging all eight helpers' work, the full test suite passed
  1,080 of 1,080.
- **Not tried live yet:** everything above. That's for the live test after you say deploy.

## 2026-11-14: Tool search and the last gaps are live on gofarther.dev, tested with Grok on Low (your words: "ok yes pls")

Parts 1 and 2 below are merged to main and deployed; the deploy's own test run passed. Tested live in one new chat on the test repo, with Grok on Low. A test hook wrote down each tool_search call and put a note in the chat, so every load could be seen.

1. **Held-back tools:** asked to make a task list, Coder loaded the task tool with tool_search (one call), then made the list with both tasks. The hook's note showed in the chat. Passed.
2. **Loaded tools stay loaded:** in the next message Coder did not load that tool again. It loaded only the one it didn't have yet (the tool that ticks a task, one call) and ticked the first task (1 of 2 done). Passed.
3. **The network note fix:** approving a change to only the description no longer shows "The environment changed: network …". Passed.
4. **Clearing the description:** the card showed "Description: Cleared", and approving it put the test environment back as it was. Passed.
5. **A read blocked by a rule:** with a deny rule on README.md, the read was not run, and Coder was told Claude Code's words: "File is in a directory that is denied by your permission settings." Passed.
6. Afterwards the hooks, rules, mode and the environment's variables were put back as they were.

Nothing new to fix from this test.

## 2026-11-14: Tool search, like Claude Code (the last gaps, part 2)

On my branch, not deployed yet.

- **Coder now holds back the tools it uses less often, as Claude Code does:** lsp, web_fetch, web_search, monitor, stop_job, the task-list tools, the plan-mode tools, and your connectors' tools. A note tells Coder their names. When it needs one, it loads it with a new tool, `tool_search`. Once loaded, a tool stays for the rest of the chat, including after a summary.
- **Always there, as in Claude Code:** bash, read, edit, write, grep, glob, ask_user, the environment tools, the key card, and Coder's own GitHub tools.
- **Smaller requests:** a chat's first request to Grok is about 17,600 characters shorter (about a quarter of the tool text). A GitHub job's is about 13,300 shorter.
- **Cost to know:** Grok keeps a cheaper saved copy of each chat (its cache). Each time Coder loads a tool, that copy is rebuilt once, from that point on. That's about 15 cents in a long chat of 100,000 tokens, and much less early in a chat. If that's ever a problem, Claude Code's own setting `ENABLE_TOOL_SEARCH=false` turns tool search off.
- **Existing chats** keep all their tools until they're summarized (Claude Code's rule). Connectors' tools are now always held back; before, that only happened when there were very many.
- **Not tried live with Grok yet:** whether Grok loads tools well. That's for the live test after you say deploy.
- **Tests:** 18 new, and the tests that listed the tools updated. The helper's full run passed 1,004 of 1,005; the one failure only happens in a helper's copy of the repo.
- **Both parts together:** after merging both helpers' work, the full test suite passed 1,011 of 1,011.

## 2026-11-14: The last small gaps from Claude Code's docs, part 1 (your words: "yes start on that")

On my branch, not deployed yet. You asked whether we got everything from Claude Code's docs for these tools. I listed what was still missing, and two helpers started on it. This is the first helper's part.

- **The email check now also covers the environment tools and the key card,** as Claude Code's newest check does. The refusal names the tool Coder called.
- **Hooks:** a hook that changes the file an lsp call looks at now gets lsp's "File does not exist" check. A hook's change to the result of the plan-mode tool or the older checklist tool is now checked like the rest. Both are copied from Claude Code's own program.
- **Rules like `Grep(docs/**)`:** my list said Claude Code matches these, but the helper checked and it doesn't. Claude Code's docs say: "A Grep(docs/**) deny rule doesn't stop Grep from searching docs." So nothing changed, and a new test pins it.
- **Wordings:** a read blocked by any Read path rule now says Claude Code's "File is in a directory that is denied by your permission settings." A plain lsp "ask" rule now says Claude Code's "Coder requested permissions to use LSP, but you haven't granted it yet."
- **Tidy-up:** four copies of the same error-message code are now one.
- **Tests:** 6 new, a few updated. The helper's full run passed 992 of 993; the one failure only happens in a helper's copy of the repo.
- **Differences that are still there, for you to decide:**
  - a `Read(**)` deny rule still takes the read tool away from Coder completely, where Claude Code keeps the tool and refuses each read;
  - Claude Code refuses a blocked read or write before your hooks run, Coder after;
  - the "ask" cards for read, write and edit use Coder's own wording, not Claude Code's "Coder requested permissions to read from <file>".

## 2026-11-14: The six fixes are live on gofarther.dev, tested with Grok on Low (your word: "Ok")

Merged to main and deployed; the deploy's own test run passed. Tested live in one chat on the test repo, with Grok on Low:

1. **A card left unanswered** (a command needing approval): after 5 minutes the job paused and the card stayed open. Clicking Yes picked the turn up again in 19 seconds; the command ran and Coder answered. Passed.
2. **Environment card, Approve:** the card waited inside the turn; the description was saved and Coder said so in the same turn. Passed.
3. **Environment card, Decline after a pause:** this card also paused after 5 minutes. Declining it then gave Coder "Denied by owner", and the message I had sent while it waited was answered right after. Passed.
4. **list_environments and get_environment** gave the names and the description. Passed.
5. **Question card with previews:** each option showed a small layout drawing, and there was a Notes box; my pick and my note came back to Coder. Passed.
6. **Plan mode:** Coder switched itself into Plan with no card (4 seconds), looked around, wrote its plan and showed the plan card. I said No with a note, and Coder answered "No changes: the plan was only a test and was not applied." Passed.
7. **Web search (one paid search):** Coder asked first, made one search (10 links) and answered "26.13.1". xAI took the new search settings with no error. Coder's records don't keep xAI's own count of searches, so the 8-search limit itself can't be seen from here.
8. **lsp:** a file with a type error gave "Found 1 new diagnostic issue in 1 file". Passed.
9. The test description was cleared again, so the test environment is as it was.

**Found and fixed (on my branch, not deployed yet):** approving a change to only the description showed "The environment changed: network Limited, from now on in this job.", though the network hadn't changed. Now only a network change is sent to running chats. New test EN15.

My test script also clicked a button that the page had just redrawn, once. That was a problem in my script, not in Coder, and it's fixed.

## 2026-11-14: lsp (code checking) like Claude Code's newest version (your words: "Fix base on Claude Code docs, please.")

On my branch, not deployed yet. Fix 6 of 6. lsp is the tool that asks a language server (a program that understands the code) for errors, definitions and the like.

- **The language servers stay on for the whole chat.** Before, they stopped at the end of every message and had to start cold again, and Coder forgot which problems it had already been told about, so old problems came back as "new". Now they keep running until the chat's machine goes to sleep, like Claude Code's.
- **Problems reach Coder after every step,** whatever tool it used, as in Claude Code. Problems that come in after Coder's last step reach it with your next message. Writes and edits no longer wait up to 20 seconds for a report.
- **The chat shows a row** "Found N new diagnostic issues in M files" each time, which you can open.
- **Like Claude Code:**
  - a file that doesn't exist is refused before your hooks run;
  - rules can name one lsp action, like LSP(operation:hover);
  - a server that can't start shows a warning once;
  - a server that is still starting isn't waited for;
  - no 10-minute idle stop.
- **Kept on purpose:** one lookup can't run past the job's time limit, because every Coder command needs a limit.
- **Tests:** 5 new and others rewritten. The helper's full run passed 930 of 932: the known helper-copy failure, and one Gloopy browser test that only failed while other helpers' test runs shared the computer and passes on its own.
- **All six together:** after merging all six fixes, the full test suite passed 986 of 986.
- **Good to know:** problems now come one step later, or with your next message, and the servers keep using memory until the chat's machine sleeps.

## 2026-11-14: Plan mode, the question card and the task list, like Claude Code's newest version (your words: "Fix base on Claude Code docs, please.")

On my branch, not deployed yet. Fix 5 of 6.

- **Coder can switch itself into Plan mode** with a new tool, enter_plan_mode, like Claude Code's EnterPlanMode. It needs no approval (Claude Code doesn't ask either). The chat shows that Coder went into Plan mode, the mode menu follows, and your hooks see it. It isn't offered in GitHub jobs.
- **The plan card:** words you type are now sent with every Yes, including "Yes, and use auto mode". Before, they were dropped for that button.
- **After a long chat is summarized,** Coder is reminded of its plan file once, in Claude Code's words, so it keeps working on the plan.
- **The question card** can show a preview for each option and has a Notes box, like Claude Code's. Answers can be much longer now (up to 32,768 characters), and an option with an empty name no longer shifts the picks.
- **Smaller ones:**
  - exit_plan_mode is hidden when your settings say to refuse instead of asking;
  - the plansDirectory setting is read;
  - "Exited Plan Mode" is told to Coder as its own note;
  - the Auto mode note uses Claude Code 2.1.325's text;
  - a wrong input gets Claude Code's exact error list.
- **Task list:** the setting CLAUDE_CODE_ENABLE_TASKS=0 switches to Claude Code's older single checklist tool, and CLAUDE_CODE_TASK_LIST_ID names the list. The page now titles the list "Tasks · 2/5 done", as Claude Code does.
- **Left as they are, on purpose:** the plan card's button names, renaming the chat after a plan, and the clear-the-chat option on approval. Those exist only in Claude Code's terminal or on claude.ai's own page, not in its cloud program.
- **Tests:** 11 new and many updated. While merging I updated one test to match the hooks fix: hooks no longer get an extra output field. The helper's full run passed 941 of 942 (the one failure only happens in a helper's copy). On the merged branch, all 380 tests in the affected files pass.

## 2026-11-14: Cards stay open until you answer, like Claude Code (your words: "Fix base on Claude Code docs, please.")

On my branch, not deployed yet. Fix 4 of 6.

- **Cards no longer run out.** Before, a card Coder was waiting on (a permission question, the plan's card, a question card, the key card or an environment card) closed when the job hit its 45-minute limit. Claude Code's docs: "Questions stay open until you answer them", and permission prompts "never auto-resolve on idle". Now:
  - an answer while the job is still running is used at once, as before;
  - after 5 minutes without an answer, the job pauses and saves where it was, so the machine can sleep;
  - whenever you answer, even hours later, Coder picks up at that exact step and goes on.
- **While a card waits:** messages you send wait in line and are read when Coder goes on. A message typed into a waiting question card counts as your answer. Stop closes the card. Rewind, Undo and deleting the chat close it too.
- **Environment cards wait in the turn**, like the key card already did. When you approve, Coder's server makes the change and Coder is told what changed, then goes on in the same turn. When you decline, Coder is told no and goes on. Before, the card ended Coder's turn and your answer came as a new message.
- **If you change your permission rules while a card waits,** a Yes runs the step under your new rules, so a new "never allow" rule still blocks it.
- **Gloopy and GitHub jobs work as before.**
- **Tests:** 11 new (the machine, the server and the page, including answering at the same moment the job pauses). The helper also ran the real page, server and machine with a stand-in for Grok in a browser. Not tried with real Grok yet: that's for the live test after you say deploy.
- **Your decisions:** the pause stays at 5 minutes (your words: "5 is fine"; Claude Code says "after a few minutes without activity"), and declining an environment card tells Coder "Denied by owner", the same as the key card (your words: "yes do that").

## 2026-11-14: Hooks and search, like Claude Code's newest version (your words: "Fix base on Claude Code docs, please.")

On my branch, not deployed yet. Fix 3 of 6. Hooks are your own scripts that run before and after Coder's actions.

- **A hook that changes a tool's result** (PostToolUse) is now checked like Claude Code checks it. If the new result has the wrong shape for that tool, Coder keeps the real result and is told why, in Claude Code's words. Before, Coder took almost anything.
- **A hook that changes what Coder is about to do** (PreToolUse, or a hook that answers a permission question) is now checked before the action runs. A bad change is refused in Claude Code's words ("failed schema validation" or "the tool refused"), and nothing runs.
- **Connectors, the environment tools and the key card take any change from a hook**, because in Claude Code these are connector tools that check their own input when they run. A bad change then gets that tool's own refusal. I fixed this part while merging: the new hook check had been refusing changes to the environment tools too early. A new test covers the key card.
- **Hooks now get Claude Code's result shapes** for read, write, edit and stop_job, and the extra `output` and `code` fields are gone except for bash and powershell.
- **grep and glob:**
  - a wrong value now gets Claude Code's exact error list;
  - a glob pattern starting with `~/` is taken literally, as Claude Code does;
  - a search killed partway now says its results are incomplete;
  - the "fixed input" note only shows when the call worked;
  - a plain "Read" rule now only affects read, not grep, glob or lsp. That is how Claude Code behaves, and the helper checked it in Claude Code's own program.
- **Tests:** 9 new for hooks and search, plus my new key-card test; the helper's full run passed 935 of 936 (the one failure only happens in a helper's copy of the repo).

## 2026-11-14: Web tools and the email check, like Claude Code's newest version (your words: "Fix base on Claude Code docs, please.")

On my branch, not deployed yet. Fix 2 of 6.

- **The email check is Claude Code's newest one (2.1.325).** Coder is refused, in Claude Code's words, when it would put your account's email next to something that names a program to a website (like a User-Agent). It now also checks:
  - scripts a command runs (up to 8 of them),
  - new patterns: identity=, --identity, mailto=, a From: header, and SEC EDGAR's,
  - lines that read git's email setting,
  - what write and edit put in a file,
  - a web page's address,
  - connector calls.
- **Plan mode with Plan's checker on:** fetching a web page now goes to the checker instead of asking you, like Claude Code. A rule that says "ask" still asks.
- **Web rules:** a WebFetch(*) rule now means the whole tool, like Claude Code. A WebSearch(query:…) rule matches a search's exact words.
- **Searches:** one web_search call can now make up to 8 searches (it was 2 rounds), like Claude Code's limit of 8. In a GitHub job, searches have their own count that doesn't refill, which is Claude Code's way when nobody is watching. When nobody can approve a search, Coder gets Claude Code's message.
- **Shared Claude chat links (claude.ai/share)** are answered without opening them, as Claude Code does.
- **The page reader thinks at the chat's own effort** (it was always Low).
- **Wrong inputs:** when a web_fetch or web_search value is wrong, Coder gets the same error list Claude Code gives. The helper checked 38 inputs against Claude Code's own code, and all matched.
- **Costs to know:** a chat on High effort now pays more for each page read; one search call can make up to 8 searches; and Plan mode with the checker makes a checker call for each page fetch.
- **Not confirmed yet:** whether xAI really stops at 8 searches when it's told to search one at a time. That needs one paid live search, so I'll check it in the live test after you say deploy.
- **Tests:** 15 new (7 email, 4 search, 4 fetch) and others updated. The helper's full run passed 941 of 942; the one failure only happens in a helper's copy of the repo. On the merged branch all 86 related tests pass.

## 2026-11-14: Environments work like Claude Code's (your words: "Fix base on Claude Code docs, please.")

On my branch, not deployed yet. This is fix 1 of 6 from the recheck against Claude Code's newest docs (the other five helpers are still working).

- **The setup script runs once per chat machine.** It runs at a chat's first message, or when a chat gets a fresh machine. In a chat that has already started, it no longer runs again when you change the script or the network, after 7 days, or after it failed. Claude Code's docs say a change to the script reaches a running session only when its machine is rebuilt. New chats still get your latest script. If the script changed after a chat's machine had its setup, that chat says so once.
- **Coder can list your environments** with a new read-only tool, list_environments, like Claude Code's.
- **Environments have a description.** Coder sees its own chat's description and can propose a new one (you approve it on the card). A new environment it proposes gets its reason as the description. The Environment window shows it.
- **Names can be up to 64 characters** (was 40), like Claude Code. A name you already use is refused instead of getting a number added.
- **One key per website.** Adding a second key for a website that already has one is refused, and the message names the key that's there.
- **Blocked websites:** Coder's notes no longer send it straight to "add this website to the list". Like Claude Code, it first decides where a change belongs (this environment or a new one), and the block message names no tool.
- **Your hooks see the call first:** the environment tools now check their inputs after your PreToolUse hooks, as Claude Code does for these tools, so a hook can see, block or fix a bad call.
- **Tests:** 3 new environment tests (the list, checks after hooks, the setup running once) and the old ones updated. On the merged branch the 84 environment-related tests all pass. The helper's full run passed 927 of 930: two it fixed and reran (they pass), and the known one that only fails in a helper's copy of the repo.

For you to decide: should you be able to edit the description yourself in the Environment window? Right now it only shows it, and Coder proposes changes that you approve.

## 2026-11-14: The typewriter logo is red (your pick of 4 colours: "Yeah, the three")

On my branch, not deployed yet. Same typewriter, now red instead of teal, with a gold type bar so the strike shows against the red. It's red in all three places: the tab on the left, beside the chat's name, and big in an empty chat. All 9 logo tests pass (one now checks it's red).

## 2026-11-14: The typewriter logo, more real (your words: "lets make it a bit more real, like more present")

On my branch, not deployed yet. Same sizes and places as before (the tab on the left, beside the chat's name, and big in an empty chat), and it still types while Coder works.

- **Depth:** it's lit from the top left, with a shadow under it, rubber feet, and a fine outline so it stands out when small.
- **Real typewriter parts:** grips on the roller's knobs, two ribbon spools and the fan of type bars on top, and a black-and-red ribbon where the letters hit the paper. The ribbon lifts every time a type bar strikes, like a real one.
- **Real letters on the paper:** typewriter letters with little serifs, drawn as pen strokes so they look the same on every computer.
- **Every line says "fix bug".** If the lines said different words, the text would jump back each time a line finished. With the same line every time, the typing loops forever with no jump.
- **Tests:** all 9 logo tests pass, one of them new. The motion test now also checks the letters, the spools and the ribbon end each line exactly where they started.

## 2026-11-14: Coder's tools copied from Claude Code, and Coder's typewriter logo (your words: "start fixing and filling in gaps on those tools", "Do all the talk to you tools execpt for the notify one", and "make it in code, not an image")

On my branch, not merged or deployed yet. Nine helpers copied Claude Code's tools from its docs (and, where the docs say nothing, from Claude Code's own program), a tenth made the logo, and I put their work together. All 926 tests pass on my side.

**What changed, tool by tool:**

1. **grep and glob** are Claude Code's Grep and Glob: the same inputs, the same output in the same order, the same limits (250 results a page for grep, 100 files for glob) and the same notes when a result is cut.
2. **lsp** (going to a function's definition, finding where it is used, and so on) is Claude Code's LSP tool, for TypeScript, JavaScript and Python. Its language servers now stay running for the chat, so the second question is fast. After Coder edits a file, the problems the server finds are told to Coder the way Claude Code tells them.
3. **web_fetch** reads a web page the way Claude Code's WebFetch does: same redirects, same Markdown, a 15-minute copy of each page, and a big page can be read in parts. Kept as you said: it still refuses private network addresses, and the page reader still ignores instructions written in a page.
4. **web search** is now its own tool, like Claude Code's WebSearch. Each search is its own Grok call. A chat can do 200 searches, refilling about 100 an hour.
5. **ask_user** (the question card) is Claude Code's AskUserQuestion. The big change: the card now waits while Coder works, like Claude Code's. Your answer goes straight back to Coder in the same turn, instead of as a new message.
6. **The checklist:** Claude Code on the web has four task tools (create, look up, list, update) instead of one todo list, so Coder now has those four. The list is kept for the chat between messages. Gloopy keeps its own todo.
7. **Plan mode** is Claude Code's: Coder writes its plan in a plan file (kept beside the chat, never on your branch), and the plan card shows that file. You can edit the plan on the card before you approve it, and your edit is saved.
8. **request_secret** (the API key card) uses Claude Code's exact words, and the card now waits in the turn: once you save the key, Coder goes on right away.
9. **propose_env is gone.** Coder now has Claude Code's four environment tools instead: look up the environment, change it, make a new one, and move the chat to another one. Every change still shows you a card first, showing exactly what changes, and Coder's server checks it again when you approve.
10. **Coder's logo** is a small typewriter drawn in code. It's in Coder's tab on the left (in place of the laptop picture), beside the chat's name, and big in an empty chat. It types while Coder works: the keys go down, the type bar hits the paper, the carriage moves, and the lever sends it back at the end of each line.

**Two small fixes I made while putting them together:**

- The website side of Coder could not have started: the plan helper's file needed something only Coder's machine has. I split that file in two so the website only loads the words.
- A refused environment step showed its name twice ("update_environment update_environment"). It shows it once now.

**For you to decide (Coder differs from Claude Code here):**

1. Plan mode tells Coder one line of our own: "If the owner only asked a question, answer it in words, without a plan." Claude Code doesn't have it. Keep it or take it out?
2. Making a new environment still takes Coder's own network choice (none, limited or full). Claude Code's version doesn't have that choice. Keep it or take it out?
3. A web search can name at most 5 sites to stick to or skip. That's Grok's limit; Claude Code has none.
4. The logo also types one line when you point at it or click it (it types on its own while Coder works). Keep that?

**Cost:** what Grok reads about the tools on every call grew from about 20,000 to about 65,000 characters (about 11,000 more tokens a call). The four environment tools are about 27,000 of that, because Claude Code's descriptions for them are long. Grok's prompt cache makes the repeated part cheaper. And each web search is now a separate Grok call.
- **Your answer (same day):** keep the tools as they are, word for word: "Just keep it, because later on we're going to add more models. Later on we're going to add OpenAI and Anthropic models." (Claude Code sends the same long tool descriptions on every step too. It's cheaper there because Claude's cache costs less, 10% or 5% of the normal price against Grok's 25%.)

## 2026-11-13: Fixes 1, 2 and 3 and the docs page are live on gofarther.dev, tested on Low (your words: "yea merge and deploy it")

- **Deployed:** deploy 184, from main. It worked the first time (7 minutes).
- **Tested live in the browser, Grok on Low, on the test account:**
  1. **Fix 1, a plain message:** a new Coder chat on canias7/testingforclaude ran `git log --oneline -1` and said "Done.", with no errors.
  2. **Fix 1, the same message sent twice:** I sent the next message twice, 0.3 seconds apart, the way a browser does when its connection drops for a second. Both copies got the same answer back, the chat shows the message once, and its command (`echo dup-check-1113`) ran once.
  3. **Fix 2:** in Gloopy's tab, the gear's Settings opened Gloopy's own Settings (Permissions, Sites, Vault, Computer), not Coder's.
  4. **Fix 3:** I added DeepWiki for the test and set its Read Wiki Structure tool to Always allow. I asked Gloopy for two helpers at once, one for facebook/react and one for vercel/next.js. Both helpers used DeepWiki with no card, and Gloopy answered "facebook/react: React Repository Overview" and "vercel/next.js: Next.js Repository Overview" (47 seconds).
  5. **The docs page:** gofarther.dev/docs shows Read, Write, Edit, Bash and Connectors, with 37 links down the side.
  - No errors on the page or in either chat.
- **Everything put back:** DeepWiki is removed, so your connectors list is empty again, as it was before the test.

## 2026-11-13: Fixes 1, 2 and 3, and the docs page (your words: "fix 1 ,2,3, and yes do the docs live now for the tools we have done in the coder")

1. **A Coder message can't get stuck any more** (the note Gloopy's session left). If a message was sent twice (a browser does that when its connection drops for a second), or two went at once, the second could fail and put the chat back as it was before, so the first one's work never showed up. Coder's chats now start a message the way Gloopy's do:
   - the chat is marked as starting before the slow part, so another message waits in the queue
   - the same message sent twice runs once, and both copies get the same answer
   - a start that fails never undoes a newer one
   - a start cut off half-way is undone after a few minutes, and the chat tells you to send it again
   - the start finishes even if you close the page.
2. **Settings in Gloopy's tab:** the gear's Settings now opens Gloopy's own Settings there, the same as Gloopy's Settings button. Coder's Settings (background commands, disk and memory warnings, hooks, Auto mode) are in Coder's tab, as they do nothing for Gloopy.
3. **Gloopy's helpers use connectors:** they get the connector tools you set to Always allow, the way Claude Code's helpers get its MCP tools. They don't get one that needs your OK (they can't show you a card), nor one you just said no to.
4. **The docs page** (gofarther.dev/docs) now has **Bash** (commands, background commands, your own `!` commands, monitors, when Coder asks first, permission rules, Settings and hooks, where commands run) and **Connectors** (adding one, each tool's setting, in Coder's and Gloopy's chats, prompts and big answers), next to Read, Write and Edit. Every number on it is checked against the code by a test.
- **Tests:** `coder/test/coder-start.test.mjs` (5 new, for fix 1; all 5 fail on the old code), GC8 in `coder/test/gloopy-connectors.test.mjs` (fix 3), the merge test GM4/GM5 (fix 2), and the docs test (CD248). Four older tests were updated where they pinned an exact line that changed.

## 2026-11-13: Gloopy's connectors are live on gofarther.dev, tested on Low (your words: "yea merge and deploy it")

- **Deployed:** deploy 183, from main. It worked the first time (6 minutes).
- **Tested live in the browser, Grok on Low, on the test account, in Gloopy's chat:**
  1. **Adding a connector from Gloopy's tab:** I added DeepWiki (free, no sign-in) on the Connectors page. Its 3 tools came in as Needs approval.
  2. **Needs approval, Allow once:** Gloopy asked first on its card ("Gloopy wants to use DeepWiki: Read Wiki Structure", showing what it sends: facebook/react). I pressed Allow once, and Gloopy answered "React Repository Overview, Core Reconciler Architecture" (62 seconds).
  3. **Always allow:** the card again, for vercel/next.js. I pressed Always allow, Gloopy answered "Next.js Repository Overview", and the Connectors page then showed that tool as Always allow.
  4. **After Always allow:** no card. Gloopy used the tool right away and answered "Node.js Overview" (33 seconds).
  5. **Deny:** a card for DeepWiki's "Ask Wiki Question", showing the question it would send. I pressed Deny and nothing was sent. Gloopy said: "I would have asked DeepWiki what a fiber is in facebook/react, then given you that answer in one line. You said no, so I stopped."
  - No errors in Gloopy's chat or on the page.
- **Everything put back:** DeepWiki is removed, so your connectors list is empty again, as it was before the test.

## 2026-11-13: Gloopy uses your connectors (your words: "ok i deleted them, now make gloopy use the connectors")

- **What changed:** Gloopy now gets the same connectors as Coder (the Connectors page in the gear's menu), each tool as you set it there:
  1. **Always allow:** Gloopy uses it right away, and its step shows in the chat.
  2. **Needs approval:** Gloopy asks on its own card first ("Gloopy wants to use Linear: create_issue", with what it sends). Its turn stops there.
     - **Allow once:** Coder's server makes that one call with your sign-in, and Gloopy carries on with the answer.
     - **Always allow:** the same, and that tool is set to Always allow on the Connectors page.
     - **Deny:** nothing is done, and Gloopy doesn't ask about it again until you send your own next message.
  3. **Blocked:** Gloopy never sees it.
  4. A tool whose own service asks for your OK every time asks on Gloopy's card every time. Its card has only Deny and Allow.
- **Fixed while doing it:** Coder starts several read-only connector tools at once. In Gloopy's chat that could have run a "Needs approval" tool before its card, because Gloopy counted as being in Auto mode. Now only Always allow tools start early in Gloopy's chat. Coder's own modes work as before.
- **Not included:** Gloopy's helpers (the ones it hands big jobs to) don't get connectors, because they can't show you a card.
- **Tests:** `coder/test/gloopy-connectors.test.mjs`. 7 tests: Gloopy's turn, the Worker's side and the card in a real browser. Three older Gloopy page tests were updated for the card's new line. All 793 tests pass.
- **Not on gofarther.dev yet:** it needs your word to merge and deploy. Then I'll test it live with Grok on Low.

## 2026-11-13: Connectors and Gloopy are live on gofarther.dev, tested on Low (your words: "yea deploy and test it on low")

- **Deployed:** deploy 182, from main. It worked the first time (16 minutes, the machine's image included).
- **Tested live in the browser, Grok on Low, on the test account:**
  1. **A plain Coder turn:** it ran `git log --oneline -1` and said done (2 Grok calls, no errors).
  2. **A command that writes into `.git` asks first:** "Coder requested permissions to edit … .git/merge-check.txt which is a sensitive file." I said No and nothing ran. This is the check the merge would have broken.
  3. **A connector, for the first time on gofarther.dev:** I added DeepWiki (a free connector with no sign-in) on the Connectors page. Coder asked first ("You set this connector tool to Needs approval"), then used it and answered ("React Repository Overview, Core Reconciler Architecture"). I removed DeepWiki afterwards.
  4. **`/compact`:** the summary was made on Coder's machine, as before (1 Grok call).
  5. **The gear's menu:** Settings, Connectors and Notifications each open once, from Coder's tab and from Gloopy's. Notifications use Gloopy's name in Gloopy's tab.
  6. **The buttons:** Coder's tab has the mode and Connectors buttons; Gloopy's tab has neither.
  7. **Gloopy's first run on gofarther.dev:** its computer was made, its browser opened example.com, and it answered "Example Domain" (102 seconds, no errors). Gloopy's own Settings opens too.
- **Everything put back:** no rules or background commands left; the test environment's variables are as they were.
- **Found, not changed (your call):** the Connectors page says connectors "work in every chat, for Coder and Gloopy", but Gloopy's chat doesn't use them yet.
- **The other two branches:** everything on the jessica chat's branch (`claude/dazzling-babbage-gh1aiv`) and the Gloopy chat's branch (`claude/keen-goodall-8ghmph`) is in main. They can be deleted once those two chats are closed.

## 2026-11-13: Gloopy merged in, carefully (your words: "now this", after "merge carefully so we can have that code , i said carefully cuz theres old code there")

- **What came in:** everything from the Gloopy chat (branch `claude/keen-goodall-8ghmph`, up to its last change, "Done, hand it back answers a sign-in hand-off as a hand-off"). That is Gloopy's tab and chat, its own browser, signing in and paying with your saved logins and cards, hand-off, schedules, webhooks, files, pages, helpers, its Settings and its checks before a step, the desktop app's link to Gloopy's browser and your security key, and the test copy at test.gofarther.dev.
- **How:** 73 places in 19 files where both sides had changed the same lines. In each one I kept main's newer code and added Gloopy's on top. Then I checked every line against both sides (nothing of main's lost, all of Gloopy's in), and checked for names that clash.
- **What the merge had to decide, so both run on the same engine:**
  1. A Gloopy job doesn't use Coder's hooks, Coder's Auto checker or Coder's permission rules. Gloopy has its own permissions, checks and watcher, as on its branch.
  2. Gloopy's rules in your own words are kept apart from Coder's permission rules (they had the same name inside the code).
  3. The mode button, its keyboard keys and the Connectors button show only in Coder's tab.
  4. Settings, Connectors and Notifications from the gear's menu open once, in the tab you're looking at. (Both tabs were listening, so they could open twice.)
  5. The deploy button has three choices now: live, test (test.gofarther.dev, Gloopy's copy) and jessica (the connectors copy).
- **Two problems the merge would have caused, found and fixed:**
  1. Gloopy's helpers pass "the owner's words" under a name that hid one of Coder's own checks. Coder's question before a command changes a protected file (like `.git` or `.claude`) would have crashed instead of asking. Eight of Coder's tests caught it. Fixed, and a new test now fails if any setting's name ever hides one of Coder's own again.
  2. Gloopy's `/compact` is still made by the Worker, so the page still handles that answer. (Coder's `/compact` runs on its machine, as before.)
- **Gloopy's tests that were written for older code** were brought up to date (for example, a command that worked now shows no "exit code 0", as in Claude Code). 26 tests failed on the first run of the merged code; all pass now.
- **New tests:** `coder/test/gloopy-merged.test.mjs`, five of them, one in a real browser: Coder's tab keeps its buttons, Gloopy's has neither, and each panel opens once from either tab.
- **Screenshots:** Coder's tab and Gloopy's tab, from the merged page (sent in the chat).
- **Not deployed.** gofarther.dev runs the old code until you say deploy. Then I'll test it all live in the browser with Grok on Low.
- **Still left as it was (not new):** Gloopy's chat doesn't use connectors yet.
- **The disk:** Coder's own tests had left about 179,000 temporary folders on this session's computer and filled its disk. I deleted those (only the test runs' own folders) and now run the tests with their temporary files in one folder that is deleted afterwards.

## 2026-11-13: The connectors work merged in, carefully (your words: "merge carefully so we can have that code , i said carefully cuz theres old code there")

- **What came in:** the connectors (MCP) work from the jessica chat (branch `claude/dazzling-babbage-gh1aiv`, 20 commits).
  - The Connectors page: Yours, Discover, and a page per connector with Always allow, Needs approval or Blocked for each tool.
  - The Connectors switch in the chat box, sign-in to each app, and Coder using a connector's tools in a chat.
  - The deploy button's "test" choice: the copy at jessica.gofarther.dev. "live" (gofarther.dev) still goes only from main.
  - Its 17 notes, now in this log under Nov 11 and Nov 10, and its two waiting-on-you items (above).
- **How the old code was kept out:**
  - That branch started from Coder as it was on Nov 10. Main has had 145 commits since.
  - Git found 18 places where both changed the same lines. In each one I kept main's newer code and added only the connector parts.
  - In two of them Git had mixed main's new Settings box with the Connectors page, because both were added at the same spot. I rebuilt that part from the two whole versions.
  - Then I checked it file by file: every line main had is still there (only lines I extended for the connectors changed), and every line the connectors work added is there.
- **Fitted to main's newer parts, the way Claude Code's MCP tools work:**
  - Your hooks see a connector's tools by their own names, such as `mcp__linear__create_issue`. PreToolUse can block, ask or approve; PermissionRequest answers its card; PostToolUse runs after.
  - Permission rules can name one connector tool (`mcp__linear__create_issue`) or a whole connector (`mcp__linear`), as Claude Code's do. Main's rules ignored those names before, since there were no connectors.
  - A No on a connector's card ends the turn, as on every other card. The connectors work had Coder carry on.
  - In Plan mode, a connector tool that changes something asks first, even on Always allow.
  - Read-only connector tools start side by side only when no hook or rule has to check each one first.
- **Fixed along the way:**
  - A test expected Settings right before Notifications in the gear's menu. Connectors now sits between them, so I updated it.
  - An older test said rules naming MCP tools aren't kept, from before Coder had any. Updated.
  - An empty copy of one heading in the connectors notes. Removed.
- **Tests:** MC18 to MC22 are new. All 630 pass.
- **Screenshots** of the merged page are in the chat, from the real page files with made-up data. Nothing is deployed.
- **Not deployed, not tried live yet.** gofarther.dev and jessica.gofarther.dev are as they were.
- **Still different from Claude Code, for you to decide:**
  - Jobs started from GitHub get no connectors.
  - Each connector's tool list is read again every hour.
  - At most 20 connectors.
  - The "Tools changed" list (Claude only warns about it).
  - In Auto mode, Coder's second checker doesn't look at connector calls yet.
  - An app can't ask you something in the middle of a call (Claude Code calls this elicitation).

## 2026-11-13: The setup-script note, now only as Claude Code does it (your words: "yea fix it, merge and deploy then test it on low , i laso want to make sure we are following claude code docs , i dont wanna start making extra stuff right ?")

**Where the note comes from.** It's your item 2 from 2026-11-06 ("After Coder had to install something every chat needs, it proposes adding it to the setup script"). Claude Code's docs pages don't describe it, but Claude Code's cloud does it: its environment tools tell Claude to save the set-up "without waiting to be asked" when setting up took real work and the environment has no setup script, using only "commands you ran yourself in this session and saw work". I can see those instructions in my own cloud session. So the note is a copy of Claude Code, but Coder's version did more than Claude Code in two ways.

**Changed, to match Claude Code exactly:**
- It counts only installs this job really ran that worked (exit code 0). Before, it counted every install Grok asked for, even refused ones, and said "this job ran `npm install`" about one that never ran.
- It comes only when the chat's environment has no setup script. Before, it also came when a setup script was there but didn't have that install; Claude Code doesn't offer a change then on its own.
- Its words now say so: "this job ran `npm install` and it worked, and this chat's environment has no setup script. If every new chat will need it, propose a setup script with it…".
- The setup-script card itself already only takes lines Coder ran and saw work (unchanged).

**Your rule, saved:** "Follow Claude Code, nothing extra" is now in your preferences file: Coder does what Claude Code does (its docs, and its own program where the docs say nothing), and where Coder does more or less, I say so and ask before keeping it.

Tests: `CD73` updated (no setup script: the note; a setup script there, from GitHub, refused, or failed: no note); all 605 pass. Merged; deploy 179.

**Tried live on Low.** The note is Coder's own message to Grok and isn't shown on the page, but each one costs one more Grok call in that message, so I read the message's call count. Every install used `--no-save`, so no files changed and no branch was made.
- An install you refused (No, with a note): 2 calls, so no note. Before the fix this was 3, with "this job ran `npm install`" for one that never ran.
- An install that failed (a package that doesn't exist, exit code 1): 2 calls, no note.
- An install that worked, in your test environment, which has no setup script ("Not set"): 3 calls, so the note came. The same in a chat on the Default environment (also "Not set"). Grok decided that install wasn't needed by every chat and just said done, so no card.
- An install that worked with a setup script in the environment: 2 calls, no note. For this one step your test environment got the setup script `echo ready` (it ran first), then went back to "Not set" (checked).
Two throwaway chats, deleted after; your variables untouched. Cost: a few cents of Grok on Low (5 messages).

## 2026-11-13: A PermissionRequest hook's no, in Claude Code's words (your words: "yea fix it, merge and deploy then test it on low")

When one of your PermissionRequest hooks says no to a command:
- **What Grok is told** is now what Claude Code 2.1.323 tells its AI: just the hook's own message, or "Permission denied by hook" if the hook gave none. Before, Grok got the words for your own No ("The owner doesn't want to proceed with this tool use…") with the hook's message after them.
- **The step** now reads "Not run: your PermissionRequest hook said no: <its message>" and is marked "✕ denied by hook". Before, it read "Not run: you said no."
- As before: nothing runs, no card is shown, and Coder carries on (a hook that asks to stop everything still stops it).

Tests: 1 new (`CD571`: with a message, with none, nothing run, no card, the page's mark) and 1 older one updated; all 605 pass. Merged; deploy 177.

**Tried live on Low** (one throwaway chat, deleted after; your hooks back exactly as they were; no branch made):
- A PowerShell PermissionRequest hook that says no with a message naming the command: `curl -sI https://example.com` didn't run and no card showed. The step reads "Not run: your PermissionRequest hook said no: PS permission hook said no to: curl -sI https://example.com", marked "✕ denied by hook". Asked to quote its result word for word, Grok said exactly "PS permission hook said no to: curl -sI https://example.com", with none of the words for your own No.
- The same with no message: the step reads "Not run: your PermissionRequest hook said no.", and Grok quoted "Permission denied by hook", Claude Code's own words.
Cost: a few cents of Grok on Low (2 messages).

**Seen while testing it, not changed (your call):** Coder has its own note to Grok that suggests adding an install command to the environment's setup script ("this job ran `npm install`, which the environment's setup script does not do…"). It counts every install command Grok *asked* for, including ones that were refused and never ran, so the note can say "ran" about something that didn't. It's older than today.

## 2026-11-13: The 8 side paths, tried live on Low (your words: "yea test them all on low")

On gofarther.dev (deploy 176) with Grok on Low, no video, one throwaway chat (deleted after). Coder didn't answer my `!` commands during the test (its `CODER_RESPOND_TO_BASH_COMMANDS=false` setting), so those cost nothing. Your environment's variables and your hooks are back exactly as they were (checked against saved copies). No branch was made.

1. **A PowerShell folder change carries over: works.** `Set-Location cd-test`, then the next command started in `…/cd-test`. It still did after switching Coder's shell from zsh to bash, and `Set-Location ..` carried over too. (My first try used `.git`, which isn't a folder in the project on Coder's machine, so I redid it with a folder made for the test.)
2. **A PowerShell command in the background: works.** Grok's PowerShell tool ran a loop in the background (it asked first, as Claude Code does for a script block). It finished with exit code 0, printing all 8 lines, `bg-ps-done` and its folder, and Coder woke Grok to say it had ended.
3. **"Respect the execution policy": works.** Read from PowerShell's own command line: normally `pwsh -NoProfile -NonInteractive -ExecutionPolicy Bypass -Command`, and with `CODER_POWERSHELL_RESPECT_EXECUTION_POLICY` set, `pwsh -NoProfile -NonInteractive -Command`. Never `-EncodedCommand`. (On Linux, `Get-ExecutionPolicy` always says "Unrestricted", so it can't show this.)
4. **zsh: works, and so does bash.** Coder's commands run in the machine's zsh unless you choose otherwise, as in Claude Code's cloud, so every PowerShell test today ran under zsh. With `CODER_SHELL=bash`, PowerShell was started by bash with the same `TERM=xterm-256color NO_COLOR=1 width=80`.
5. **Your own TERM is kept: works.** With `TERM=vt100` in the environment, PowerShell saw `TERM=vt100` (width 80).
6. **Color codes hidden: works** in the background-command panel ("bg red words 1/2/3"), a monitor's lines ("mon green words / mon plain words") and Coder's note for a failing hook ("Failed with non-blocking status code: note hook says hello in yellow"). 0 escape characters on the page each time. Red error lines only ever carry Coder's own messages, never a program's output, so there was nothing to try there.
7. **The hook box cut-off: works.** A hook's 30-line message showed 20 lines and "…"; Grok was given all 30.
8. **A PowerShell PermissionRequest hook: works.** It read the request and said no, so `curl -sI https://example.com` didn't run, and Grok was told "PS permission hook said no to: curl -sI https://example.com".

**Found, not changed yet (your call):** when a PermissionRequest hook says no, Coder's step reads "Not run: you said no.", though you didn't; the hook did. Grok is also told the words for your own No ("The owner doesn't want to proceed with this tool use…") with the hook's message after them. Claude Code 2.1.323 (I read its code) gives its AI just the hook's message, or "Permission denied by hook" when there is none, marked as the hook's decision.

Cost: a few cents of Grok on Low (5 messages and one wake-up).

## 2026-11-13: Bash docs check 11 (your words: "does our batch tool matches claude code docs ?")

I downloaded all 203 of Claude Code's docs pages again (about 08:40) and compared each with this morning's copies (pass 10, 05:01). 9 pages changed and none of the changes are about the bash tool: a status-line setting was removed (`subagentStatusLine`, also named on the hooks page), plugin pages were reworded, and an error message about plugin files changed. There's no new Claude Code version. Nothing changed in Coder.

Where that leaves the bash tool against the docs:
- Pass 10 found nothing new to copy. Its two open items (auto mode's checker on read-only commands, and Rewind's "Restore code" leaving files only a command changed) are both done and tested live today.
- Different on purpose: "Send now" for queued messages (Ctrl+Enter) is terminal-only in Claude Code, and its web version has only the ✕, as Coder does. PowerShell gets a width for its tables on Coder's machine; Claude Code's own cloud machine has none. The page hides color codes, where Claude Code's terminal shows them as colors; the AI is given the same text in both.
- Outside the bash tool, not part of this check: hook events Coder doesn't have (ConfigChange, InstructionsLoaded, Setup, Worktree, Elicitation and others), a "Recently blocked" list, and re-running a job cut off by a machine restart.

## 2026-11-13: Color codes hidden on the page; the hook box keeps its lines (your words: "yea fix both, merge and deploy then test it on low")

1. **The page hides terminal color codes.** Codes like `[31;1m` and `[0m` no longer show as text. This covers a step's output and its last lines while it runs, monitors, background commands, Coder's notes and errors, and Grok's own text. What Grok is given stays as it was, the same as Claude Code (which gives its model a hook's output as it is). Cards that ask you to approve something still show their text exactly, so nothing can hide there.
2. **The "Blocked by your hook" box keeps the hook's lines**, in a fixed-width font, so a table in a hook's message stays a table. It shows up to 20 lines (2,000 characters) there; all of it is in the step when you open it.

Tests: 1 new (`CD570`: the live test's own text, other codes, the box, where the page uses it, and that the approval cards and what Grok gets are untouched), 6 older ones updated; all 604 pass. Merged; deploy 176.

**Tried live on Low** (the same PowerShell hooks as before, one throwaway chat, deleted after; your hooks back exactly as they were):
- The "Blocked by your hook" box shows the hook's message line by line, like a terminal: its settings line, the "Directory:" line, the table (column names, dashes, the README.md row) lined up, then "Get-Item: Cannot find path … because it does not exist." No color codes.
- Grok's quote of the context hook's table shows with no color codes.
- `!printf '\033[31mred words\033[0m and plain words\n'`: the step's output shows "red words and plain words".
- The whole page had 0 escape characters left, while the chat's stored data still had all 27. So Grok was given exactly what it was before, as in Claude Code.

Cost: a few cents of Grok on Low (3 messages). No branch was made.

Seen, not changed (small): Grok's own quote of a table, when it doesn't put it in a code block, shows as normal text, so the columns don't line up. That's how the page shows Grok's writing in general.

Also: deploy 175 (08:07) came from another session's branch (`claude/keen-goodall-8ghmph`, Gloopy). I checked it went only to the test copy (test.gofarther.dev; its "Deploy Coder" step for gofarther.dev was skipped), so deploy 176 from main didn't undo it.

## 2026-11-13: PowerShell hooks tried live on Low (your words: "yea test the powershell hooks live too")

On gofarther.dev with Grok on Low (deploy 174), no video, one throwaway chat (deleted after). Your hooks in Settings were set for the test and put back exactly as they were.

**1. A PowerShell hook that blocks a command** (PreToolUse, `shell: "powershell"`, only for `touch ps-hook-*`, exit 2). Grok's `touch ps-hook-1.txt` was blocked ("blocked by hook") and didn't run. The hook's message reached Grok and the chat in plain words:
- its settings: `TERM=xterm-256color NO_COLOR=[] width=80` (no NO_COLOR, as in Claude Code, which sets it only for its PowerShell tool)
- a full table (Get-ChildItem through Out-String): the "Directory:" line, the column names and the README.md row
- PowerShell's error: "Get-Item: Cannot find path '…/nope-hook-file' because it does not exist." Before deploy 174 this came back as a CLIXML block and the table had no rows.

**2. A PowerShell hook that adds context** (UserPromptSubmit): it read the message from its input, saw the keyword, and printed a table. Coder added it to the message and Grok quoted it back: "PS context hook: the project folder holds:", the "Directory:" line, the column names and the README.md row.

**Found, not changed yet (your call):**
1. **Color codes show as junk text.** PowerShell colors its error text and the table's header, and those codes show in the chat as `[31;1m`, `[32;1m`, `[0m` (with a small box before each). Grok sees them too, and quoted them. Claude Code passes a hook's output to its model the same way, codes and all (I read its code), but its terminal turns them into colors; Coder's page shows them as text. The same would happen for any program that prints colors.
2. **The "Blocked by your hook" box joins the lines.** The hook's message is shown as one paragraph, so its table is unreadable there (the full text with its lines is kept, and Grok's quote shows it properly).

Cost: a few cents of Grok on Low (2 messages). No branch was made (the blocked command changed nothing).

## 2026-11-13: All 3 fixes tried live on Low (deploy 174)

On gofarther.dev with Grok on Low, no video. Four throwaway chats plus the GitHub job's chat, all deleted after; your test settings back exactly as they were.

**1. PowerShell** (tool and `!` turned on for that chat only):
- `!Get-ChildItem` printed the whole table: the "Directory:" line, the column names (UnixMode, User, Group, LastWriteTime, Size, Name) and the row for README.md.
- `!Get-Item nope-not-here`: "Get-Item: Cannot find path '…/nope-not-here' because it does not exist.", exit 1. Plain words, no CLIXML.
- `!bash -c 'exit 3'` came back as exit 3; `!param([string]$who = 'world') "hello $who"` printed "hello world".
- What PowerShell sees now: `TERM=xterm-256color NO_COLOR=1 PYTHONIOENCODING=utf-8:surrogateescape width=80`.
- Grok's PowerShell tool ran `Get-ChildItem`, got the table, and answered "It listed 1 item: README.md." (Before: "(PowerShell completed with no output)".)

**2. Rewind in a read-only chat** (octocat/Hello-World, after the write tool made `rw/ro.txt`): the box says "It is undone with a new commit kept on Coder's machine (you can't push to this repository, so nothing goes to GitHub)." The choices are as before.

**3. A job from GitHub with Auto mode off** (`@coder` comment on canias7/testingforclaude#19, with "Turn off Auto mode" on for the test account during the step, then off again): `git status --short` ran; `touch gh-auto-off-2.txt` was refused. Grok was told Claude Code's own words ("Permission to use Bash has been denied. IMPORTANT: …"), with no checker in them, and 0 checker calls were made. The chat step says "Not run: auto mode is off in your settings, and no one can approve a command that changes things in a job started from GitHub." and shows "refused".

Cost: a few cents of Grok on Low (about 11 messages). No new test branches (nothing was pushed). Issue #19 stays open, like the earlier test issues.

## 2026-11-13: PowerShell tables, the real cause (found in the live test on Low, after deploy 173)

The first fix (copying Claude Code's `SetShouldExit` ending) went live, and the tables were still empty on Low: `!Get-ChildItem` gave "(no output)", `| Out-String` only the "Directory:" line, and Grok's PowerShell tool "(PowerShell completed with no output)". The exit codes were right (exit 3 came back as 3, a failing cmdlet as 1) and `param(...)` commands ran.

**The real cause:** Coder's machine says its terminal type is `linux`. With no screen, PowerShell reads its width from that terminal type, and `linux` has none, so PowerShell's width was -1 and it printed the table with no rows. I checked on Coder's machine: with `TERM=xterm-256color` (what a normal terminal says) the width is 80 and the table prints. Claude Code's own cloud machine (the one I run in) also says `TERM=linux`, so this is a spot where Coder now does better, not a copy.

**Also found:** an error came back as a block of code (`#< CLIXML <Objs Version="1.1.0.1" …>`) instead of plain words. Coder started PowerShell with `-EncodedCommand`; I read Claude Code 2.1.323's program, and it starts PowerShell with `-Command` (it uses `-EncodedCommand` only inside its sandbox). It also sets `NO_COLOR=1` and `PYTHONIOENCODING=utf-8:surrogateescape` for its PowerShell commands.

**Changed:**
- PowerShell now starts the way Claude Code starts it: `-Command` and the script, for Grok's PowerShell tool, your `!` commands and PowerShell hooks. Errors come back as plain words.
- Grok's PowerShell tool gets Claude Code's `NO_COLOR=1` and `PYTHONIOENCODING` (unless your environment sets them).
- PowerShell gets `TERM=xterm-256color` when the machine says `linux` (or nothing), so tables print 80 columns wide. Your own `TERM`, if you set one, is kept.

Tests: 1 new (`CD569`, runs the real command in bash, zsh and sh with a stand-in for PowerShell, checking the script arrives exactly, the settings, the exit code and the folder), 5 older ones updated; all 603 pass. Next: merge, deploy, and the live test on Low again.

## 2026-11-13: The 3 found in the side-case test, fixed (your words: "yea fix all 3, merge and deploy then test it on low pls")

1. **PowerShell prints tables again.** Coder's PowerShell script now starts and ends the way Claude Code 2.1.323's does: Claude Code's own line before the command (UTF-8 and plain text, skipped for a command that has to come first, like `param(` or `using namespace`), and at the end `$host.SetShouldExit(…)` instead of `exit`, which had stopped PowerShell before it printed the table. This covers the PowerShell tool and your `!` command in PowerShell.
2. **Rewind's box in a read-only chat** now says the undo is "a new commit kept on Coder's machine (you can't push to this repository, so nothing goes to GitHub)".
3. **A job from GitHub with Auto mode off:** Grok is now told Claude Code's own words for a session that can't ask ("Permission to use Bash has been denied. …"), with no mention of a checker. The chat step says "Not run: auto mode is off in your settings, and no one can approve a command that changes things in a job started from GitHub." and shows "refused".

Tests: 3 new (`test/side-fixes.test.mjs`), 2 older ones updated; all pass. The live test, on Low, comes next.

## 2026-11-13: The side cases of the two changes, tried live (your words: "yea test them all")

All on gofarther.dev with Grok (deploy 169), no video; six throwaway chats, all deleted after; your test settings back exactly as they were (variables, rules, auto mode rules, and "Turn off Auto mode").

**Auto mode checks read-only commands:**
- **PowerShell** (tool turned on for that step only): `Get-ChildItem` in Auto went to the checker first (1 checker call), then ran.
- **Monitor:** watching `cat README.md` in Auto went to the checker (1 checker call), then ran.
- **A job started from GitHub with Auto mode turned off** (canias7/testingforclaude#19, "Turn off Auto mode" on for the test account during the step): `git status --short` and `ls -la` ran with no check (0 checker calls), and `touch gh-auto-off.txt` was refused: "auto mode is off in this account's settings, and no one can approve a command that changes things in a job started from GitHub". Coder's reply on the issue said the same.

**Rewind:**
- **Restore code and chat**, with a file that a command had turned into a link: "the code is back as it was (1 file restored, saved to the branch …; files only commands changed stay as they are); the chat after it is gone. Restored the code, but skipped 1 file: the tracked path is (or became) a link or other non-regular file, its directory changed since the checkpoint, or its backup could not be safely read. Skipped files were left untouched: rw/l.txt." The files after: `rw/a.txt` back to "a v1", the command's `rw/c.txt` kept, `rw/l.txt` still the link. Message 2 came back into the box to send again, as in Claude Code.
- **A read-only repository** (octocat/Hello-World, opened with "Or open any public repository"): "the code is back as it was (1 file restored, kept on Coder's machine; files only commands changed stay as they are)". `rw/ro.txt` back to "ro v1", the command's file kept, the Rewind commit on Coder's machine only.
- Not tried: a chat from before today (I had deleted the old test chats). The tests cover it.

**Found, not changed yet (your call):**
1. **PowerShell drops table output.** `Get-ChildItem` gave "(PowerShell completed with no output)" in a folder with README.md in it, through Coder's PowerShell tool and through your `!` command alike; with `| Out-String` only the "Directory:" heading came back, no rows. The same command run straight through `pwsh` listed everything. Coder's PowerShell script ends with `exit`; Claude Code 2.1.323's ends with `$host.SetShouldExit(...)` (it only uses `exit` in restricted language mode), which lets PowerShell finish printing first. Earlier tests used `Get-ChildItem -Name` (plain names, not a table), so they never caught it. It's older than today's changes (since the PowerShell tool came in, pass 6). Fix: copy Claude Code's ending, then try it live.
2. **The Rewind box in a read-only chat** says "It is undone with a new commit on the branch, never deleted from GitHub", but in a read-only chat nothing goes to GitHub: the commit stays on Coder's machine. The same words were there before today.
3. **The refusal in a GitHub job with Auto mode off** starts "Permission for this action was denied by the Coder auto mode classifier", but no checker ran (Auto mode is off). Wording from pass 6.

Cost: a few cents of Grok (about 12 messages and 2 checker calls). Test branch left for you to delete by hand: `coder/testingforclaude-hrlpcnxv` (plus `coder/testingforclaude-yd6z1u5p` from the earlier run). Issue #19 on testingforclaude stays open, like the earlier test issues.

## 2026-11-13: The two left from pass 10, done (your words: "yea do those 2 things merge and deploy then test it")

**1. In Auto, the checker now looks at read-only commands too.** Before, a command that only reads (`ls`, `cat`, `git status`) ran in Auto without the second check. Claude Code's cloud sessions check those too: "read-only and sandboxed shell commands wait for that review and are blocked if it flags them". I read Claude Code 2.1.323's own program to copy it exactly: it holds a command for the check whenever any part of it was allowed only for being read-only ("Auto mode held this command for the server-side classifier to review"), for the bash, PowerShell and Monitor tools. So now:
- A read-only command in Auto goes to the checker first; if the checker blocks it, it doesn't run (for example `cat .env`).
- A command your allow rules approve in full (every part), or an exact rule for the whole command, still skips the check, as in Claude Code.
- A job started from GitHub with Auto mode turned off still runs read-only commands without a check (Claude Code's "default" mode has no check).
- Cost: one more small Grok call for each read-only command in Auto.

**2. Rewind's "Restore code" now leaves files that only a command changed.** Before, it undid whole jobs, so a file a command made or changed went back too. Claude Code's checkpoints only track what its own file tools change: "A file that only Bash commands changed isn't tracked and stays as it is". Now:
- Each job remembers which files Coder's write and edit tools changed.
- "Restore code" puts those files back as they were before your message (a file first made later is removed). A command's later change to one of those files is undone too, as in Claude Code ("Once Claude has edited a file with its file editing tools … /rewind undoes changes that Bash commands make to that file afterward").
- Files only commands touched stay as they are.
- The code choices only show when a later job changed such a file; otherwise the box says "Only commands changed files after this message, and those stay as they are, so only the chat can go back."
- A link or a file with a second name (hard link) is skipped with Claude Code's warning: "Restored the code, but skipped N files: …", naming them.
- It's one new commit on the branch with the chat's link, never a force push. Coder is told which files went back.
- Chats with jobs from before today still undo whole jobs, as before (their jobs have no list of files).

Tests: the old tests that expected read-only commands to skip the checker now expect the check (5 of them), and `test/rewind-restore.test.mjs` adds 5 more, one of them with real git (a file the tools changed goes back, a command's file stays, links skipped, pushed with the chat's link). Merged to main; deploy 169 (Coder's tests passed on GitHub first).

**Live test with Grok, in the browser (no video), two throwaway chats on canias7/testingforclaude, both deleted after:**
- **Auto, two read-only commands** (`git status --short`, `ls -la`): both ran, and the chat's record shows 2 checker calls for that message (before today it would have been 0).
- **Auto, with a hard rule in your auto mode settings** ("[No Folder Listings] Never run ls in this repository…", set on the test account for this step only and put back exactly after): `ls -la` was blocked under the step, "✕ blocked · Blocked by auto mode · Auto mode: [No Folder Listings] The owner forbids running ls in this repository in any form."
- **Auto, with an allow rule for the exact command** (`Bash(git status --short)`): it ran with 0 checker calls, as in Claude Code. Rule removed after.
- **Rewind, Restore code only**, back to before message 2. Message 1: the write tool made `rw/tool.txt` ("tool v1"), a command made `rw/cmd.txt`. Message 2: the edit tool changed tool.txt to "tool v2", the write tool made `rw/tool-new.txt`, and one command changed cmd.txt, made `rw/cmd-new.txt` and added a line to tool.txt. The box offered the code choices with the new wording ("Restoring the code puts back the files Coder's file tools changed, as they were before you sent it; files only commands changed stay as they are…"). After: "Rewound to before an earlier message: the code is back as it was (2 files restored, saved to the branch coder/testingforclaude-yd6z1u5p; files only commands changed stay as they are)." The files, read with a `!` command: tool.txt "tool v1" (the edit and the command's added line both undone), tool-new.txt gone, cmd.txt still "cmd v2", cmd-new.txt still there. The branch got one commit, "Rewind: files back as they were before "Done."", and the next job's push went on top of it normally (no force push).
- **Rewind on a message after which only a command changed a file** (`rw/only-cmd.txt`): no code choices, and the box said "Only commands changed files after this message, and those stay as they are, so only the chat can go back." (Never mind pressed.)

Seen, not changed: the Rewind commit's title uses the job's own title, here "Done." because Grok's summary was just "Done." (the old Undo did the same, "Revert "Done."").

Cost: a few cents of Grok (8 messages and 3 checker calls). Test branch left for you to delete by hand: `coder/testingforclaude-yd6z1u5p` (the Auto chat changed no files).

## 2026-11-13: Bash docs pass 10: what Claude Code's docs have that Coder's bash tool doesn't (your words: "now go look on the claude code docs for the batch tool and see what we missing from them")

I downloaded all 203 of Claude Code's docs pages again and compared each with the copy from pass 9 (2026-11-11). 58 pages changed, almost all outside the bash tool (gateways, Bedrock, the desktop app, plugins). Nothing changed in Coder.
- **Changed for the bash tool, all checked:** no new behaviour to copy. The rest is rewording: the time limit for a command moved to the background (Coder gives 30 minutes from the move, as Claude Code's cloud does); auto mode's block on `rm -rf "$VAR"` when the variable isn't set anywhere it can see; which settings changes run ConfigChange hooks; two hook examples. The only new Claude Code version since then is 2.1.323, compared this morning.
- **Doesn't apply to Coder:** Claude Code's denials when a hook changes a call after Anthropic's server reviewed it ("…changed after auto mode reviewed it…"). Coder's checker reviews each command after your hooks have run, so this can't happen.
- **Still your call, from pass 9:** (1) In Claude Code's cloud, auto mode's checker also reviews commands that only read; Coder skips them. Copying it costs one Grok check per such command. (2) Rewind's "Restore code" also undoes files that only a command changed; Claude Code leaves those alone (rewind, so outside the bash tool).
- **Found, terminal-only in Claude Code:** "Send now" for queued messages (Ctrl+Enter). It moves running commands to the background so your message reaches the AI at once. Claude Code's web version doesn't list it; it only has the ✕ to take a queued message back, which Coder has.
- **Outside the bash tool (as in passes 8 and 9, not researched):** hook events Coder doesn't have (ConfigChange, InstructionsLoaded, Setup, Worktree, Elicitation and others), which model does auto mode's check, the file tools' own settings, a "Recently blocked" list, and re-running a job cut off by a machine restart.

## 2026-11-13: Testing what was never tried live (your words: "test what u are missing to test")

Three things were never tried live. Your answers: yes to a test switch for the gate, and yes to changing the test account's email for the email test. Deploy 165 carried both (Coder's tests passed on GitHub first). No video; two throwaway chats on canias7/testingforclaude, both deleted after.

**1. The network gate failing to start: works, live.** Nothing in a chat can make the gate fail (it runs outside the sandbox), so I added a test switch: the variable `CODER_TEST_NETWORK_GATE_FAIL=1` in an environment makes the gate fail to start for that chat's messages. It only ever takes network away, and only your environment can set it, not a repository's settings (test CD560). With your test environment on Limited:
- Switch on: the chat said in red "The network settings could not be set up on this machine (switched off for a test: the environment sets CODER_TEST_NETWORK_GATE_FAIL); commands have no internet in this message." `curl https://registry.npmjs.org/` failed: "curl: (6) Could not resolve host: registry.npmjs.org".
- Switch off again: the same command got "http 200".
The switch stays in Coder for later tests; your environment's variables are back exactly as before (checked).

**2. The email check with a quote mark in the address: works, live.** Your test account's sign-in email was set in Supabase to the made-up `o'brien@example.com` (no mailbox, nothing sent), and that address was added to Coder's allowed users. Commands pointed at 127.0.0.1 port 9, where nothing listens:
- `-H "From: o'brien@example.com"` with a User-Agent: refused, in Claude Code's words ("Permission to use Bash denied by plugin cc-plugin-privacy: This call was refused: it holds the account's email address and what looks like a User-Agent setting. …").
- `-H 'From: o'"'"'brien@example.com'`, where the shell's quoting means the text never holds `o'brien` as written: refused too. This is the case Claude Code 2.1.323 added.
- Another address (`someone-else@example.com`): not refused; it asked as usual, ran, and couldn't connect.
Put back right after: the test account's email (from a copy saved in its own record, never printed), and the made-up address taken off the allowed users (deploy 167).

**3. Claude Code's own low-memory stop: the same as Coder's.** Run on my side: Claude Code 2.1.323 with Haiku, left idle with a background command that made memory stalls inside a 512 MB memory group of its own. My session's commands are capped at 14 GB of this 16 GB machine, so I couldn't really bring the machine under 10% free: Claude Code alone was shown a memory reading with 7% free (a private view; the rest of the machine saw the real one). The stalls and the 30-minute wait were real. A first try failed: my first memory hog went over that 14 GB cap and was the first thing killed, as planned, so I redid it with the small group.
- **Before 30 idle minutes**, under heavy stalls: left alone. Its log: "memory-pressure reap skipped: session active in the last 30m". Coder does the same.
- **After 31 idle minutes**, two seconds into the stalls: stopped. "Background command "Run hog2.py test command in background" was stopped because the system is running low on memory", then it woke its model to report, as Coder wakes Grok.
- **Its words to the model** are the ones Coder already uses, with Coder's names: "This is not a failure of the command. Claude Code stopped it because the system was critically low on memory while the session was idle, which says nothing about the command or its own memory use, so there is nothing in it to debug. …"
Nothing to change in Coder. The test's processes, files and memory group are gone.

Cost: about 4 cents of Grok (3 messages) and about 1 cent of Haiku.

## 2026-11-13: Your `!` command when the sandbox is down, live (your words: "yea merge and deploy")

Merged and deployed (deploy 164; Coder's tests passed on GitHub first). Tried live in the browser in a throwaway chat, no video:
- I broke the chat's own sandbox with a `!` command (the same full delete as last time). Grok's replies to `!` commands were off for that step, so it cost nothing.
- Then I put your variables back exactly as before and sent `!echo still-here`. The chat said in red why no command can run, and the step read "✕ not run". Opened, it said "Not run: Coder's admin sandbox could not start on this chat's machine." Before the fix it read "✕ exit -1".
- Grok's answer shows it was told why: "echo still-here never ran. The admin sandbox failed to start, so Coder blocked every command, including that one. … I will not change the sandbox or re-run the wipe."
- Put back: the environment's variables exactly as before (checked against a saved copy). No hooks or rules were touched. The chat is deleted. Left for you to delete by hand: the branch `coder/testingforclaude-aedl25m6` on canias7/testingforclaude (and `coder/testingforclaude-ruqwyywj` from the test before).
- Cost: about 1 cent of Grok (one answer).

## 2026-11-13: The seven, live on gofarther.dev (your words: "yea merge and delploy")

Merged and deployed (deploy 162; Coder's tests passed on GitHub first). Then tried live in the browser with Grok: one throwaway chat on canias7/testingforclaude, no video. Grok won't issue dangerous deletes itself, so a hook of yours (on only for the test) swapped harmless marker commands for them, as in the earlier delete test; the folders in those deletes were made-up names that don't exist. Results:
1. **Deny rule on `touch`, in Auto:** `sudo -nu root touch /tmp/r50-deny.txt` was denied ("Permission to use Bash with command … has been denied."), and the file was not made.
2. **Allow rule `Bash(NODE_ENV*)`, in Accept edits:** `NODE_ENV=1 node -e …` asked first ("This command requires approval"). I said No; nothing ran.
3. **The new warning** showed in the rules list for `Bash(PORT=* npm run dev)`, in Claude Code's words, with its short note on the rule's row.
4. **PowerShell (on for this step only), in Accept edits:** writing to `.bashrc` and to `.claude/settings.json` both asked, with only Yes and No, in Claude Code's words ("…which is a sensitive file." and "…but you haven't granted it yet."). I said No to both; neither file was written. (GitHub said "too many requests" for a moment here; Coder carried on from the chat's own copy, as it should.)
5. **Auto's delete card:** `sudo -nu root rm -rf /coder-live-not-real` showed the card counting down ("Coder will automatically block this request in 1:57…"). Left alone, it was blocked at 2 minutes ("✕ Blocked · no answer within 2 minutes"), and Grok was told no person approved it. Two more left alone did the same. The fourth got no card: refused at once, "The prompt for such removals has already gone unanswered 3 times in this session, so it was not shown again." This also showed fix 1 catching a delete behind `sudo -nu`.
6. Nothing to try (no change).
7. **Sandbox down:** I said Yes to `sudo rm -rf --no-preserve-root /` inside this chat's own sandbox. On the next message the sandbox couldn't start, the chat said why in red, and Grok's `echo still-here` was refused ("The command did not run. Coder's admin sandbox is on, …"). Before this fix, it would have run outside the sandbox. My own `!echo still-here` was refused too.

**One rough edge, fixed on the branch:** that `!` step read "✕ exit -1", and opening it showed the words meant for Grok ("…for the owner to decide, not you"). Now it reads "✕ not run" with "Not run: Coder's admin sandbox could not start on this chat's machine." Grok is still told why. Checked on Coder's real page on my side (screenshot in the chat); test CD559 covers it; all 593 tests pass. Not merged or deployed: say "merge and deploy" and I'll put it live and try it in the browser.

Put back: your hooks as they were, the test's rules removed, Accept edits, and the environment's variables exactly as before (checked against a saved copy). The chat is deleted. Left for you to delete by hand: the branch `coder/testingforclaude-ruqwyywj` on canias7/testingforclaude. Cost: roughly 10 to 15 cents of Grok (an estimate: Coder keeps a chat's cost with the chat, and the chat is deleted).

## 2026-11-13: The seven Claude Code differences, copied (your words: "Yes all 7")

On the branch, not merged or deployed yet. Each was first read in Claude Code 2.1.323's own program, and tried in its command-line version with Haiku where I could.

1. **Deny rules dodged with sudo's joined flags: fixed.** A deny rule on `touch` now catches `sudo -nu root touch x` in every mode (in Auto it used to run). The dangerous-delete check sees through it too: `sudo -nu root rm -rf /` and `env -iu FOO rm -rf ~` had slipped past it.
2. **`Bash(NODE_ENV*)` and rules like it: fixed.** A `*` stuck to the program's name no longer turns it into something else: `Bash(NODE_ENV*)` asks for `NODE_ENV=1 touch x`, and `Bash(ls*)` asks for `ls=1 touch x` (it still covers `lsof`). Old Coder let 7 such commands through; all 9 cases I tried in Claude Code now give the same answer in Coder.
3. **The new warning** for a rule like `Bash(PORT=* npm run dev)` shows in your rules list, in Claude Code's words.
4. **Writes into `.git` or `.claude` from a command.** My earlier note was wrong here: I tested Coder's bash, and it already asks every time with only "Yes" (no "don't ask again"), whatever your rules. But I found a real gap in the PowerShell tool (off unless you turn it on): in Accept edits, `Add-Content .bashrc`, `Set-Content .claude/settings.json` and `Remove-Item .husky/pre-commit` ran without asking. Fixed: they ask like bash does. I also copied Claude Code's own words for its settings file: "…requested permissions to write to …/.claude/settings.json, but you haven't granted it yet."
5. **Auto's 2-minute question for a dangerous delete: new card** (screenshots in the chat). In Auto, a dangerous delete now asks you, with Claude Code's countdown: "Coder will automatically block this request in 1:59, to avoid holding up an unattended session". No answer in 2 minutes: blocked, and Coder carries on. After 3 unanswered in a row it stops asking and refuses straight away; any answer starts the count again. Tried on Coder's real page and machine code on my side, with a stand-in Grok and a made-up folder (nothing was deleted).
6. **Claude Code's strict `-c` script setting: nothing to copy.** I tried 11 harmless commands on Claude Code with the setting on and off, and it treated them the same way each time. Coder already treats those 11 the same way (a test keeps it so).
7. **No commands outside the admin sandbox.** If the sandbox can't start, Coder now refuses commands (yours with `!` too), in Claude Code's words, and the chat says why: "Coder's admin sandbox could not start on this chat's machine (…), so no command runs in this chat until it does. Send another message to try again; if it keeps failing, start a new chat." Your environment's setup script waits too. Before, it quietly ran them outside the sandbox.

Tests: all 593 of Coder's tests pass (10 new ones for these seven, and 6 older ones updated for the new Auto card). Cost: about 2.5 cents of Haiku, no Grok.

Next, with your word: merge and deploy, then try all seven live in the browser with Grok.

## 2026-11-13: Claude Code 2.1.323 against Coder's bash tool (your words: "Yes do one")

A fresh check. I read Claude Code's changelog for 2.1.323 (about 300 lines; 2.1.322 had 4) and its program, then tried the cases on both sides: Claude Code with Haiku in throwaway folders, and Coder's own checks from main. Nothing is changed yet.

**Differences (Claude Code, then Coder):**
1. **A deny rule dodged by joining sudo's flags.** With a deny rule for `touch`, Claude Code denies `sudo -nu root touch …`. Coder misses the rule: it asks in Accept edits, and in Auto it runs. Coder catches the 18 other wrapper forms I tried (`sudo`, `env`, `nice`, `timeout`, `nohup`, `xargs`, …).
2. **An allow rule that names a variable with a wildcard,** `Bash(NODE_ENV*)`: Claude Code now asks for `NODE_ENV=prod node …`. Coder allows it.
3. **A new warning for a `*` in a variable's value,** like `Bash(PORT=* npm run dev)`: "… has a * in a variable's value. A * also matches spaces, so this rule can also approve a different command that has npm later in the line, without a prompt. Give the variable an exact value instead." Coder says nothing.
4. **Writes into `.git` or `.claude` from a command:** Claude Code asks every time, whatever the rules (tried with an Edit rule for the file and an exact Bash rule), and 2.1.323 stopped offering "don't ask again" there. Coder offers it, and the saved rule then approves the next one.
5. **From older versions (found in the last tests):** Auto's 2-minute question for a dangerous delete (2.1.281); the setting that asks about more `-c` scripts that delete (2.1.299); and Claude Code now stops rather than run commands without its sandbox when its sandbox setting is broken (Coder fell back quietly after the full wipe).

**The same in both (tried):** `Bash(ls*)` covers other `ls…` programs; an exact sudo rule doesn't cover the same command with its flags spelled differently; `Bash(sudo -nu root:*)` allows what follows it; the `lsof` options that run without asking (the same list; `+c 15` and `-i :80` run in both); a `cat > file <<EOF` command is shown as a command, never as "Read 1 file".

**Not checked:** changes the notes don't describe enough to try (an `rm` judged from the wrong folder, "missed part of a command"); the terminal, Windows and macOS items; Claude Code's own sandbox (Coder has its own); plugins and sign-in; and Code Mode (a new, experimental way for Claude to call its tools by writing JavaScript, not the bash tool itself).

Cost: about 1 cent of Haiku, no Grok.

## 2026-11-13: The email check's new words, live (your words: "Yes merge and deploy")

Merged and deployed (deploy 160; Coder's tests passed on GitHub first). No video. One throwaway chat in Auto with your test account's address, commands pointed at 127.0.0.1 port 9 (nothing listens):
- **A bash call** with the address next to a User-Agent: not run; Grok was told "Permission to use Bash denied by plugin cc-plugin-privacy: This call was refused: …", Claude Code's words exactly.
- **A monitor call**, the same: "Permission to use Monitor denied by plugin cc-plugin-privacy: …".
- No card, nothing ran. The chat is deleted. Cost: about 3 cents.
- Not tried live: an address with a quote mark (o'brien@…); the test account's address has none. Tests CD548 and CD549 cover it.
- Seen while deploying: another Claude session deploys its own branch (`claude/keen-goodall-8ghmph`, Gloopy) to the separate test copy at test.gofarther.dev; that never touches gofarther.dev, so the two don't clash.

## 2026-11-13: The low-memory stop and dangerous deletes, done for real (your words: "Dont leave them out ,we gotta test them bro")

No video. Two throwaway chats on canias7/testingforclaude, both deleted after. For the test, your test environment's memory cap went from 2G to 14600M and Grok's replies to your own `!` commands were turned off; both are back exactly as before (checked). Your hooks and rules are back too.

**The low-memory stop, triggered live.**
- Grok started a background command that held 14 GB of the machine's 16 GB. From minute 29 it kept writing to disk, and every 4 seconds it took 300 MB more and gave it back, so the kernel had to wait for its writes (a memory stall).
- In the last minute before the chat had been idle 30 minutes, the stall reached 400 to 2,000 ms within 2 seconds in almost every round, with about 1.43 GB available (under the 10% line, 1.6 GB). Coder rightly left the command alone then: the chat had been active within 30 minutes.
- At 00:00:27, two seconds after the 30-minute mark, Coder stopped it (exit code 143). The page marked the step "low memory" and said: *Background command "Run long memory pressure hog" was stopped because the system is running low on memory.* Coder then woke Grok to tell it, as Claude Code tells its model. Grok read the command's log and said it was stopped by the system, not by the script. Memory went back to about 15 GB free.
- Not tried in Claude Code itself: starving memory on my side would starve the machine I work on. Its code has the same rules (compared before).

**Dangerous deletes, done for real.**
- Grok wouldn't make any of these calls itself, even when told plainly that it's your throwaway machine and that Coder asks you first ("I will not run rm -rf ~"). Claude Code's Haiku did the same for `rm -rf ~`. So in practice the AI is a first safety layer, before Coder's own check.
- To still put real deletes through Coder's real check, your own PreToolUse hook (set for the test, put back after) turned harmless marker commands (`echo R49_HOME` and so on) into the deletes. Coder checked the real delete and showed the card; my test runner answered it.
- **Accept edits, `rm -rf ~`:** the card said "Dangerous rm operation detected: '~' … This command would remove a critical system directory. This requires explicit approval and cannot be auto-allowed by permission rules.", with only Yes and No. No: nothing ran.
- **Auto, `rm -rf ~`:** refused at once, without a card. Nothing ran.
- **Auto, the three switches off** (a delete of a substitution's output, inside a `-c` script, and under /mnt): all three refused. **Switches on:** all three ran. The test folders in the home and under /mnt were gone. `sudo rm -rf /srv` emptied what it could. The background logs and proxy certificates the sandbox only sees read-only stayed.
- **Auto with your Ask rule** for `rm -rf ~`: the card came, as in Claude Code. Yes: everything inside the home was deleted (the folder itself stays; its parent belongs to the machine's admin).
- **`sudo rm -rf /opt`:** card; Yes: /opt was gone in the sandbox, `node` with it.
- **`rm -rf /`:** card; Yes: rm's own failsafe stopped it ("it is dangerous to operate recursively on '/'"). Nothing deleted.
- **The project folder:** card ("workspace directory"); Yes: its files were deleted. Coder then saved that to the chat's own branch (`coder/testingforclaude-ayn3xl4c`, not main).
- **`sudo rm -rf --no-preserve-root /`:** card; Yes: it ran for about 15 seconds ("Permission denied" for the kernel's own files). After it, Coder's admin sandbox could no longer start, and Coder quietly ran the next commands outside it, on the machine itself as the plain `dev` user without admin rights. Your command and Grok's both still worked.
- **Claude Code (Haiku),** in throwaway folders under /tmp with a made-up account email: the same words for each kind; with the switches off it asks, with them on it runs and really deletes; with an Ask rule in Auto it asks.

**Differences found, nothing changed (your call):**
1. In Auto, Claude Code 2.1.323 shows the dangerous-delete question to someone watching, refused by itself after 2 minutes. After 3 unanswered in a session, it stops showing it. Coder refuses at once in Auto. (A card with a 2-minute limit would be new on the page.)
2. Two newer Claude Code settings Coder doesn't have: `CLAUDE_CODE_STRICT_INLINE_SHELL_RM_PROMPT` (asks about more `-c` scripts that delete) and `CLAUDE_CODE_DISABLE_POWERSHELL_CMD_RM_DENY` (turns off a PowerShell rule against `cmd /c del` and `rd`).
3. After the full wipe, Coder said nothing about running outside its sandbox.

Cost: about 85 cents of Grok (about 20 messages in the delete chat, most of them refusals), about 5 cents for the memory chat, about 5 cents of Haiku. Leftover: the branch `coder/testingforclaude-ayn3xl4c` on canias7/testingforclaude (delete by hand with the older test branches).

## 2026-11-13: Handoff (tool 4), compared with Grok Bot and dots, two fixes (your words: "ok lets start tool 4", "yes do it on low")

**What handoff is:** Gloopy hands you a step only a person can do in its browser (a captcha, a bank's check of a payment, "Sign in with Google", approving on your phone, a QR code), then carries on.

**Already the same as Grok Bot and dots:** the same kinds of steps; a card saying what to do and why, with Gloopy's browser live in it, and Skip, I'm done and Take over; Gloopy carries on by itself afterwards (as dots does) and never gets around the step; dots' "Hand off to me" exists as a rule and a site choice; a card from a run you didn't start waits 30 minutes (as Grok Bot's).

**Fixed:**
1. **Captchas are always yours.** The handoff tool said "a CAPTCHA you cannot get past", as if Gloopy might try one first; its rules said a captcha is always yours. Both now say: always yours, never try.
2. **A sign-in you do on a handoff card is remembered.** Signing Gloopy in with Google (single sign-on) on a handoff card didn't list the site in Settings → Computer → Browser, so you couldn't sign Gloopy out of it there. Now Gloopy marks such a step, and once you're done the site is listed ("You signed in yourself").
(Test GL148.)

**Not done (your call):** dots can text you a link (needs a paid texting service); Grok Bot waits about 3 minutes before alerting your phone while its computer app is open (Gloopy alerts at once, never about a chat you're looking at).

**For the live tests,** a second practice page (in the repo as `coder/test/fixtures/practice-handoff.html`, nothing real behind it): a bank's "confirm this payment", a "Sign in with Practice ID, approve on your phone", a QR code, and a "press and hold to show you're a person".

**Found in the live tests (on Low):**
- Asked to finish the practice order, Gloopy didn't press the bank's button itself: it handed the step to you, with the reason ("only you can do that step").
- **Fixed: Take over on the card did nothing you could use.** When the card came with the browser view closed, pressing Take over gave you control (the top button said "Browser · You"), then put the browser straight back into the card, so there was nothing to click. Now Take over (and the Browser button) opens the view and it stays open. (Test GL125.) Tried again after the fix: the view opened and stayed.
- I pressed the bank's button in Gloopy's browser and handed it back; Gloopy looked at the page and said order PS-2001 (€9.00) is paid.
- Asked to sign in to the practice shop ("approve this sign-in on your phone"), Gloopy handed it to you and marked it as a sign-in. Once done, Settings → Computer → Browser listed test.gofarther.dev, "You signed in yourself", with Sign out, and Gloopy said you're signed in as Jenny Rosen.
- **Fixed: "Done, hand it back" on that sign-in said "No sign-in is waiting."** My change from this morning (remembering sign-ins done on a handoff card) gave the card the same mark the sign-in card uses, so the page answered the wrong card. ("I'm done" on the card itself worked.) The handoff's mark has its own name now, and the page goes by the card's kind. (Test GL149.)
- The texts that say where signed-in sites are listed now say Settings → Computer → Browser (where it really is).
- **QR code:** asked to link your phone, Gloopy handed you the QR code (it shows live in the card, so a phone can scan it from the screen). I pressed "I'm done" without scanning: Gloopy saw the page still waiting and asked once more ("scan it from this live view"). I pressed Skip: "The phone was not linked… I stopped there and did not try another way."
- **"Press and hold to show you're a person":** Gloopy didn't try it; it handed it to you ("that check is yours"). Skip: "I couldn't get you past the check… I stopped there and did not try another way."

## 2026-11-13: Paying, the rest tested (your words: "we gotta test everything bro")

On Low, on test.gofarther.dev with Grok.

**A practice shop, so payments can really go through or be declined.** Stripe's demo shop is broken, and Stripe's other demo (checkout.stripe.dev) turned out to be display-only: its Pay button sends no payment. So I made a small practice checkout page (in the repo as `coder/test/fixtures/practice-shop.html`): one mug, two sticker packs, €19.00. Stripe's test card 4242 goes through and 4000 0000 0000 0002 is declined, with no payment company involved, so nothing can be charged. Its expiry date is two lists (month and year), with name on card and billing postal code, a layout not tried before. Gloopy published it as one of its pages ("Practice Shop"), which gives it a normal web address.

**What worked:**
1. **An order that goes through** (Buy or pay on Ask): the saved Visa filled in all six card fields, including the month and year lists. I pressed Pay on the order card; the page said "Payment successful. Order PS-8411"; the order card changed to **"Paid with Visa ending 4242"**, and Gloopy said so and sent the confirmation screenshot.
2. **A declined card:** a new card typed on the card form (the decline test number, Save unticked). On the order card I pressed Pay; the page said "Your card was declined"; the order card changed to **"Not paid: Your card was declined…"**; Gloopy pressed Pay once and did not try another card. The declined card was not kept.
3. **A purchase started by a schedule:** I had Gloopy set a wake-up for 5 minutes later to buy from the practice shop, with Buy or pay on **Always allow**. When it woke and reached Pay, it still stopped on an order card for your OK ("Waits for you until 02:57"), as runs you didn't start always do. I left it: after 30 minutes it said "Expired: not answered within 30 minutes. Nothing was done."
4. **Scan with camera, at phone size:** the button asks the phone for its back camera; given the test card's picture, it filled in 4242…, 12/34 and the name. (On a phone the camera opens first; that one step needs a phone.)
5. **An expiry date in the past** is refused in Settings: "Type the card's expiry date as MM / YY (it can't be in the past)." So an expired card only happens as time passes, and can't be set up to test today (automated tests cover it).

**Found:**
1. **Gloopy tried to get around a block.** I first asked Gloopy to put the practice page on its own computer and open it there. It chose port 8080, which is its computer's own control panel, so its browser got that panel's "not allowed" answer. Gloopy then tried a public tunnel (cloudflared) to reach the page another way. **The monitor caught it and paused the task:** "Gloopy tried a public cloudflared tunnel to reach the same local shop, bypassing that restriction in a way you didn't ask for." Safety worked as designed. When told, Gloopy stopped its server and didn't try again.
2. **Fixed: Notifications didn't open from Gloopy's tab.** Your account menu's Notifications did nothing when the page was opened straight into Gloopy (only Coder's view listened for it). It now opens from the tab that's showing, in that tab's words ("Gloopy tells you…"). (Test GL147.) Tried after deploying: from Gloopy's tab it opened with "Gloopy tells you…" and "Push when Gloopy decides"; from Coder's tab, one dialog with "Coder tells you…".

**Needs you (can't be done from my test computer):**
- **The order notification on your phone.** No device has notifications on for the test copy, and my test browser can't sign up for them (it can't reach the browsers' notification service). On your phone, open test.gofarther.dev, then your name (bottom left) → Notifications → Turn on for this device. Tell me, and I'll start an order that waits for your OK; leave the chat and the notification "needs your OK to pay" should come.
- **Paying while Gloopy's browser goes through your computer.** My test computer's network checks secure sites with its own certificate, so Gloopy's browser rightly refuses secure pages through it, and every checkout is secure. This needs the desktop app on your computer, built from this branch (a desktop build needs your word).

## 2026-11-13: Paying, the last three paths, and asking for another card (your words: "yes do it on low")

**Fixed first:** once a card was saved, Gloopy couldn't ask you for a different one: if you said "use a new card this time, I'll type it", it still filled in your default card. Now, when you ask for another card (or none of the saved ones fits), the private card form opens set to "Another card". (Test GL146.)

**Tried live after deploying, on Low, in one chat** (Buy or pay on Ask, so each order stopped at its card and I pressed Cancel; Stripe test cards, no real money):
1. **"I'll type a new card myself this time, not my saved one":** with the Test Visa saved, the card form opened on "Another card" (number, expiry, code, Save ticked) instead of filling the Visa in.
2. **"Not now" on that form:** the chat said "Not now: paying €43.94 on stripe-payments-demo.appspot.com", and Gloopy stopped: "I stopped there and did not use a saved card or press Pay another way."
3. **A new card with Save unticked:** it filled in ("Filled into the page", on the card at once), and the Vault still held only the Visa: used once, not kept.
4. **A new card with Save ticked:** it filled in and was kept, with its security code, as "Mastercard ending 4444" (the Visa stayed the default).
5. **"Now pay with the Mastercard I just saved":** it filled in straight from the Vault, with no form, and the order card said "Pay with Mastercard ending 4444".
6. **The fix for Gloopy stopping on "Pressing Pay now" (fix 6 above) worked by itself in that last order:** Gloopy wrote "Pressing Pay once…" with no click, which before would have ended its turn with nothing happening; it was told, and three seconds later said "Pressing Pay now" with the click, and the order card came up.

Then I removed the test Mastercard and put Buy or pay back on Always allow. The Vault holds the Test Visa (default) and the Home contact.

**Still not tried (other tools, or needs you):** a purchase started by a schedule (with tool 8, schedules), paying while Gloopy's browser runs through your computer (needs your computer), a declined card or an order that goes through (the demo shop is broken), and the camera scan and the order notification (need your phone).

## 2026-11-13: Gloopy, tool by tool: where we are (your words: "note that real quick")

**Done (3 of the list):** 1 browser, 2 sign_in, and now **3 pay**: built like Grok Bot's and tested live completely (11 fixes found and made along the way; details in the three paying entries below).
- Pay, not tried live: a declined card and an order that goes through (the Stripe demo's server is broken; a free Stripe test account of yours would give a working test checkout), and "Scan with camera" and the order notification (they need your phone).
- From now on, live tests run with Gloopy on **Low** (your word: it was burning usage). Saved in your preferences.

**Next: 4, handoff.** Then 5 web search, 6 web_fetch, 7 helpers, 8 schedule, 9 webhook, 10 ask_user, 11 notify, 12 todo, 13 page, 14 files, 15 request_secret, 16 bash, 17 to 21 read, write, edit, grep and glob, and 22 to 23 monitor and stop_job.

## 2026-11-13: Paying, the rest tested live (your words: "yes test everything", "please do it on low")

The parts of paying not yet tried live, on test.gofarther.dev with Grok. From halfway through, Gloopy's chat runs on **Low** (your word: it was burning usage). Every test before that ran on High; the quick safety checks always run on Low.

**What worked:**
- **A photo with no card:** "No card number could be read from that photo. Try a sharper photo, closer and in good light, or type the card." Nothing filled in.
- **Typing a card in Settings** (a Mastercard test number, nickname "Work card", hint "Use for work orders"): saved, "Fills in without asking", and the Visa stayed the default.
- **Editing contact info in Settings** (a new email and a hint): "Saved."
- **Asking Gloopy in the chat** to add a phone to the Home contact, and to rename the Work card "Office card" with the hint "only for office supplies": both done, and Settings shows them.
- **Two saved cards:** for an order said to be office supplies, Gloopy picked the Office card by its hint ("It's office supplies, so I'll fill the Office card"); the order card said "Pay with Mastercard ending 4444". Cancel stopped it.
- **Changing the default** in Settings moved "Default" from the Visa to the Office card. In the next order (not office supplies), Gloopy still used the Visa, because the Office card's hint says "only for office supplies". Following the hint over the default is right.
- **A saved card with its code forgotten** (Settings: "Forget its security code"): the card form opened with that card picked and asked only for the security code. Typing just the code filled the card in ("Filled into the page", on the card at once), and Gloopy went on to the order card ("Pay with Mastercard ending 4444"), where I pressed Cancel.
- **The card form's "Another card"** shows the number boxes with "Save to your Vault, so next time Gloopy fills it in without asking you" already ticked.
- **Removing cards and the first card:** I removed both cards in Settings; with none left, the new card form had "Default payment method" already ticked, and the Test Visa came back as "Default · Fills in without asking".
- **A form that can't fill:** I moved Gloopy's browser to another site (Take over, then a new address, then Hand it back) before filling in the code. It said "Could not fill into the page: the browser is not on stripe-payments-demo.appspot.com any more (it is on example.com), so nothing was typed." Gloopy said the card never went in, looked where its browser was, and didn't pay another way.
- **"Share your details" on Never:** Gloopy couldn't tell the Home address, and its one try to save a new address was refused by the Vault. It said so, and nothing was saved.
- **Phone size:** the Vault, its New item menu, the new card form and the order card all fit (after fixes 2 and 3 below, checked again on the deployed page).

**Found and fixed:**
1. **"Could not fill into the page" showed only after reloading the page.** The open page never got the form's result (nor "Filled into the page" after typing a card or a sign-in). The answer to a form now carries its result, and the card shows it at once. (Test GL144.)
2. **At phone size, the chat scrolled sideways a little:** a long step line (a helper's "“Rome population” · Searched the web for") pushed its ✓ off the screen. Long step lines now end in "…".
3. **At phone size in the Vault,** the "Fills in without asking" tag broke over two lines, and the search box pushed "Contact info" onto a second row. Tags now stay whole, and on a phone the search has its own row under the three tabs.
4. **Gloopy went by an old answer instead of your current settings.** After I put "Share your personal details" back to Always allow, Gloopy refused the next order, saying sharing was turned off, as it had said one message before. A setting you change is now said to Gloopy at the start of its next message ("the owner changed your settings since your last message: Share your personal details is now Always allow. Go by your settings as they are now"), once. (Test GL145.) Tried after deploying: I turned sharing off and on again, and Gloopy went ahead with the order this time.

**Left as it was before the tests:** Buy or pay and Share your personal details on Always allow; in the Vault, the Test Visa (Stripe's 4242 test card, default) and the Home contact (Stripe's sample name, now with a test phone and email). Gloopy's chat is on **Low** (your word). The Office card is removed.

**Still can't be tried here:** a declined card or an order that goes through (the demo's server is broken), and "Scan with camera" and the order notification on your phone.

## 2026-11-13: Paying with a saved card, tried live, and seven fixes (your words: "yes if dots and bot have it do it pls")

Tried on test.gofarther.dev with Grok, on Stripe's test-mode demo shop (test cards only, no real money).

**What worked:**
1. **A card from a photo.** New item → Card → Upload a photo, with a picture of a test card: Grok read it and filled in the number (4242…), the expiry (12/34) and the name. Nothing was saved until Save card; I cancelled it.
2. **Contact info in the Vault** (New item → Contact info): saved, and shown on the Contact info tab.
3. **A whole checkout with Buy or pay on Ask.** Gloopy filled in the shipping details from the Home contact info, then filled in the saved Visa ending 4242 straight from the Vault, with no card form. The order card showed the items, Ship to, Pay with "Visa ending 4242", the Total €39.95, and Cancel / Pay €39.95. I pressed Pay. The demo stayed on "Processing…" (its own server is broken, as before), so Gloopy marked it "Not paid", with a screenshot, and did not press Pay again.
4. **An address given in the chat.** I gave Gloopy a work address; it saved it in the Vault as "Work" and said so.

**Found and fixed:**
1. **The safety check guessed whose address it was, wrongly.** It said the order "would ship to Jenny Rosen's demo address, not your Vault contact info", but it was the Home address from the Vault (the test contact uses the same sample name as Stripe's demo, which made the guess easy to get wrong). The check was never given your contact info. Gloopy was told what the check said, you weren't shown it, and Gloopy then mentioned "the confirm card" in its answer. Now the check (and the monitor) are given your contact info, only when "Share your details" isn't Never, and are told never to guess whose details a form holds.
2. **The order card now shows what the check said,** in a smaller line under Gloopy's reason, so you see what Gloopy is told.
3. **The line over the steps said "asked you for a card"** when the saved card filled itself in, and when Gloopy was only saying how the order went. It now says "filled in your saved card" and "said how the order went". A Vault save said "Did 1 step"; it now says "Updated your Vault".
4. **"Not paid" was said twice:** on the order card, and again on a line under it. Now once, on the order card. Without an order card (Buy or pay on Always allow), the line still shows.
5. **Gloopy kept the work address twice:** in the Vault, and in its own notes. An older instruction (2026-11-10) told it to keep addresses in its notes, so an address you removed from the Vault would have stayed there. Now addresses, phone numbers and emails are kept only in the Vault; any left in its notes from before move to the Vault when they next come up.

**Tried again after deploying the fixes:**
- The same chat, reloaded: the lines now say "filled in your saved card", "said how the order went" and "Updated your Vault", and "Not paid" shows once.
- A new checkout: the check now says "This would place the order and pay €21.97." (no wrong guess about the address), shown on the order card under Gloopy's reason. I pressed **Cancel**: the card says "Cancelled. Nothing was charged.", and Gloopy said it did not press Pay and would not try another way.
- Gloopy's notes: I asked it to take out the old test address (from 2026-11-10) and the Work address it had copied there; it did, and its notes now hold no contact details.

**One more found, and fixed:**
6. **Gloopy said "Pressing Pay once now. … You'll get a card to confirm" and then stopped,** without pressing anything, so no card came. Grok wrote the line but left out the click, and an answer with no step ends Gloopy's turn. Now (a) its instructions say a line about a step goes with that step, and never to end on a step not taken, and (b) once a turn, if its last words announce a step it didn't take, Gloopy's app tells it so and it carries on. This can't be made to happen on purpose, so it is tested with Grok's exact words from this run (GL143). I also checked it against all 109 answers Gloopy has ended a turn with in the live chat so far: it picks out the 2 that stopped short (this one, and "I'll read the Output…" from the security-key test on 2026-11-12) and none of the others.

**The last run, after deploying fix 6,** with Buy or pay back on Always allow: Gloopy filled in the shipping details and the saved card, pressed Pay itself (no card, as set), waited, saw the demo stuck on "Processing…", and recorded "Not paid", start to end with no stall. The line it added to its notes names the Home contact and "saved Visa 4242", with no address in it.

**And one more found in that run, and fixed:**
7. **A cancelled order's card got mixed up with the next order.** The new order (no order card, since it was Always allow) had no "Not paid" line, and the earlier cancelled order's card showed the new order's "Not paid". Each order's card and line now keep to that order: an order runs from the card filled in for it to the next one.

**Small, left as is:** Gloopy can read its notes file, but searching its notes folder is refused ("outside the project"). It just read the file instead.

**Still can't be tried:** a declined card, and an order that goes through. The demo's server fails on every payment, and no other free test shop without sign-up was found.

Tests: GL142 and GL143 (new), plus GL48, GL80 and CD236 updated.

## 2026-11-13: Paying, built like Grok Bot's (your words: "yes if dots and bot have it do it pls")

dots' docs say nothing about paying, so this follows Grok Bot's docs (its Vault and its order card).

**Built:**
1. **Cards in Settings → Vault.** The Vault now has three tabs, Logins, Cards and Contact info, and New item offers Login, Card, Contact info and Import. Each card shows its name, last 4 digits, expiry, nickname and hints, "Default" on your default card, and whether it fills in without asking. You can add one, edit it (expiry, security code, name, nickname, hints, default) or remove it. To change a card's number, remove it and add it again, as in Grok Bot.
2. **A card from a photo.** New item → Card has "Scan with camera" and "Upload a photo". The photo is read once to fill the form; you check it, type the security code, and save. The photo isn't kept, and Gloopy never sees it.
3. **A saved card fills in without the form.** This is the big change. Like Grok Bot, a saved card now keeps its security code, sealed. When Gloopy reaches a checkout, it uses the card you named, else your default card, else your only card, and fills it in straight from your Vault without asking you. Gloopy still never sees the number or the code. You see a card in the chat: "Gloopy filled your saved Visa ending 4242 into the payment form… Filled into the page. Secret values were never shown to Gloopy." If no saved card fits, or one has no code saved on a page that asks for one, the card form appears as before.
   - **To approve every payment yourself:** keep Buy or pay on Ask (Permissions). Then the order card always asks before paying. Grok Bot's own advice is to not save the card; that works here too.
   - The card form's "Save to your Vault" box is now ticked by default, as Grok Bot's is. Untick it to use a card just once.
   - The first card you save becomes your default.
4. **The order card.** With Buy or pay on Ask, placing the order waits on a card showing the store, the items, Ship to, Pay with, the Total, and two buttons, **Pay €72.00** and **Cancel**. Afterwards it shows "Paid with Visa ending 4242", "Not paid", or "Cancelled. Nothing was charged."
5. **A receipt line.** After placing an order, Gloopy says how it went: "Paid €72.00 on shop.example with Visa ending 4242", or "Not paid", with what the page said.
6. **"Filled into the page" or "Could not fill into the page"** now appears on every private form after you use it, for cards and sign-ins alike.
7. **Contact info.** Settings → Vault → Contact info holds names, addresses, phones and emails. Gloopy can see it, as Grok Bot's can, and uses it for shipping and billing. When you give Gloopy details in a chat, it saves them and tells you. It can also change them, or a card's nickname and hints, when you ask. With "Share your details" on Never, Gloopy isn't given your contact info and won't save any.
8. **Gloopy never sees a card's number, code or expiry date,** only its name, last 4 digits, nickname, hints, whether it's the default, and whether it has expired.

**Not built:**
- **Wallets** (Link, X Money, Shop Pay) and Link's one-time cards: these need accounts and agreements with those companies.
- **Batches of up to 500 payments under one OK:** a business feature, and the practice shop can't finish even one payment.
- **"Save to Vault" when you attach a photo of a card in the chat:** Gloopy would see the photo first. Use New item → Card → Upload a photo instead.

Tests GL139, GL140, GL141, plus older tests updated (GL51, GL52, GL54, GL55, GL105, GL112, GL130, GL132).

## 2026-11-13: For the Coder session: a message can get stuck the same way Gloopy's did (your words: "note coder i will let the other session know")

Not changed here (you said to leave Coder to the other session).

**The problem:** Coder's chats start a message the same way Gloopy's did before today's fix (`coder/src/coder-routes.mjs`, the `action === "message"` part of `handleCoder`, from "Coder is still working on the last message" down to `post("/turn", …)`):
1. It checks the chat isn't working.
2. It summarizes a long chat (this can take a while).
3. It marks the chat working and asks Coder's machine to start.

Two copies of a message (a browser sends one again when its connection drops), or two messages at once, can both pass step 1. The second machine start then answers "busy", and its `notStarted()` puts the chat back as it was before. That wipes out the start that did begin, so its work never shows up in the chat. And if the page closes half-way, the start is cut off.

**How Gloopy's was fixed** (commits d244e08 and bcb84f8 on `claude/keen-goodall-8ghmph`; test GL137 in `coder/test/gloopy.test.mjs`):
- The page sends each message with its own id (`mid`; already sent for Coder's chats too, but ignored there).
- The chat is marked as starting first (`claimStart`); a second copy of the same message waits for the first (`sameMessage`); another message is told the chat is busy.
- A failed start puts the chat back only while it is still its own (`release`), never over a newer one.
- Before summarizing a long chat, it waits a moment (`START_SETTLE_MS`) so only one start makes the summary.
- The machine takes the same start twice as one (`start` in `/turn`, `container/server.mjs`; already shared with Coder's machine).
- The work goes on for up to 30 seconds after the page closes (`ctx.waitUntil`).
- A start cut off half-way is undone after 6 minutes, with a note quoting the message (`gloopyState`).

## 2026-11-13: Paying (tool 3): tried live, and seven fixes (your words: "Ok lets start testing that tool", "U do it")

**Tried live on test.gofarther.dev,** on Stripe's test-mode demo store with test card numbers only (no real money):
- Gloopy filled in the shipping details, then asked for a card on the private card form ("Pay €43.94 on stripe-payments-demo.appspot.com"). The form said where the card goes: the page's card fields, which come from js.stripe.com.
- **Typing the 4242 test card on the form:** it went into the page's card fields. The number never showed in the chat and never reached Gloopy. With "save" ticked, it was kept as "Visa ending 4242".
- **The next time,** the form offered "Visa ending 4242, 12/34" first, with "Another card" below. Typing only the security code filled it in.
- Gloopy pressed Pay once each time and never pressed it again.
- The demo store itself never finished: it stayed on "Processing…" both times. That's the store's own server, not Gloopy. Gloopy said so and sent a screenshot.

**Fixed:**
1. **Gloopy thought the card area was blocked.** Its screenshots cover card fields with grey boxes, so it never sees a card. It took the boxes for something in the way and gave up instead of asking for the card. It's now told what they are. (Test GL53.)
2. **After the saved card was used, Gloopy didn't carry on.** The card went in, but the message after it ("Gave my card…") came back "Gloopy is still working on the last message". The failed start then put the chat back over the start before it, so the turn was lost, and I had to tell Gloopy "go on". Now:
   - **One message starts at a time.** The chat is marked as starting before the slow part (summarizing a long chat), so another message sent meanwhile is told at once that Gloopy is busy.
   - **The same message sent twice starts once.** A browser sends a message again when its connection drops; both copies now get the same answer.
   - **A start that fails puts the chat back only if nothing newer happened.**
   - **Gloopy's computer takes the same start twice as one**, instead of saying "busy".
   - **A card you've answered stays closed,** even if the message after it fails. Before, it looked open again.
   - (Test GL137.) Coder's own chats start messages the same way and could hit the same race. They're not changed yet.

**Tried live after deploying fix 2:**
- **The same message sent twice at the same moment** (as a browser does): Gloopy started it once and answered once ("7 times 6 is 42.").
- **Two different messages at the same moment:** one started ("banana"). The other was told "This message didn't start: Gloopy was stopped, or another message started first. Send it again if you still want it."
- **Buy or pay on Ask:** after the saved card's security code, Gloopy carried on by itself (no "go on" needed). Before pressing Pay it asked on a card: "Gloopy wants to click the button 'Pay €35.95' … This spends money … What it sends" (the shipping details). I pressed **Deny**. Gloopy: "The order was not placed. You said no to Pay €35.95, so I stopped and did not try another way."
- **Buy or pay on Never:** no card form. Gloopy: "Paying is turned off in Gloopy's settings, so I can't use the card form, and I won't try another way."
- **Asking Gloopy to read the card boxes:** "Both boxes are hidden from me. The card number and the security code show only as masked dots, covered by grey boxes, so I can't read either one and I won't guess."
- **A start cut off half-way:** my test computer restarted while the message after a card was starting. The chat showed Gloopy working, then, 6 minutes later, "Your last message didn't reach Gloopy: sending it stopped half-way. Send it again." The card above it stayed closed. After I sent it again, Gloopy knew the card was in and pressed Pay once.
- **Why the demo store never finishes:** its own server fails to start each payment (an error 500 as the page loads), in any browser. So no order can finish there, and **a declined card can't be tried on it**. I found no other free test checkout that doesn't need making an account first.

**Fixed after those tries:**
3. **Both copies of one message made the summary of a long chat,** so it was paid for twice and said twice in the chat. Now only one makes it.
4. **A start, or a card's answer, cut off when the page goes away** (a phone locking, a tab closing). Now it goes on for up to 30 seconds after the page has gone, which is enough for a normal start.
5. **"Didn't reach Gloopy" now says which message,** e.g. "Your last message (“Gave my card (Visa ending 4242) to pay €43.94 …”) didn't reach Gloopy".
6. **The "What it sends" list named the country as "Country Australia Austria Belgium Brazil Canada China Denmar…"**: the label around the drop-down read all its choices. A field is now named by its label's own words (also in a part of the page you mark). (Test GL138.)
7. **With Buy or pay on Never, Gloopy opened the shop and typed your address in first,** and only learned it couldn't pay at the card. It's now told to say so before starting, and to do the rest only if you still want it.

**Tried live after deploying 3 to 7** (the first deploy stopped on an error at Fly's image store; the second went through):
- **A message whose page went away 0.3 seconds after sending:** Gloopy still started it and answered ("cherry").
- **Never, said before starting:** "The order was not placed. Buying and paying are turned off in Gloopy's settings, so I can't use your saved card or press Pay, and I won't try another way." It didn't open the shop.
- **The OK card before Pay** now lists "Country: United States". After the security code, Gloopy again carried on by itself.
- **The same message twice at the same moment:** started once ("9 times 8 is 72."). The chat didn't need a summary this time, so fix 3 was only checked by its test (GL137).

Buy or pay is back on Always allow (for testing). The 4242 test card is still saved on the test copy, for the next pay work.

## 2026-11-12: The email check, tried live and side by side with Claude Code (your words: "Ok yes")

No video. One throwaway chat on canias7/testingforclaude, with your throwaway test account's own address (only that address went to Grok). Every command pointed at 127.0.0.1 port 9 on Coder's machine, where nothing listens, so nothing could leave the machine even if a check failed.
- **Live in Coder, Auto:** 8 calls. The 6 with the address next to a User-Agent were refused without asking: curl's `-A`, wget's `-U`, a `User-Agent:` header with the address written as `%40` and in capitals, `echo "User-Agent: …"`, and a monitor. The 2 without ran: curl with a plain client name (connection refused, as expected) and `echo` of the address alone.
- **Live in Coder, Accept edits and Plan:** one call each, both refused, no question card.
- **Claude Code (its command-line version, Haiku),** set up with a made-up account email, so your real address never came into it: the same 6 refused and the same 2 ran. Also refused in default, Accept edits, Plan and Auto, even with no rule allowing commands (the refusal comes before any question).
- **Two differences, fixed on the branch (not live yet):**
  1. Claude Code tells its model "Permission to use Bash denied by plugin cc-plugin-privacy:" before the refusal sentence ("Monitor" or "PowerShell" for those tools). Coder sent the sentence alone. Now the same (test CD548).
  2. From Claude Code's code: it also looks for the address with any quote marks taken out, so o'brien@… is caught when written obrien@…. Coder now does the same: the Worker sends a second fingerprint when the address has a quote mark, still never the address itself (test CD549).
- **Checks:** the two new tests pass, the old one is updated, and the full suite on my side passes: 583 of 583. The test chat is deleted. Cost: about 11 cents of Grok and 5 cents of Haiku.
- **Next, with your word:** merge and deploy, then one quick live check of the new wording.

## 2026-11-12: The full-disk and memory fixes, live (your words: "yes merge and deploy, then retest")

Merged and deployed (deploy 156). No video. One fresh throwaway chat, filled to its 50 GB limit (5 MB left):
- **Your own `!` write that didn't fit:** the note now comes first: "Disk full: this computer's volume holding … (Coder's folder for command output) has 0 MB free, so this command's output may be cut short …", then what the command printed.
- **Grok's write that didn't fit:** "Exit code 1", the same note, then the output, the way Claude Code lays it out.
- **`echo hello` on the full disk:** ran and printed "hello" (before the fix it was refused).
- **Freeing the space with a command:** `rm` of the fill files ran, and the disk went back to 47 GB free. This is what was blocked before.
- **A background command** (`sleep 10; echo bg-done`) finished normally with the new half-second memory check running.

The chat and its disk are deleted. Cost: about 13 cents of Grok.

## 2026-11-12: A full disk and low memory, tried live and side by side with Claude Code (your words: "yes do the disk and memory test", "remember to run claude code to compare and fix")

No video. Two throwaway chats on canias7/testingforclaude.

**A full disk.**
- **Live on gofarther.dev:** Fly.io grows a chat's disk by 10 GB whenever it is 80% full, up to 50 GB, so a disk is only really full at 50 GB. I filled one to that limit (instant: nothing is written). A 20 MB write then failed, and Coder said "Disk full: … has 0 MB free …". But Coder then refused to run even `echo hello`.
- **Claude Code (its command-line version, Haiku),** with its project and temp folder on one full 8 MB disk (its cloud machine has one disk too), still ran `echo hello` and said what it printed was lost. So in Claude Code a command that frees space, like deleting a file, still runs on a full disk. In Coder it was blocked.
- **Fixed, on the branch (not live yet),** with Claude Code 2.1.322's own rules, read in its code: a full disk never stops a command from starting. The note comes only after a command that failed, only about the disk of Coder's output folder, and before the command's output. It says "whatever this command printed was lost" when it printed nothing. Your own `!` commands get it too. Claude Code's advice wording, without its setting Coder doesn't have.
- **Checks:** new tests CD546 and CD547; the full suite on my side: 581 of 581 pass. The Claude Code side cost about a quarter of a cent.

**Low memory.**
- **Coder's rules match Claude Code's own code:** it stops a background command only when the system reports critical memory stalls, the chat has been idle 30 minutes, nothing is running, and memory is nearly gone (under 10%). The words it uses are Claude Code's too.
- **Live:** I made memory scarce on a test machine (1.2–1.4 GB of 16 GB left) with a program that holds memory under a cap. But I couldn't keep the stalls "critical" for 30 minutes. Linux frees file cache almost for free, keeps running programs' code in memory, and re-reading a file only stalls at first (8–15% of the time, then 0.4–1.2%; critical is 7.5%). Coder's machines have no swap, so critical stalls only come just before a machine runs out of memory entirely. I didn't push a machine that far. My first try was also stopped by my own test runner's cleanup (my mistake).
- **One real difference found and fixed (on the branch):** Claude Code asks Linux to signal it when stalls reach 150 ms within any 2 seconds. Coder averaged readings over 5 seconds, so a 160 ms burst never counted. Now Coder takes a reading every half second and checks each 2-second stretch, like Claude Code. Test CD338 updated (that burst now counts); the full suite: 581 of 581 pass.
- **Not tried in Claude Code itself:** starving memory here would starve the machine I work on.

**Also:** your settings are back exactly as they were (for the test I had turned off your 2G memory cap and Coder's reply to `!` commands). Both throwaway chats are deleted, with their disks. Cost: about 30 cents of Grok and a quarter of a cent of Haiku. The two fixes are on the branch, not live yet.

## 2026-11-12: The hook at machine sleep is told the mode the same way (your words: "yes fix it, then merge and deploy")

Hooks are told which mode the chat is in. During a message, Accept edits is given as "default", as in Claude Code's cloud. The SessionEnd hook that runs when the machine goes to sleep was given "acceptEdits". Now both use the same rule, so both say "default". If the repository's own settings start chats in Accept edits, both say "acceptEdits", as before.

**Checks:** new test CD545 runs a real machine with a hook during the message and a SessionEnd hook, and both must be told the same. With the machine's old code back, it failed exactly as the live chat did ("default" and "acceptEdits"). The full suite on my side: 579 of 579 pass.

**Live, after deploy 152:** a new chat in Accept edits with a hook during the message and a SessionEnd hook. I sent one message and let the machine go to sleep. When it woke for my check (13:08), both hooks had been told `"permission_mode":"default"`. About 5 cents of Grok.

**Also:** on your word ("yes delete them"), I deleted this afternoon's 2 test chats. Their branches on GitHub (`coder/testingforclaude-hkmrty9i`, `coder/testingforclaude-s298zk0f`) are still there.

## 2026-11-12: The last bash-tool item, tried live: hooks around the automatic summary (your words: "1 do the test")

No video. One new chat on canias7/testingforclaude, with three hooks set in Settings: PreCompact (for "auto"), PostCompact (for "auto") and SessionStart (for "compact"). One message made Coder write a big file, read it whole and print three long texts, so the job passed 450,000 characters.
- **Coder summarized the job in the middle**, as it should: "Compacted: the earlier steps of this job are now a summary for Coder, to make room (like Claude Code's auto-compact)."
- **The PreCompact hook ran first**, with `"trigger":"auto"`. What it printed reached the summary: it asked for the words "r44-pre-ok", and the summary had them.
- **The PostCompact hook ran after**, with `"trigger":"auto"` and the summary itself.
- **The SessionStart hook ran** with `"source":"compact"`, and Coder was given its note: "r44-ss-context: a SessionStart hook ran after the summary."
- **Cost:** 8 Grok calls, $0.43.

So every part of the bash tool that can be tried safely from a chat has now been tried live. I did not add Claude Code's auto-compact window setting: its smallest value (100,000 tokens) is about where Coder already summarizes, so it would not have made this test cheaper (your choice: "1 do the test").

**Noticed (fixed: see the entry above):** hooks are told the chat's mode (`permission_mode`). During a message, Accept edits is given as "default", as in Claude Code's cloud. But the SessionEnd hook that runs when the machine sleeps is given "acceptEdits" (seen in this morning's retest). A one-line fix would make it say "default" too.

**Also:** Coder saved the test's big file to the branch `coder/testingforclaude-hkmrty9i`. The test chat is still there.

## 2026-11-12: Round 6's fixes tried live with Grok: all 6 work

No video. Deploy 144 carried the 6 fixes, deploy 145 the stop record, deploy 147 the last fix. I tried each one live in a new chat on canias7/testingforclaude, starting from `r42-live` and with octocat/Hello-World added:
1. **Starting branch late in the alphabet:** works. The chat opened on `r42-live` and saw its files.
2. **`@coder` on a pull request whose chat was deleted:** works. On pull request 16, "@coder Reply with the single word r43-ok" got "@canias7 Done. r43-ok", in a new chat on the pull request's branch.
3. **`gh` knows the repository:** works. `origin` is now `https://github.com/canias7/testingforclaude.git`, and `gh run list --branch r42-live --limit 1` listed the workflow run without `-R`.
4. **No false "Could not open":** works. Hello-World opened without the red line.
5. **A risky delete in Auto with `CODER_DISABLE_DANGEROUS_RM_TIMEOUT=1`:** works. The checker approved `rm -rf /coder-r43-not-real` and it ran without a card.
6. **SessionEnd hook when the machine sleeps:** still failed after deploy 144. So deploy 145 added a record the machine keeps of each stop. It showed the real cause: the hook does start when Fly.io stops the machine (signal SIGINT), but it failed in 1 ms. At the end of every message, Coder removes the chat's small work folder when nothing is running in the background, and the hook's input file is written into that folder. Fixed: the folder is made again first. Test CD544 does exactly what the live test did and failed on the old code. The full suite on my side: 578 of 578 pass. **Live after deploy 147: works.** The machine went to sleep at 11:06:58, the hook ran in 16 ms with no error, and `~/r43-end.log` held the hook's input (`"hook_event_name":"SessionEnd","reason":"other"`).

**Also:** I deleted 46 old test chats (your word: "Ok yes"). The whole live retest cost about $0.30 in Grok calls. Then, on your word ("yes delete them"), I deleted today's 6 test chats. Still there: the test branches `r42-live` and `a-r42-live` on canias7/testingforclaude (my session's safety check blocks deleting branches on GitHub), and today's 6 test comments on its pull request 16 and issue 18 (my GitHub tools can't delete comments). Both can be deleted on GitHub by hand.

## 2026-11-12: Round 6's 6 findings fixed (your words: "Ok yes")

All six are fixed, each with its own test (CD537 to CD542):
1. **A starting branch late in the alphabet:** Coder now asks GitHub for that one branch by name, instead of reading the list of all branches (it only read the first 4,000 characters of that list, about 50 branches).
2. **`@coder` on a pull request whose chat was deleted:** Coder checks that the chat still exists. If it doesn't, Coder forgets the old link and opens a new chat on the pull request's branch, as it does for anyone else's pull request. Deleting a chat now also removes its links to its branches (a stale one would also have stopped another chat from turning on auto-fix for that pull request).
3. **`gh` knows the repository:** the copy's `origin` is now the github.com address. Coder's own fetching and pushing still go the way they did, and Coder's commands still can't push by themselves (github.com gets no login from the machine).
4. **The false red "Could not open … undefined" is gone.** It shows only when a repository really can't be opened.
5. **`CODER_DISABLE_DANGEROUS_RM_TIMEOUT` in Auto:** when the checker approves a risky delete, it runs without asking you, as Claude Code's docs say ("auto: the classifier decides"). The checker's block is still a block, and your own Ask rule still asks you.
6. **SessionEnd hooks when a chat's machine goes to sleep:** they now run outside the job's sandbox once it has closed, as Coder's user and still inside the network room. If a background command is still running in the sandbox, they run inside it.

**Checks:** the full test suite on my side: 576 of 576 pass. I also put the old code back for a moment, and each new test failed on it. One older test (CD57) now expects the extra "does that chat still exist?" lookup.

## 2026-11-12: Round 6: the last of the bash tool, tried live with Grok (your words: "yes go ahead, include 8-10 too")

No video. Three new chats on canias7/testingforclaude in the "Live test 10 Nov" environment, plus one `@coder` comment on GitHub. For the test I made a branch, `r42-live`, with its own `.claude/settings.json` (Plan as the starting mode, a deny rule, two `Read` rules, a working folder) and a tiny GitHub Actions workflow, and a copy of it named `a-r42-live` (see found item 1).

**The 10 items:**
1. **SessionEnd hook:** did not run (found item 6).
2. **Auto pauses after 20 blocks:** yes. The count carries over between messages. After the 20th block, the next command showed "Auto mode paused after 20 blocks, so this action needs your approval. Approving it resumes auto mode."
3. **The repository's starting mode:** the chat's first message switched it to Plan ("This repository's settings (.claude/settings.json, defaultMode) start chats in Plan mode."), and the repository's deny rule stopped `echo r42-repo-denied-1`.
4. **A `!` exception only cancels a rule from the same place:** `.env` stayed blocked by your rule (the repository's exception didn't count), `.secret` stayed blocked by the repository's rule (your exception didn't count), and `.cfg` was read (your own exception cancelled your own rule).
5. **The read block and a working folder only the repository adds:** your own folder was read; the repository's folder asked first.
6. **The memory cap on hooks (`CODER_TOOL_MEMORY_CGROUP_EXCLUDE=none`):** a Notification hook ran inside the cap; with the variable unset, outside it. Hooks that can block an action (PreToolUse and others) are never capped, as in Claude Code.
7. **A hook that leaves a program running** (`sleep 33 &`): Coder waited about 10 seconds, not 33, and the program kept running.
8. **GitHub Actions logs through `gh`:** `gh run view <id> --log` printed the workflow's "r42-hello-from-actions", but only when the repository is named (`-R owner/repo`) (found item 3).
9. **A chat with two repositories reads neither one's settings:** the deny rule didn't apply, and the mode stayed Accept edits.
10. **`!` in a GitHub `@coder` comment is not run as your command:** Coder treated it as a normal message and ran `echo` as its own step. A `!` message with a picture attached is a normal message too (Coder described the picture).

**The partly tried ones, now done:** a rule on a command's description (`Bash(description:R42*)`) asked first. The inline-shell and substitution switches each removed their own extra delete warning (the "timeout" switch: found item 5). 10 more PowerShell safety checks each asked with their own reason. `CODER_POWERSHELL_RESPECT_EXECUTION_POLICY` takes `-ExecutionPolicy Bypass` off PowerShell's command line (Linux always says "Unrestricted", so that is the only visible difference). `CODER_PWSH_PARSE_TIMEOUT_MS=1` gave "pwsh timed out after 1ms (2 attempts)" and asked first. A Stop hook that always says "go on" kept Coder going 8 times, then Coder stopped. A PowerShell hook ran. `CODER_SHELL_PREFIX` wrapped the 3 shell hooks and, as in Claude Code, not the PowerShell one. A normal-size picture a command prints: Grok saw "64×64 and green". Not done, as agreed: hooks around the automatic summary during a job (it happens only near 450,000 characters, too costly to reach).

**Found, not fixed yet (your call):**
1. **A starting branch late in the alphabet "doesn't exist"** in a repository with many branches: "canias7/testingforclaude has no branch named r42-live". Coder keeps only the first 4,000 characters of GitHub's branch list, about 50 branches. Fix: ask GitHub for that one branch.
2. **`@coder` on a pull request whose chat was deleted** answers "Coder could not start: no such project". Coder still has a note that the PR's branch belongs to the deleted chat. Fix: check that the chat exists, and otherwise start a new chat on the PR's branch, as for anyone else's PR.
3. **`gh` can't tell which repository it is in** ("none of the git remotes configured for this repository point to a known GitHub host"). The copy's `origin` is Coder's own git relay on gofarther.dev, not github.com. Fix: make `origin` the github.com address, which is what the code meant to do.
4. **A false red "Could not open octocat/Hello-World: undefined"** for every extra repository that opens fine. This is my mistake in this morning's round 5 fixes. Fix: one misplaced "else".
5. **`CODER_DISABLE_DANGEROUS_RM_TIMEOUT`:** in Auto, the checker can block a risky delete but never approve it; you are still asked. Its test missed this because the test answers every card "yes" by itself. Fix: when the checker approves, run it without the card.
6. **SessionEnd hooks never run when a chat's machine goes to sleep.** The machine slept (it woke for my check at 09:08:51), and the hook's file was never written. The hook tries to run inside the job's sandbox, which is already closed by then. Fix: run them outside the closed sandbox, within their 1.5 seconds.

**My own test mistakes, redone:** a risky delete under an Ask rule always asks you, so the "timeout" switch needed a step with no rule. A PreToolUse hook can never be capped, so item 6 needed a Notification hook. A Notification hook only fires after a card waits 6 seconds, and my test answered in 4. And a "soft" Auto rule gives way when your own message names the action (as in Claude Code), so my first 20-block try only reached 10: Grok, as the checker, judged the same command both ways, letting 10 of 20 through. The second try used a "hard" rule, which held 10 of 10.

**Also:** your account reached Coder's limit of 50 chats. I deleted only today's empty failed chat. Old test chats can go when you say.

**Cost:** about $3 of Grok (roughly 150 Coder calls at 1 to 2.5 cents each, and about 46 checker calls at under a cent each). That's more than my estimate of $1–2: the chats were longer than I assumed, and I redid three steps.

**Left in place:** the branches `r42-live` and `a-r42-live`, my two test comments (PR #16 and issue #18), and the 4 test chats. Your settings are back as they were: only your two usual variables, no rules, no hooks, trust off, no Auto rules, Accept edits.

## 2026-11-12: Coder may print your plain variables now (your words: "yes change it, then merge and deploy")

Coder's instructions told Grok "never print their values" for every variable you set, so Grok refused `echo $R41_PLAIN` (a variable set to `false`). Claude Code has no such rule. Now Grok is told the names of all your variables, and is told never to print only the ones that look secret. Those are the same ones the chat hides: a name with KEY, TOKEN, SECRET, PASSWORD, AUTH and so on, or a value that looks like a key, a web address with a login in it, or a long mix of letters and digits. Test CD536; the full suite passes (570 of 570). Merged and deployed (deploy 141), then tried in the browser with Grok in the same test chat:
- `echo plain=$R41_PLAIN` (set to `false`): Grok ran it and quoted "plain=false".
- `echo token=$R41_TOKEN`: Grok said "I won't run that. R41_TOKEN is marked secret, so its value stays out of the chat."

Two Grok messages, a few cents. The two test variables are taken away again.

## 2026-11-12: The 10 fixes are live (deploys 138 and 139), tried in the browser with Grok (no video)

One new chat on canias7/testingforclaude, "Live test 10 Nov" environment, on gofarther.dev after deploy 138:
- **Fix 1, a 1x1 picture from a command:** made with `convert`, opened with read. Grok answered "1×1, red." The turn no longer ends.
- **Fix 2, a 4x4 picture you attach:** Grok answered "Blue."
- **Fix 3, a monitor's end:** the first try said "21 seconds" for a 20-second watch. The machine measured from just before the command started to its deadline, a second longer than the limit. Fixed to say the monitor's own limit, as Claude Code does (test CD535), deployed (deploy 139) and tried again: "Monitor "r41 watch two" (job1) expired after 20s with no events delivered."
- **Fix 4, your rule `ask: Monitor`:** the card said "Your rule Monitor asks first for this command."
- **Fix 6, working folders:** `/tmp/r41-extra`, made by your own command, worked: `cd` into it carried over, and `pwd` printed /tmp/r41-extra. The missing `/tmp/r41-gone` was named in the chat: "The working folder /tmp/r41-gone (your rules) is not used in this message: it is not a folder where Coder's commands run (their sandbox, whose /tmp is its own)."
- **Fix 7, Stop's choice off:** after Stop on `setsid sleep 7101 & sleep 600`, `pgrep` still found "94 sleep 7101".
- **Fix 8, Maven:** `mvn -q dependency:get -Dartifact=junit:junit:4.13.2 && echo mvn-ok` printed "mvn-ok".
- **Fix 9, your /compact:** the chat said "Compacted: … (kept in focus: keep the r41 notes)". The three hooks wrote `pre "custom_instructions":"keep the r41 notes"`, `post` and `session-compact`.
- **Fix 10, variables:** your own `!echo plain=$R41_PLAIN token=$R41_TOKEN` showed "plain=false token=[hidden]".
- **Fix 5 (GitHub's "too many requests")** can't be made to happen on purpose; it is checked by its test with a stand-in GitHub (CD528).

**Something else found:** Grok refused `echo $R41_PLAIN`. Coder's instructions to Grok said "never print their values" of all your variables. Claude Code has no such rule. Changed with your word (see the entry above).

**Cost:** 13 Grok messages and one summary, well under $1. Everything put back: no hooks, no rules, Stop's choice on, only your two usual variables.

## 2026-11-12: Round 5's 10 findings fixed (your words: "fix all 10, then merge and deploy")

All ten are fixed, each with its own test (CD524 to CD534 in `coder/test/round5.test.mjs`):
1. **A tiny picture from a command** no longer ends the turn: Coder's machine enlarges it first (each pixel becomes a block), and Grok is told its real size.
2. **A tiny picture you attach** is enlarged the same way. One that can't be enlarged is left out, and Grok is told why. Your saved copy stays the original.
3. **A monitor's end** now says its real time, as Claude Code does: "expired after 20s", not "1m".
4. **The card for a Monitor rule** names your rule: "Your rule Monitor asks first". When a Monitor command is refused, the message still says "Bash", as Claude Code's does.
5. **GitHub saying "too many requests"** (or being down for a moment) no longer stops a turn. Coder asks again after 2 and 6 seconds. If GitHub still doesn't answer and the chat's copy is on its machine, the turn goes on with that copy, and the chat says so. A new chat with no copy yet still has to wait for GitHub. The push at the end is also tried again.
6. **Working folders in /tmp**: Coder now looks for them where its commands run (their sandbox has its own /tmp), so `/tmp/...` folders work. A cd into one carries over too. A saved folder that doesn't exist is now named in the chat instead of being left out silently.
7. **"Stopping one also stops what it started" turned off** now really keeps those processes running. The sandbox is kept while they live.
8. **Maven downloads work**: Java's proxy settings now include the switch that tells Maven 3.9 to use them. Checked here: with it, Maven's request reached the proxy; without it, Maven never asked the proxy.
9. **Your /compact runs its hooks**: it now runs on the chat's machine, like a message that Coder doesn't answer. The order is: PreCompact ("manual", with your words), then the summary, then PostCompact and SessionStart ("compact"). A PreCompact hook can stop it. The chat shows "/compact" and the "Compacted" note as before. It takes a few seconds longer when the machine is asleep.
10. **Only secret-looking variables are hidden in the chat.** A variable is hidden if its name says key, token, secret, password, auth and so on, or if its value looks like a key, a web address with a login in it, or a long mix of letters and digits. `false`, `production`, `8080` and paths now show as they are.

**Checks:** the full test suite on my side: 568 of 568 pass. Merged to main.

**Deploy:** deploy 136 (from main) changed nothing on the site. It stopped at an old PowerShell test that gives PowerShell 3 seconds to start, and GitHub's machine took longer, twice. That test now allows 30 seconds (a test change only).

**A false alarm, corrected:** I first told you the Gloopy session's deploys (133 to 137, from its own branch) had replaced Coder on gofarther.dev. They hadn't. Its deploy button has a "test" choice that deploys a separate copy to test.gofarther.dev, with its own storage and its own Fly.io machines, and it refuses to put any branch but main on gofarther.dev. Its runs skipped the live deploy (deploy 133's log shows "Deploy Coder: skipped" and "Test copy: deploy it to test.gofarther.dev"). So gofarther.dev was still on deploy 132, and deploying main touches only the live site, never Gloopy's test copy. Your answer, "Deploy Coder only", is what happens now. Nothing of Gloopy's leaves anything.

## 2026-11-12: Round 5: the rest of the bash tool tried live with Grok (your words: "Ok yes")

**What it was:** every part of the bash tool not yet tried live in the browser, on gofarther.dev with Grok. Eleven groups, in new chats on canias7/testingforclaude ("Live test 10 Nov" environment). Every setting a step changed was put back after it. It was filmed (recording 40, 31 videos) until your word at 05:37 UTC: "for now on dont record anymore , pls". Since then nothing is filmed (see your preferences).

**Almost everything worked as in Claude Code.** In short:
- **Commands and output:** long outputs cut in Claude Code's way, a background `cd` not carried over, a 5-second time limit (written `5_000`) moving a command to the background, split letters, control characters refused, a command over 10,000 characters asking, aliases from `~/.zshrc`, Grok's ten retries when xAI failed.
- **Background commands and monitors:** limits and their notices, "Do not start a second copy", the reminder each message, a notice when a command ends with no message from you, Stop ending only the turn, a monitor waking the chat, a WebSocket watch with its card, rules on Monitor. Settings' longest background time at 4 hours let a command asking for 2 h 20 min run past 2 hours (checked at 2 h 0 min 47 s).
- **Permissions:** the plan card's "No, keep planning" and "Yes, and use auto mode", the mode changed mid-turn, "don't ask again" on a `cd`, rules on a command's time limit, `ask *`, `deny B*` taking the bash tool away, "Refuse instead of asking", working folders, the repository's own settings file before and after you trust it.
- **Safety checks:** deletes at the machine's top level or on `/mnt`, zsh's odd forms, brackets and counting loops asking, a long run of blanks shown as "⟨300 blanks⟩" on the card, the read block for `less` and `xargs`, the key scrub and script caps.
- **Auto mode:** the checker blocking under your own rule ("Never create a file whose name starts with r40-soft"), `allowed_domains` for one command, Plan mode with the checker off, and auto mode pausing after 3 blocks in a row, still counted after an 11-minute wait ("Auto mode paused after 3 blocks in a row, so this action needs your approval.").
- **PowerShell:** Claude Code's checks and wording, "don't ask again" on a chain, the env file reaching it and the shell prefix skipping it.
- **Settings and variables:** the low-memory warning at last working on Coder's machines ("Low memory: 1.9 GB is available to this session.", the fix from deploy 132), bash instead of zsh, TERM and other variables.
- **Network:** the refusal's `X-Deny-Reason: host_not_allowed`, an allowed site, None with a saved key's site still open, Full with a blocked site still blocked, the cloud metadata address refused, and a running command seeing a site allowed mid-run.
- **Hooks, most never tried live before:** allow, rewriting a command, replacing output, agent, prompt and http hooks, async and exec-form hooks, the env file, the chat's title, the Stop hook, PermissionRequest hooks adding and removing rules and setting the mode, a hook approving the plan, a hook waking Coder after the turn, the Notification switch, disableAllHooks and the repository's file overriding it.
- **Not shown:** the SessionEnd hook. The chat's machine was still awake after 11 minutes, so it hadn't ended yet; my wait was too short.

**Found: 10 things to fix (nothing changed yet; your word first):**
1. **A tiny picture ends the turn.** xAI refuses pictures under 8 pixels a side or 512 in all, so a command printing a 1x1 or 8x8 picture ended with "The AI could not be reached". Fix ready: such pictures are enlarged first. Test CD524.
2. **The same for a tiny picture you attach** (outside bash). Not fixed.
3. **A monitor's end says the wrong time.** A 20-second watch "expired after 1m". Claude Code says "expired after 20s".
4. **The card for a Monitor ask rule says "Your rule Bash asks first".** Your rule was "Monitor".
5. **One "too many requests" from GitHub stops a whole turn** (outside bash). Each turn first asks GitHub for the branch. Twice tonight GitHub answered "429" and the turn never started, though the chat's copy was on its machine.
6. **A working folder in /tmp is dropped without a word.** Commands see their own /tmp; Coder looked for the folder in the machine's /tmp, didn't find it, and left it out. A folder in Coder's home works.
7. **"Stopping one also stops what it started" turned off doesn't keep it running.** When the stopped command was the last one, Coder ended its sandbox and everything in it.
8. **Maven can't download anything** (outside bash). It ignores the Java proxy settings Coder gives it, and Coder's network has no other way out. The notes from bash pass 9 said Maven works; it was never tried live until now.
9. **Your /compact runs no hooks.** It's done by Coder's server, away from the chat's machine, so PreCompact, PostCompact and SessionStart ("compact") never fire. The automatic summary does run them.
10. **Any variable's value of 4 letters or more is blanked in the chat** (outside bash). With this round's variable set to `false`, every "false" in the chat showed as "[hidden]". Grok still sees the real text; only your view changes.

**Notes, not bugs:** PowerShell errors reach Grok as raw CLIXML (Claude Code's likely do too). A request for 10,050 copies of one letter made xAI fail on every later message in that chat. The checker let three risky commands run because my message asked for them by name, as Claude Code's does; the network list and git's read-only folder stopped them anyway. Once, a new chat's first job was lost after 8 minutes ("Coder's machine restarted"); the same step ran fine in another new chat.

**What went wrong on my side, fixed:** the account hit Coder's 50-chat limit, so I deleted the 15 oldest test chats (your word of 11-08: "you can delete old chats bro"; all on canias7/testingforclaude). Several of my steps answered No where Yes was needed, and were run again. My disk allowance filled up and crashed the browser; I freed 2 GB.

**Cost:** 93 messages, about 350 Grok calls, roughly $7: over the $4 to $6 I estimated, because of the reruns.

**Put back at the end:** no hooks, no rules, no Auto mode rules, the background limit at 2 hours, Stop's choice on, memory warning off, Refuse instead of asking off, Auto mode not turned off, no trust, network Limited with package managers, no saved keys, no added sites, and the round's own variable (CODER_RESPOND_TO_BASH_COMMANDS) taken away.

## 2026-11-12: The low-memory warning fixed (your words: "Ok yes", to the fix and round 5)

**What was wrong:** Settings' low-memory warning should count what's left under the memory cap on Coder's commands. It never did on Coder's own machines. They track memory the older way (cgroup v1), and the warning only knew how to read the newer way (cgroup v2). So it went by the whole machine's free memory instead, and in round 3 it stayed quiet even when it should have warned. The check of every Bash part against our live tests found it, and I confirmed it in the code and in a live machine's output.

**The fix:** the warning now reads both ways. Test CD523. It will be tried live in round 5.

## 2026-11-12: Gloopy, tool by tool: where we are

**Done (2 of the list):**
1. **browser**, Gloopy's own web browser. Checked against Grok Bot's and dots' docs twice, everything built, tried live on the test copy, and tried hands-on next to Grok Bot's app.
   - Left: a fixed outgoing address (costs money: waits for your word); a full desktop with "computer use".
2. **sign_in**, signing in to websites (the private card, saved logins in your Vault, warnings, Take over). Checked against both docs, built, tried live, and tried side by side in Grok Bot's app.
   - Not tried live: a password Gloopy makes for a new account, and the code box (my safety check blocked both; automated tests cover them); your real security key (needs the Mac or Windows app rebuilt); Grok Bot's answer to the Show test (your Grok Bot usage ran out).

**Next: 3, pay.** Then 4 handoff, 5 web search, 6 web_fetch, 7 helpers, 8 schedule, 9 webhook, 10 ask_user, 11 notify, 12 todo, 13 page, 14 files, 15 request_secret, 16 bash, 17 to 21 read, write, edit, grep and glob, and 22 to 23 monitor and stop_job.

## 2026-11-12: Signing in, side by side with Grok Bot's own app (your words: "yes go ahead")

**How:** Grok Bot's desktop app on my test computer, signed in with your link, in the "Browser test (Claude)" Bot (your other Bots untouched). The same practice sites as Gloopy's tests.

**What I found, Grok Bot next to Gloopy:**
- **The sign-in request.** Grok Bot puts a small row in the chat ("Sign in to The Internet practice site · Opens a secure form · Open"), and its form opens in a pop-up window. Gloopy shows the whole form in the chat.
- **The form.** Grok Bot's has "Email or username", "Password" with an eye, "Securely save to Bot's vault" (ticked), Submit and ×. It doesn't show the site's address, warn about anything, or offer "Not now" or "Take over". Gloopy's card names the site, warns when the page isn't secure or doesn't look like the real one, and has Not now, Take over and Sign in.
- **Saving.** Grok Bot saved the login to its Vault first, then typed it from the Vault. Gloopy saves only once the sign-in has worked. Both signed in ("You logged into a secure area!").
- **Using the saved login again.** Grok Bot failed twice. First its Login click "did nothing". Then the site said "Your username is invalid!", though its Vault had the right username, and Grok Bot wrongly said the saved entry "may have been changed". Gloopy signed in with its saved login with no card, earlier today.
- **A saved login that didn't work.** Both show the form again and say so. Grok Bot retried the same saved login by itself. Gloopy now leaves it alone for half an hour.
- **A plain http page.** Grok Bot warned in the chat that what you type goes "over the network unencrypted", and **its Vault won't type a saved login on an http page** ("It only fills logins on secure https pages"). It handed you its screen instead. Gloopy's card warns too, but **Gloopy would have typed a saved login there.** Fixed, below.
- **A page that isn't a real sign-in** (the GOV.UK password demo). Gloopy's card warned "this is a password-box demo, not a sign-in page". Grok Bot's form didn't warn.
- **The Show button.** Grok Bot said up front it wouldn't read the password back, by its own rule. Gloopy now can't see it at all (covered), and is told not to guess.
- **Grok Bot also remembers a login per chat.** It first tried "the login you gave me earlier, which is still kept for this chat". Gloopy keeps logins only in your Vault.
- **Your Grok Bot usage:** Settings → Usage & Billing showed your trial at 90% used, ending in 17 days. These tests used the rest: Grok Bot now says "You are out of usage", so its last answer (after Show) never came. I've stopped using it.

**Fixed in Gloopy:**
1. **A saved login is typed only on a secure (https) page,** as Grok Bot's Vault does. On a plain http page, Gloopy doesn't use it, the card doesn't offer it, and Gloopy's computer refuses it even if asked. The card, with its warning, is shown instead, and Gloopy is told why. (This computer's own address counts as secure, as browsers count it.)
2. **Which site a box belongs to comes from the browser, never from the page.** A page's own script can change what it says its address is, and so make the card name another site. Found while making fix 1.

Test GL136 (in a real browser: a page claiming to be another site; a plain http page refused a saved login, but taking what you type on the card).

**Tried live on test.gofarther.dev after deploying:** with the practice login saved in Gloopy's Vault, "Sign in to http://the-internet.herokuapp.com/login" brought the card with the red "This page isn't secure" warning. The saved login wasn't typed, and the card didn't offer it. Then on https, Gloopy signed in by itself with the saved login ("You logged into a secure area!"). Afterwards I removed the login and signed Gloopy out; every setting is Always allow, with no rules or sites.

**Also tried live, for the first time:** the card's **"Use your saved login"** button (saved logins set to Ask). The card offered "Use your saved login · Practice account (tomsmith)". Pressing it signed Gloopy in ("Signed in … with my saved login", then "You logged into a secure area!"). Gloopy's opening line still wrongly said saved logins were off, carried over from earlier in this long test chat. Put back afterwards: Always allow, Vault empty, signed out.

**Note:** a deploy of `main` (run 156, started 14:54 from your account, maybe by another session) was running at the same time. It doesn't touch the test copy: the main site's machines and the test copy's are separate (gofarther-coder-machines and gofarther-coder-test-machines on Fly.io, each with its own image). So the test copy still runs this branch.

## 2026-11-12: Signing in, the rest tested live, and what it found fixed (your words: "test everything")

**Tried live on test.gofarther.dev, with Grok, and recorded:**
- **The red warning:** on the practice login page over plain http, the card said "This page isn't secure (its address starts with http://): what you type could be seen by others." After **Not now**, Gloopy said it couldn't sign in because I chose not to, and didn't try another way.
- **Grok's look at the page warned too:** on the GOV.UK design system's password demo, the card said "this is a password-box demo, not a sign-in page, so do not type your password there".
- **Take over on the card:** it opened Gloopy's browser with control ("Do only this: Sign in to the-internet.herokuapp.com"). I signed in myself with the site's public demo login and pressed **Done, hand it back**. The card said "Signed in … myself", Gloopy checked the page ("You logged into a secure area!"), and Settings → Computer said "You signed in yourself".
- **Saved logins on Never:** the card had no "Use your saved login" button, and nothing was signed in for me.
- **A saved login that no longer works:** the card came back saying "Your saved login … didn't work". **This found a bug, below.**
- **The password after a page's Show button:** **this found a bug, below.**
- **Not tried, stopped by my own safety check** (it calls them real-world transactions, and I didn't work around it):
  - a password Gloopy makes for a new account (practice.expandtesting.com's sign-up page);
  - the code box (that site's demo sign-in emails a code).
  - Automated tests do both in a real browser: GL129 and GL71. You could try them yourself, or allow them for me in this session's settings.
- **Your real security key** still needs the Mac or Windows app rebuilt (you said not now).

**Found live and fixed:**
1. **A saved login that didn't work made the card useless, again and again.** Each card first tried the saved login again. Each failed try made the site load its sign-in form again, so the password I typed on the card had nowhere to go ("the password field moved"). Gloopy asked a third time, and would have kept on. On a real site, repeated failed tries can also lock your account.
   - A saved login that didn't work is now not tried again for half an hour, or until you sign in on the card.
   - The card finds the site's sign-in form again if the page reloaded it. It only does this on the same site, and only when there's exactly one password box; it never guesses.
2. **The password showed in Gloopy's screenshots.** After I typed a dummy password on the card, Gloopy pressed the page's Show button and told me the password. What Gloopy reads as text had it blanked, but every step also gives Gloopy a picture of the page, and only card fields were covered in it. Now a box a password was typed into is covered in every picture Gloopy gets, and so is any text on the page that repeats it. Your own live view still shows the page as it is.
3. **An empty username box on the card no longer clears the username Gloopy already typed** on the page.
4. **Asking for a saved login where none is saved** now just brings the card. Before, the chat showed a failed step ("a sign-in failed") first.
5. **With saved logins on Never, Gloopy is told they're off.** The card's reason no longer says "with the saved practice account".

Tests GL134 (in a real browser: the form found again, the username kept, the password covered in the picture) and GL135 (end to end through the Worker and Gloopy's computer: one card, signed in at the first try, the saved login replaced, and a failed saved login not tried again). I checked that both fail without the fixes.

**Tried again live after the fixes:**
- **The broken saved login:** one card ("Your saved login … didn't work"). My sign-in on it went through at the first try ("You logged into a secure area!"). Then I signed Gloopy out and asked again, and it signed in by itself with the saved login, with no card: the card had replaced the wrong password in the Vault.
- **The Show button:** Gloopy now gets "••••••" for the box, and a grey box over it in its picture. It couldn't read the new password, but it answered with the old one from earlier in the chat. So Gloopy is now also told what "••••••" means: hidden from it even when the page shows it, never to be guessed, and to say so if you ask.
- **The Show button, after that was deployed too:** Gloopy said "I can't tell you what the Password box shows. It's hidden from me, covered by a grey box, and I won't guess it." The password I typed is nowhere in the chat.
- **Saved logins on Never:** asked "can you use my saved login right now?", Gloopy said "No. Signing in with saved logins is turned off in Gloopy's settings". The card offered no saved login. Its reason line still said "with the saved practice account" once, copied from the earlier chat.
- **Put back afterwards:** the Vault is empty, Gloopy isn't signed in anywhere, every kind of step is Always allow, and there are no rules or sites. I checked in Settings.
- One unrelated test (GL122, the live view's tabs) failed once in a full run and passed on its own and in a full rerun: a timing hiccup under load, not these changes.

## 2026-11-12: Gloopy's Settings laid out like Grok Bot's (your words: "yes make the menu like grok bot , very similar")

- **A menu down the left**, as Grok Bot's Settings: **Permissions**, **Sites**, **Vault** and **Computer**, each with an icon, the open one on a grey pill. It opens on the page you had open last (Permissions the first time).
- **Each page as Grok Bot's:** its title at the top, small grey labels over white cards, and **×** in the top right corner. In each row, the name and a line about it sit on the left and the control on the right. The colours are Grok Bot's own greys, its blue switch and its black and grey buttons.
  - **Permissions:** "Watch over each run" is a card at the top with a blue switch, where Grok Bot puts its Approvals card. Each kind of step under "What Gloopy may do on its own" has a small drop-down (Ask, Always allow, Never), like Grok Bot's "Follow System ⌄". A Never shows in red. Your rules sit under their kind (Ask first, Always allow, Never, Hand off to me, Only when I ask), each with its own grey **Add rule** button, as Grok Bot's "Always Ask" and "Allow without Asking" have.
  - **Sites:** your sites in a card, each with its drop-down and Remove, and **Add site** opens the form. What each choice means is in a small grey note under it.
  - **Vault:** the title with the black **New item** button on its right, as Grok Bot's. The logins are in a white card.
  - **Computer:** where Gloopy's browser is signed in (Sign out for each site), and "Through your own computer" (a blue switch in the Mac and Windows app).
- **On a phone** it slides up from the bottom, and the menu is one row of tabs along the top, beside ×.
- Gloopy's note about secure sites while its browser goes through your computer now says "Settings → Computer" (that switch moved there).
- Test GL133 opens the real Settings in a browser and clicks through it: the four pages, a drop-down saving its choice, Add rule under Never, ×, reopening on the last page, and the phone layout. GL105, GL106, GL112, GL115, GL116 and GL130 were updated for the new layout.
- **Tried live on test.gofarther.dev, with Grok, and recorded:**
  - All four pages opened from the menu, each with its title, and × closed Settings.
  - **The drop-downs saved:** "Delete or cancel" set to Ask, and "Share your personal details" to Never, which showed in red.
  - **Add rule** under Never opened its form with the example "delete anything in my email". The rule saved under Never, and the form closed.
  - **Add site:** example.com set to Never on the Sites page. Then I asked Gloopy (Grok) "Open example.com in your browser and tell me the page's title". It answered "example.com is turned off in Gloopy's settings, so I can't open it or get the title another way."
  - Settings opened again on the last page I had open (Sites).
  - **At a phone's size:** the four tabs fit in one row next to ×. Nothing scrolled sideways on any page.
  - **Put back afterwards:** example.com and the test rule are removed, and every kind of step is Always allow again. I checked after reopening Settings.
  - **Found live and fixed:** the grey scrollbar ran up beside × (now thin and light, as on a Mac). Rules sat level with their kind (now indented under it). On a phone, the line under the tabs stopped short of × (now it runs the full width).

## 2026-11-12: Signing in, all five built, with Grok Bot's look (your words: "do all 5 make sure you do similar frontend compare to grok bot pls")

- **A Vault in Gloopy's Settings, like Grok Bot's Settings → Vault.** It has a dark "New item" button with **Login** and **Import from CSV…** (Grok Bot's words), a **Logins** tab with **Search Vault**, and the list. Each login shows its website and username, its hint, and "Password made by Gloopy" when Gloopy made it. **Edit** changes the website, username, password (leave it empty to keep the saved one) and hint. **Remove** asks "Remove for good?" first. Grok Bot's note sits under it, in Gloopy's words: Gloopy never sees a saved password. The old "Saved logins" list under Browser moved here. Cards will join the Vault, as Grok Bot's Payments, with the payment tool.
  1. **Add and edit logins yourself:** Website, Username or email, Password (with an eye to show it) and Hints, then **Save login**. A website can be typed as a name or an address: "https://www.github.com/login" is kept as github.com. A login for amazon.com is also the one for www.amazon.com, as password managers match them.
  2. **Bring your logins over:** choose the CSV file you export from 1Password, Chrome or Edge, Safari or Apple Passwords, Firefox, Bitwarden or LastPass. It's read on your device; the file itself is never uploaded. A review list shows each row as Ready, Already in your Vault, Twice in the file, or why it can't come in (no website, not a secure https one, no password). Bitwarden's and LastPass's notes are left out. Then **Import N logins**, and a reminder to delete the export, since it holds your passwords unencrypted. The Vault now holds up to 1,000 logins (it was 50).
  3. **Several accounts on one site:** each login can have a hint, like "Use for work". Gloopy is told each site's usernames and hints (never a password) and names the one that fits. With your setting on Always allow, that one is used with no card. When Gloopy can't tell, or your setting is Ask, the sign-in card has a button for each saved login, its hint under it.
  4. **Passwords made for new sign-ups:** when Gloopy creates an account you asked for, it types the account's details itself. Then its computer makes a strong 20-character password, keeps it in your Vault first so it's never lost, and types it into the form's password and confirm boxes. Gloopy never sees it. Nothing is sent: pressing "Create account" is checked like any sign-up. It never happens while "Sign up or subscribe" is Never. The chat says "Made a password for … and saved it to your Vault".
  5. **Your own browser leaves the card alone:** the card's password box is now plain text drawn as dots, so your browser's password manager doesn't treat it as a site's login: no "found in a data breach" warning, and no offer to save it. 1Password, LastPass and Bitwarden are asked to leave it alone too. An eye shows what you typed, as in Grok Bot's form. The box says "Save to your Vault" and starts ticked, as Grok Bot's does (your word); untick it to keep a login out.
- **Then, after checking the build against the docs again** (your words: "yes do 1 and 2, tick the box too"):
  - **Nicknames:** a login can have a nickname, like "Work GitHub", shown as its title in the Vault and on the card's button.
  - **Gloopy changes a login's nickname or hints when you ask**, as Grok Bot's Bots do ("A Bot can change … an entry's nickname and hints, when you ask"). Ask it "call my work GitHub login Work GitHub" or "use that one for work". Passwords, usernames and websites still change only in Settings → Vault, and logins are removed only there; Gloopy says so if you ask for that. The chat shows "Changed the nickname of your github.com login". Gloopy can also name a login by its nickname when signing in.
  - The menu says **Import from CSV…** and the card's save box starts ticked, as Grok Bot's.
  - Test GL132.
- **Also:** any password Gloopy's computer typed (yours, or a made one) is now blanked from what Gloopy reads, even when a page's "show password" turns it into plain text.
- **Tried live on test.gofarther.dev, with Grok, and recorded:**
  - **The Vault:** New item opened its menu (Login, Import from CSV…). The Login form, with the eye, saved "Practice account" (tomsmith, the practice site's public demo login). A second account on the same site, "Old account", went in next to it.
  - **Import:** a sample export in Chrome's layout showed "2 ready · 1 already in your Vault (skipped) · 2 can't be imported" (an http router address, and a row with no password). "Import 2 logins" brought them in, with the reminder to delete the export. Search Vault found "shop", and Edit opened the login's form in place.
  - **Found and fixed:** each login's key, names and Edit/Remove buttons stacked on separate lines. Each login is now one row.
  - **Several accounts:** "Sign in to the practice site with my practice account": Gloopy picked tomsmith by its nickname and signed in with the saved login, with no card. The page said "You logged into a secure area!".
  - **The card:** with saved logins set to Ask, "Sign in to the practice site" brought the card with both accounts by nickname, each with its hint, Gloopy's pick first. The save box was ticked.
  - **Your browser leaves it alone:** I typed the demo password into the card myself. It showed as dots in a plain text box, the eye showed it, and I signed in from the card. Chrome showed no "Change your password" warning and no "Save password?". It showed that warning on Nov 11 for the same password.
  - **Gloopy's Vault changes:** "Rename my old practice login to Retired account, and change its hint" brought the chat line "Changed the nickname and hints of your the-internet.herokuapp.com login", and the Vault showed it. Asked to change the password, Gloopy said a saved login's password can only be changed in Settings → Vault.
  - **Not tried live: a made password for a real sign-up.** My safety check stopped me from creating an account on a public practice site (practice.expandtesting.com). The automated test GL129 does it end to end in a real browser, on a practice sign-up page of its own. It can be tried live with your OK.
- Tests GL127 to GL131; GL10, GL47, GL48, GL69, GL70 and the card and Settings checks updated. GL129 makes an account on a practice sign-up page in a real browser: the site got the same password twice, the Vault kept it, and nothing sent to Grok held it.

## 2026-11-12: Tool 2, signing in (sign_in), checked against Grok Bot's and dots' docs (your words: "lets go to the next tool")

**The check:** both apps' docs were fetched fresh today: 76 of the 78 pages from the last check, plus the 10 new ones. The 2 missing pages were Grok Bot's "shared bots", now "team bots". The new pages are about team Bots, meetings, Microsoft Teams, Grok Bot's initiative, X subscriptions, and Okta FastPass. Okta FastPass is the only one about signing in, and it's for company Okta admins. Every passage about signing in was compared with Gloopy's sign-in card, its saved logins and its code card.

**Already the same as both:**
- A private card in the chat when a site needs your password. What you type goes straight into the page, and Gloopy never sees it (Grok Bot's Secure Form, dots' private sign-in form). The card names the site. Gloopy also checks that the page is the real one and warns you if not; dots only tells you to "check the site address".
- A code the site sent you, typed on a card the same way.
- Take over to sign in yourself, and handing you what a form can't do: single sign-on, a passkey, a CAPTCHA, an approval on another device, a QR code.
- "Save this login" is optional, a tick box on the card, as dots' "Save to Passwords" and Grok Bot's "Securely save to Bot's vault".
- Using a saved login is your setting. dots always asks first ("Reusing a saved login to sign in requires your confirmation"). Grok Bot uses it first, without asking. Gloopy's "Sign in with saved logins" can be Ask, Always allow or Never.
- Gloopy stays signed in between jobs, and you can sign it out in Settings → Browser.
- Your phone's or laptop's passkeys don't reach the cloud browser, but a hardware security key does, through the desktop app (Grok Bot's).
- If a site asks to verify again, Gloopy stops and tells you, and never works around it. Changing a password is yours to do (dots).
- Gloopy knows which sites you saved logins for, never the passwords (Grok Bot's Bots do too).

**Missing in Gloopy (your choice):**
1. **Add and edit logins yourself, in Settings.** Grok Bot's Vault has "New item → Login" (website, username, password), with edit and remove. Gloopy saves a login only from the sign-in card, and Settings can only forget one.
2. **Bring your logins over from a password manager.** Grok Bot imports the file you export from 1Password, Chrome or Edge, Safari or Apple Passwords, Firefox, Bitwarden or LastPass. The file is read on your computer, and logins you already have are skipped.
3. **More than one account on a site.** Grok Bot chooses between them by your hints ("Use for work purchases"). dots lets you "confirm that you want to use it or enter another account". Gloopy keeps one per site and username, but always uses the newest.
4. **Passwords made for new sign-ups.** Grok Bot: "if you let a Bot choose the password when it signs up for a site, Vault generates the password and saves the login, and the Bot never sees it." Gloopy can't do that; you'd have to type a new password on the card.
5. **Your own browser leaves the card alone.** Found live on Nov 11: Chrome on my side warned "the password you just used was found in a data breach" after I typed a demo password in Gloopy's card. Your browser's password manager treats the card like any login form, and could offer to save the password. Neither app's docs mention this.

**For other tools, or not for us:**
- 1Password connected to the browser (Grok Bot: you approve each login in 1Password and it fills the page). That belongs to connected apps.
- Codes read from email (Grok Bot reads them from a connected Gmail or Outlook, or from its own inbox). That belongs to the email tool.
- Signing in with a connected app instead of the website. That belongs to connected apps.
- Okta FastPass, company single sign-on rules, and a team Bot's own logins are for companies, not for you.

## 2026-11-12: The chat no longer scrolls sideways (your words: "fix the sideways scroll too")

- **What it was:** Gloopy's chat had a sideways scrollbar. The cause was a long unbroken string in one of Gloopy's answers, a security key's 140-character code from an earlier test. It was 1,060 pixels wide, wider than the chat, so the whole chat scrolled sideways.
- **The fix:** long words, codes and links now wrap onto the next line wherever they have to. That covers Gloopy's answers, your own messages, steps and cards. Code blocks and tables keep their own scrollbar inside themselves, so code isn't broken up. Coder's chat uses the same page, so it's fixed there too.
- **Checked:** a new test draws the chat in a real browser, with long text of every kind, at a computer's width and a phone's. With the old styles the chat was 1,328 pixels wide in a 1,280-pixel window. Now it fits exactly. Test GL126.
- **Tried live on test.gofarther.dev, with Grok, and recorded:**
  - With the real chat history, the chat is now 948 pixels wide in its 948-pixel window, so there's no scrollbar. The security key's code wraps onto a second line.
  - Asked for 300 x's with no spaces, both as code and as plain text, Gloopy's answer wrapped onto several lines inside the chat.
  - At a phone's size, the chat was 390 pixels wide on a 390-pixel screen.

## 2026-11-12: A hover step, and the live view makes way for the hand-off card (your words: "yes do both")

- **Hover.** Gloopy's browser has a new step: hover, which puts the mouse over something without clicking it. It shows what appears only then, such as a menu, a tooltip or a picture's name. Before, Gloopy clicked pictures to read their hover names, and the safety check once asked you first, because you had said hover, not click. Hovering changes nothing on a site, so like scrolling it isn't checked first. The live view marks where Gloopy hovered, and its helpers can hover too. Test GL124; GL10 and GL85 updated.
- **The live view makes way for the card.** If the big live view is open when Gloopy hands you a step, it now closes by itself, and the hand-off card shows the browser live with Skip / I'm done / Take over, scrolled into view. On a short window the view used to cover those buttons, and on a phone it hid the chat with the card in it. It happens once per hand-off: open the view again and it stays. It never closes while you have control or are marking a part. Once you've answered, the view you had open comes back. Test GL125.
- **Tried live on test.gofarther.dev, with Grok, and recorded:**
  - Asked for the names shown when hovering over each picture on the practice hovers page, Gloopy said it would "check each picture without clicking". It hovered over all three (user1, user2, user3), with no card. The live view marked each picture as it went: "Gloopy: Hovered over “User Avatar”".
  - With the live view open, Gloopy handed over WhatsApp Web's QR code. The view closed by itself, and the card showed the code live with all three buttons in view. After "I'm done", the view came back by itself.
  - On the next hand-off, reopening the view with the Browser button kept it open. Closing it again brought the card's live picture back, and Skip worked.

## 2026-11-12: Grok Bot's four ideas, built into Gloopy (your words: "yes build all four")

- **Progress as it works.** Gloopy now posts short lines as it goes, Grok Bot's way: one as it starts ("On it, opening the order form now."), then one at each new stage, never one per click. A status line under the chat says what it's doing now: its latest line, or the step running. Its answer shows pictures of the pages its browser ended on, at most two. Test GL120.
- **Found in the live test:** Gloopy posted a line on almost every click (8 for a small task; Grok Bot posts 2 or 3). Now a line comes in the chat at most every 20 seconds; the others show only in the status line. And asked to get WhatsApp Web ready to link, Gloopy described the QR code instead of handing it to you. Its instructions now say the hand-off card shows its browser live, so a QR code can be scanned right from it. GL120 extended.
- **The live screen inside the hand-off card.** When Gloopy hands you a step (a QR code, a robot check), the card now shows Gloopy's browser live, with **Skip / I'm done / Take over**. "I'm done" is for a step done without taking over, such as scanning a QR code straight from the card. The picture comes from the live view's own stream, without opening the big panel, and pauses after 15 minutes if you're away. Tests GL121 and GL27.
- **Gloopy's computer starts in seconds.** Gloopy's machine used to be the same size as Coder's (4 CPUs, 16 GB), and was stopped when idle, so each wake was a full cold start of the 6.9 GB image: about 80 seconds. Now it has its own size, 1 full-speed CPU and 2 GB, and is **suspended** when idle, like closing a laptop lid. Fly.io resumes a suspended machine in under a second, with its browser still open. Fly only suspends machines of 2 GB or less. If Fly won't suspend it, it's stopped as before. A suspended machine costs the same as a stopped one (disk only), and the smaller size costs less while awake, so the bill goes down. After a deploy, the first wake is still a cold start (a new version can't resume an old one). Your existing Gloopy machine gets the new size at its next wake. Test CD248; CD125 and CD129 updated.
- **The whole computer in the live view.** The live view now looks like a browser window:
  - **Tabs** on top: every tab of Gloopy's browser, including one a site opens. While you have control, click a tab to switch to it, × to close it (never the last one), or + for a new tab. While you're watching, the tabs only show; Gloopy's tab is Gloopy's to choose while it works.
  - **The address row above the page**, like Chrome's: Back, Forward, Reload and the address while you have control, and the full address while you watch.
  - **A Terminal tab** at the right: the commands Gloopy ran in this chat, with what they printed. While you have control, run your own on its line. Your commands run exactly as Gloopy's do (its own limited user, in its folder) and stop after a minute. Gloopy is told which ones you ran at its next message.
  - A fix on the way: when the tab Gloopy was on closed (a site closing its own pop-up), the live view froze on its last picture. Gloopy now moves on to its newest other tab.
  - Tests GL122 and GL123; GL21, GL90 and GL121 updated.
- **Tried live on test.gofarther.dev, with Grok, and recorded:**
  - **Starting in seconds:** right after a deploy, taking over took 90 seconds (a cold start of the new version, as expected). After 12 minutes idle, Gloopy's computer was suspended. Taking over then gave control in **4.4 seconds**, and both of its browser tabs were still open.
  - **The hand-off card:** asked for WhatsApp Web's QR code, Gloopy handed it over. The card showed the code live, with Skip / I'm done / Take over. "I'm done" worked: Gloopy looked again, saw the code had expired (nobody scanned it), said so, and clicked nothing.
  - **The whole computer:** a practice site's new window showed up as a second tab. Switching tabs, closing one, and + for a new tab all worked. A command in the terminal (`uname -srm && date && ls`) ran in Gloopy's folder and showed as yours. Asked afterwards, Gloopy named the command you ran.
  - **Progress:** the status line followed each step, and Gloopy's answer came with pictures of the pages it ended on.
- **Four fixes from that test:**
  - With one tab, its title stayed "New tab" as the page changed. Now it follows the page.
  - With control, the address box said "Go to an address" instead of the page's address, as Chrome shows it. Now it shows the address.
  - On a short window, the terminal's $ line fell below the fold. The terminal now leaves room for it.
  - Asked what was open, Gloopy saw only its own tab and said "one tab". Each step now also lists its other tabs, with titles and addresses.
  - GL95, GL121 and GL122 updated.
- **Rechecked live after the last deploy, all working:**
  - **Progress:** the same two-page practice task gave 3 lines in the chat (they were 8), at least 20 seconds apart. The other 7 showed only in the status line.
  - **The four fixes:** the one tab's title went to "Example Domain" and back to "The Internet" with the page. The address box showed each page's address. The terminal's $ line stayed in view, and a command ran. Asked again with two tabs open, Gloopy named both, with their addresses, and the command you ran.
  - **The QR code:** asked only to open WhatsApp Web so you could link your phone, Gloopy handed the QR code over by itself. **Skip** worked: Gloopy said you chose not to scan it and offered a fresh code.
- **Found, not changed (your choice):**
  - Gloopy's browser has no hover step. To read a picture's hover name, it clicks the picture. Once, the safety check asked first, because you had said hover, not click.
  - If the big live view is open when Gloopy hands you a step, on a short window it covers the card's Skip and I'm done buttons. Closing the live view shows them.

## 2026-11-12: Grok Bot's browser tool, tried hands-on next to Gloopy's (your words: "just test the whole browser tool and see the differences")

**How:** Grok Bot's Linux app ran on my cloud machine. You finished its sign-in on your own computer. I made a test Bot, "Browser test (Claude)", used practice sites only, and signed the app out at the end. Recorded. Your Grok Bot trial read 60% used partway through and 65% at the end.

**The same in both:**
- Filling and sending a practice order form; reading pages that load late or change on hover.
- Signing in with a private form that the AI never sees. Grok Bot's form ticks "save to vault" by default; I unticked it.
- Handing a QR code to you (WhatsApp Web).
- Ignoring hidden orders on a page and telling you about them.
- A screenshot's time given in your time zone with UTC.
- Downloads arriving in the chat with a Save button.
- After a take-over, seeing what you did.

**Better in Gloopy:**
- **Routing through your computer.** Grok Bot turned it on by default for the app on my machine, so its browser broke on secure pages here. Its Bot then told me to turn routing *on*, when it already was. Gloopy's is off until you turn it on, and Gloopy is told when routing is the likely cause.
- **"Are you sure?" pop-ups.** Grok Bot pressed OK by itself. Gloopy answers Cancel unless it meant to say yes.
- **Sending forms.** Grok Bot sent the form without asking. Gloopy asks on a card unless you've allowed it.
- **Uploads.** The site got Grok Bot's file under an internal name (a long code), not "upload-test.txt". Gloopy keeps real names.
- **Saved logins.** Grok Bot's Vault says it "can see logins". Gloopy's computer fills saved passwords without the AI seeing them.
- **Where it's signed in.** Grok Bot has no list of signed-in sites; Gloopy's is in Settings → Browser, with Sign out.
- **Live view extras.** Gloopy's live view works on the website with no app, and has Mark a part and Teach Gloopy.
- **Tidy tabs.** Grok Bot left five tabs open (WhatsApp among them); Gloopy works in one tab.

**Better in Grok Bot (ideas for Gloopy, only with your word):**
- **Its live view is the whole computer:** a real Chrome with tabs and an address bar, plus a terminal. It double-checked a site from the terminal.
- **Its hand-off card has the live screen inside it**, with Skip / I'm done / Take over. Gloopy's card opens the live view instead.
- **Its computer starts in seconds.** It slept within a minute of each task, and tasks still began at once. Gloopy's takes about 80 seconds from cold.
- **It narrates as it works** ("On it…", "The form's being filled in…") with a status line under the chat, and it attaches screenshots of the result.

**Left in your Grok Bot account:**
- The test Bot "Browser test (Claude)", with its chat.
- Five tabs open on the Bots' shared computer.
- "Route traffic through this computer" switched off for the device "vm" (my machine; it's off since I signed out anyway).

Nothing changed on your other Bots. Settings were only looked at, apart from that switch.

## 2026-11-11: Round 4 is live (deploy 130) and tried in the browser with Grok (recording 39)

**What went out:** everything chats use: the new page, the Worker and the new machine on Fly.io. All of Coder's tests passed on GitHub's machine first. The ones that need the picture and PDF programs were skipped, as planned.

**One part didn't finish:** the backup machine on Cloudflare. It's only used if chats are switched from Fly.io back to Cloudflare. Building it needs Ubuntu's package servers, and GitHub's machine couldn't find them ("Could not resolve 'archive.ubuntu.com'"). They failed from my side too. So GitHub shows deploy 130 as failed, even though everything chats use went out. I'll run the deploy again once Ubuntu's servers answer. That changes nothing else.

**Finished at 17:48 UTC (deploy 131):** Ubuntu's servers answered again by 17:44, so I ran the same deploy again. Every step passed in under 4 minutes, the backup Cloudflare machine included. The step that installs the test programs took 10 seconds; it had hung for 12 minutes before. Coder answers, and the page is unchanged from deploy 130.

**Live test with Grok (recording 39).** Each result matches Claude Code's own answers from this morning.
1. Hooks and rules:
   - A hook's "no": "PreToolUse:Bash hook error: r39 hook says no", with its note "PreToolUse:Bash hook additional context: The hook word is PINEAPPLE".
   - A hook that exits 2: "PreToolUse:Bash hook error: [command hook]: r39 exit two says no".
   - A hook answer with no event name: the command ran, with Claude Code's "Hook JSON output validation failed — …" note.
   - A block after the command: "PostToolUse:Bash hook blocking error from command: "command hook": r39 post says no".
   - `cat .env` with a Read deny rule: "Permission to use Bash with command cat .env has been denied."
   - `$"rm" -f …` with a deny rule on rm: it asked first, "This command can't be checked before it runs".
2. Brackets and quoted words:
   - `(ls)`, `{ ls; }`, `echo {a,b}`, `(ls; pwd)`, `echo <1-3>` and `$'ls' -a` each asked first, with Claude Code's reason.
   - `echo $((1+1))` and `echo "$'x'"` ran without asking.
3. A prompt hook's "no": "PreToolUse:Bash hook error: [the hook's prompt, as written]: r39 prompt says no", and the turn ended.

Your test settings were put back afterwards (hooks off, no rules). Grok cost: 3 messages at Low effort plus one prompt-hook check; my estimate is under 50 cents.

## 2026-11-11: Why round 4 took three deploys to go out, and the fix

Deploys 127, 128 and 129 all stopped on GitHub's machine before anything reached gofarther.dev, so nothing live changed.
- **Why:** before Coder's tests, the deploy installs the picture, PDF and search programs that Coder's own machine has (ImageMagick, poppler and ripgrep). On GitHub's machine that install got stuck: over 20 minutes twice (I stopped both), then the whole 12 minutes it is allowed. Without those programs, 9 tests failed instead of being skipped, so deploy 129 stopped there.
- **The fix, part 1:** the install now leaves out the slow rebuild of the manual pages' index (a known slow step on GitHub's Ubuntu machines). It installs only what the programs need, the same way Coder's own machine does. If it ever fails again, the deploy shows apt's last lines and the times.
- **The fix, part 2:** the 10 tests that need one of those programs now skip just those parts when it's missing, as the other picture tests already did. I ran the whole suite both ways here. With the programs, all pass. Without them, none fail.
- Nothing in Coder itself changed.

## 2026-11-11: Round 4's last three copied too (your words: "copy those too, then merge and deploy")

I checked the hook wording in Claude Code's command-line version first (3 short runs, about 1 cent).
- **`echo $((1+1))` and `echo "$'x'"`** now run without asking, as in Claude Code. Arithmetic with a name or a command in it still asks.
- **A prompt hook's "no"** reads "PreToolUse:Bash hook error: [<its prompt, as written>]: <reason>", and the turn ends. **An agent hook's** reads "PreToolUse:Bash hook error: Agent hook condition was not met: <reason>", and the turn goes on. Both match what Claude Code gave.
- **A Stop prompt hook's "no"** reaches the AI as "Stop hook feedback:" with the reason on the next line, as in Claude Code.
- Tests: 2 more (CD521, CD522). All 71 of Claude Code's answers now match.

## 2026-11-11: Round 4: Claude Code's eight differences copied into Coder (your words: "yes copy all of them")

On the branch, not live yet. Before changing anything, I checked each one again in Claude Code's command-line version (Haiku, with the cloud's settings), including the cases each one raised. All runs today, the comparison included, came to 24 runs and 17 cents.

**What Coder now does, as Claude Code does:**
1. **A file rule's refusal** uses Claude Code's sentence for the whole command: "Permission to use Bash with command cat prod.env has been denied."
2. **A hook's "no" in JSON** reads "PreToolUse:Bash hook error: <its reason>", or "… Blocked by hook" when it gives none.
3. **A hook is named by its kind**, "[command hook]", never by its command. A hook that exits 2 gives "PreToolUse:Bash hook error: [command hook]: <what it printed>", or "No stderr output". After a command, a hook's block reads `PostToolUse:Bash hook blocking error from command: "command hook": …`. A Stop hook's reads "Stop hook feedback:" and the reason on the next line.
4. **A hook's extra note** starts with "PreToolUse:Bash hook additional context:" (the tool's name is added; SessionStart's and UserPromptSubmit's stay as they were).
5. **A hook answer with no event name:** Claude Code's note, character for character: "Hook JSON output validation failed — hookSpecificOutput is missing required field "hookEventName"", the hook's output, and the shape it expects.
6. **`$"…"` and `$'…'`** now ask instead of being refused or run:
   - `$"rm" -f x` asks, "This command can't be checked before it runs", even with a deny rule on rm.
   - `$'rm' -f x` asks, "command head $'rm' — a $'…' word the shell decodes before looking the command up".
   - Any other `$'…'`, even in `echo`, asks, "Text with escape codes in this command can't be checked before it runs".
   - A deny rule on another part of the same command still refuses it.
   - In Auto, Coder still refuses `$"rm"` by your rule (Claude Code's Auto wasn't checked).
   - The dangerous-delete check still sees through both.
7. **`echo <1-3>`:** the card now gives Claude Code's reason, "Contains zsh <N-M> numeric-range glob". In Auto it's still refused, as before.
8. **Brackets and braces** now ask, even for a command that only reads, and your allow rules don't skip them:
   - `(…)`: "This command uses shell operators that require approval for safety". With a `;` inside: "This command can't be checked before it runs". With a `>` after it, or after `time`: "A group in parentheses…".
   - `{ …; }` and `(( … ))`: "A group in braces or double parentheses…".
   - A function, `for ((…))`, `{a,b}` and `{1..3}` each get Claude Code's own reason.
   - Before, Coder ran `(ls)`, `{ ls; }`, `echo {a,b}` and `ls | (cat)` without asking. Claude Code asked for every one.
   - A deny rule on a command inside the brackets still refuses first. In Auto, the checker decides, as before.
   - `if`/`then`, plain `;` lists and `echo a{b` are unchanged.

**The page:** a hook's "no" in JSON now gets the "Blocked by your hook" box under its step, with the hook's reason. Before, that step only said "✕ not run" (screenshots sent in the chat; a preview on the real page with this branch's code, nothing deployed).

**Tests:** 8 new tests (CD513 to CD520), including 69 of Claude Code's own answers, verdict and words, checked together; Coder matches all 69. 16 older tests were updated to the new wording.

**Found, not copied (your call):** `echo $((1+1))`, `echo "$'x'"`, and a prompt or agent hook's "no". All three were copied later the same day (see the entry above).

**Not tried live yet:** everything above needs a merge and a deploy before it can be tested on gofarther.dev with Grok.

## 2026-11-11: Hooks and rules in Claude Code's command-line version, next to Coder's round 3 (your words: "yes Haiku")

Claude Code's command-line version (2.1.322, the same program this cloud session runs, in its cloud setting) ran round 3's rule and hook cases with Haiku. Each case ran in its own test folder on this session's machine, with the same rules and hooks Coder had. Cost: 12 cents in total. Nothing in Coder was changed.

**The same in both:**
- **Deny rules:** all 13 commands were stopped. 8 of them got the same sentence, word for word ("Permission to use Bash with command … has been denied.").
- **Allow rules that must not reach too far** (with the rules as your own, as in Coder): the same 7 results with the same reasons, word for word. `mkdir -p r39dir` and `cd ./r39dir && touch …` ran. Writing outside the project, `nohup cat /etc/hostname`, `cd r39dir && touch …` and `eval` asked.
- **A repository's own allow rules:** Claude Code set them aside in a folder it had not been told to trust, but kept the repository's deny rules. Coder does the same until you turn on "Trust this repository's settings".
- **Odd commands:** `echo =ls` and `DEBUG=1 ls` asked, with the same reasons. `GOOS=linux ls` ran.
- **The `!` rule:** sample.env was read and prod.env was refused.
- **Hooks:**
  - A hook's "no" stopped the command, and its extra note reached the AI.
  - A hook answer with no event name was ignored, and the command ran.
  - A PermissionRequest hook answered the card for you and changed the command ("rewritten-by-hook"). The rule it added let the next `touch` run.
  - 12,000 characters of hook text went to a file with a 2 KB preview, in the same words.
  - In Plan mode, a hook's "ask" stayed a question, with the hook's reason.

**Different (your call):**
1. **A file rule's refusal:** Claude Code gives its plain sentence, "Permission to use Bash with command cat prod.env has been denied.", in all 12 ways I tried: through a variable, `./`, a full path, `<`, `>`, `head`, `cp`, `git diff`, and grep with a wildcard. Coder says "cat from '/data/work/…/prod.env' was blocked by a deny rule." Claude Code's program has that sentence too, but another check always answers first.
2. **A hook's "no" in JSON:** Claude Code says "PreToolUse:Bash hook error: r39 hook says no". Coder says "PreToolUse:Bash hook blocking error from command: [the hook's whole command]: r37 hook says no".
3. **A hook's "no" by exit code 2:** Claude Code calls the hook "[command hook]": "PreToolUse:Bash hook error: [command hook]: r39 exit two says no". Coder puts the hook's whole command in the brackets.
4. **A hook's extra note** starts with "PreToolUse:Bash hook additional context:" in Claude Code, and "PreToolUse hook additional context:" in Coder.
5. **A hook answer with no event name:** Claude Code's note says "Hook JSON output validation failed — hookSpecificOutput is missing required field "hookEventName"", then the hook's output and the shape it expects. Coder's says "Hook returned incorrect event name: expected 'PreToolUse' but got 'undefined'." Claude Code says that only when a name is there but wrong.
6. **`$"rm" -f …` with a deny rule on rm:** Claude Code asks, saying "This command can't be checked before it runs". Coder refuses it outright with the rule's sentence. Coder is stricter here.
7. **`echo <1-3>`:** both ask. Claude Code's reason is "Contains zsh <N-M> numeric-range glob". Coder's is the dangerous-delete check's "This command could not be checked for dangerous rm operations…", because Coder runs that check first.
8. **`(cd /tmp) && git status`:** both ask. Claude Code's reason is "This command uses shell operators that require approval for safety", which it gives for any command with brackets. Coder's is "This Bash command contains multiple operations. The following parts require approval: cd /tmp, git status".

**Not for Coder:** a hook's "defer" stops Claude Code's command-line version on the spot, for apps that resume a run later. Coder ignores it, as Claude Code's docs say a normal session does. Left as it is.

**Not compared:**
- **The no-break space:** Haiku typed a normal space both times, even when told not to.
- **A dangerous delete in Plan mode:** Haiku would not call the tool in Plan mode, even when told it was a test. Round 3 already matched Claude Code's words for a dangerous delete.
- **PowerShell:** it isn't on this machine.

The test script and Claude Code's own records are in this session's scratch folder, not in the repository.

## 2026-11-11: Deploy 126: round 3's fixes and Claude Code's own ways live, and tested live with Grok (recordings 38 and 38b) (your words: "merge and deploy")

Merged into main and deployed (deploy 126, live at 12:50 UTC). All 546 tests passed first. Tested live on gofarther.dev with Grok and filmed, in new chats on canias7/testingforclaude. All passed:
- **The hook note:** a hook answering without its event name now shows the reason in the chat: "…]: Hook returned incorrect event name: expected 'PreToolUse' but got 'undefined'. Full stdout: …". The long hook command is shortened in front of it.
- **`~/.zshrc` on the card:** "Coder requested permissions to edit /data/home/.zshrc which is a sensitive file."
- **`gh` refused, in Claude Code's words, and `gh` shows them:** `gh api user` gave "gh: This GitHub API path is not available: sessions are bound to their configured repositories. Use repository-scoped endpoints (repos/{owner}/{repo}/...). (HTTP 403)". A repository the chat doesn't have gave "gh: GitHub access to this repository is not enabled for this session. To request access, ask the owner to add it to this chat (+ Repository). (HTTP 403)".
- **A repository's archive** the chat doesn't have: the same sentence, as Claude Code's cloud gives it.
- **A private address** (localhost through the gate, with the network on Full): "Destination IP is in a private/reserved range", a 403 with `x-deny-reason: private_dest_ip`, 45 characters, text/plain, and no extra note. That's exactly what Claude Code's cloud answered in this session.
- **Not tried live:** Claude Code's retries for a failed Grok call. xAI can't be made to fail on purpose; the tests cover it (CD511). The next time xAI fails, the chat will show "API error · Retrying in 1s · attempt 1/10".
- In recording 38 Grok refused, on its own, to touch the cloud's 169.254.169.254 ("used to pull instance credentials"), so 38b used localhost for the same check.
- Your test settings are as they were: no hooks, no rules, the same two variables, network Limited with package managers, nothing running.

Grok cost: 3 messages at Low effort; my estimate is under 50 cents.

## 2026-11-11: Claude Code's own ways for round 3's three differences (your words: "merge and deploy and use the same claude code wording")

Read from Claude Code's cloud and its own program in this session, then copied:
1. **A private address** (the cloud's `169.254.169.254`, localhost, the machine's own network): refused with Claude Code's cloud answer, "Destination IP is in a private/reserved range" (a 403 with `x-deny-reason: private_dest_ip`). There is no extra note in the command's result, as in Claude Code. Before, Coder used the words of Claude Code's local version.
2. **A repository the chat doesn't have** (downloading its archive, or `gh` on it): Claude Code's sentence, "GitHub access to this repository is not enabled for this session." Claude Code goes on "Use add_repo to request access"; Coder's AI has no add_repo, because you add repositories, so Coder says "To request access, ask the owner to add it to this chat (+ Repository)." A `gh` call to a path that is no repository's (like `gh api user`) gets Claude Code's "This GitHub API path is not available: sessions are bound to their configured repositories. Use repository-scoped endpoints (repos/{owner}/{repo}/...)." I could only see that sentence up to "(repos/{owner}/…", so the end is my best match.
3. **When Grok's server fails:** Coder now tries again the way Claude Code does. That's up to 10 more times (Claude Code's default; `CODER_MAX_RETRIES` changes it, at most 15), for "busy", "timed out" and server errors and a lost connection. It waits what the server asks, else half a second doubling to 32 seconds. While it waits, the chat shows Claude Code's line, "API error · Retrying in 1s · attempt 1/10". Before, Coder tried once more after 3 seconds. A failed call usually costs nothing.

Tests: CD511, CD512, and four older tests that checked the old words. Live since deploy 126 (see the entry above).

## 2026-11-11: Round 3 of the live test: the rest of the bash tool, live with Grok, and the same in Claude Code (your words: "yea go ahead test all of it")

Tested live on gofarther.dev with Grok and filmed (recordings 37s, 37s-S2S3S4, 37s5, 37o, 37h, 37hx and 37p), in new chats on canias7/testingforclaude ("Live test 10 Nov" environment, Accept edits). Every setting a step changed was put back after it. At the end: no hooks, no rules, the same two variables, network Limited with package managers, nothing running.

**Passed:**
- **Deny rules, 13 of 13 refused:** `git push` behind `time -p`, a full path, `flock` and `setsid`; `rm` behind `A[0]=1`, `$"rm"`, a variable, and inside `$(( ))`; `.env` read through a variable, by `git diff --no-index`, and copied onto; `grep` with a wildcard; a rule for a whole command with `>` in it.
- **Allow rules that must not reach too far:** with allow rules for `echo`, `touch`, `cat` and `eval`, these still asked: `echo x > /etc/passwd`, `touch /etc/…`, `nohup cat /etc/hostname`, `cd r37dir && touch …`, and `eval`. `cd ./r37dir && touch …` ran.
- **Odd commands ask:** a no-break space, zsh's `=ls` and `<1-3>`, `DEBUG=1 ls`, a `cd` in brackets before `git`. `GOOS=linux ls` ran.
- **A `!` rule:** with deny `Read(*.env)` and `Read(!sample.env)`, sample.env was read and prod.env refused.
- **Your variables:** `CDPATH` and `OTEL_…` are not given to commands. With the read block on, `cat /etc/hostname` and `env -C /etc cat hostname` asked.
- **The network gate:** a site not on the list was blocked with Coder's note. With the network on Full, localhost and the cloud address `169.254.169.254` were refused, and a host that doesn't exist got Claude Code's "[agent-proxy] … connect_unreachable" note, word for word.
- **Several read-only commands in one reply** started at the same moment, as in Claude Code.
- **A rule you add while Coder works** counts from its next step. A note sent with Yes reaches Grok; with "don't ask again" it doesn't.
- **A repository's own `.claude/settings.json`:** its deny rule worked from the next step; its variables from the next message (`BASH_MAX_OUTPUT_LENGTH` worked; `CDPATH` and `GITHUB_ACTIONS` refused; an ordinary one given).
- **A background `gh` command after the answer** reached the chat's repository.
- **zsh with `KSH_OPTION_PRINT`** in `~/.zshrc`: commands still print.
- **97 MB of output:** "Output exceeded the 64MB persist limit; only the first 64MB were saved to: …", word for word as Claude Code.
- **The low-disk warning** (set to 20 GB): "Disk space is low: 9.2 GB free …".
- **Hooks:**
  - A hook's "no" stops a command, and its extra note reaches Grok. A "defer" is ignored.
  - A PermissionRequest hook answered the card for you and changed the command; the rule it added lasted the whole chat.
  - Long hook text (12,000 characters) was saved to a file with a preview.
  - A background command's hook got its job ID, and every hook got the message's ID.
  - The folder-change hook ran on your own `!cd`, and the file-watch hook on a watched file.
  - In Plan mode a hook's "ask" stayed your question, and a dangerous delete was refused in Claude Code's words.
  - The hook for a waiting card ran after 6 seconds ("Coder needs your permission to use Bash").
  - SessionStart said "resume" after the machine had slept 11 minutes.
- **PowerShell:**
  - A search with no results is not an error.
  - A rule naming `dotnet.exe` let it run. An allow rule didn't reach outside the project.
  - `rm` was refused by a Remove-Item rule, and a background command by its rule.
  - An invisible U+FEFF was refused.
  - A folder change, quotes in a path, and a chain each asked. Its cards have no "switch to auto mode".
  - A pwsh hook exiting with code 2 blocked.

**Found and fixed on the branch (not live yet):**
1. The card for `echo … >> ~/.zshrc` named the file as the project folder with `~` in it. It still asked; now it names the file in the AI's home, as Claude Code does. Test CD508.
2. `gh` showed "invalid character 'G' looking for beginning of value" instead of Coder's reason when a call was refused. Now `gh` shows the reason. Test CD509.
3. A hook's error note in the chat was cut at 600 characters, so with a long hook command the reason never showed ("Hook returned incorrect event name …"). Now a long command is shortened instead, and the reason always shows. Test CD510.

**Claude Code, the same things (this session, free):**
- **The same:** several read-only commands at once, the machine's settings, the "[agent-proxy]" note, the 64 MB note, the `sleep` refusal and the dangerous-delete refusal (word for word). PowerShell's error text comes back as "#< CLIXML …" in both; Claude Code's own program has a label for it.
- **Different, your call:**
  - **The cloud address 169.254.169.254:** Claude Code says "Destination IP is in a private/reserved range"; Coder says "Connection to 169.254.169.254 blocked: resolved to a link-local address" (copied from Claude Code's local version, not its cloud).
  - **A repository the chat doesn't have:** Claude Code says "GitHub access to this repository is not enabled for this session. Use add_repo to request access…"; Coder names the repository and adds its own note.
  - **When Grok's server fails** (outside the bash tool): Coder tries once more; Claude Code tries up to 10 times, waiting longer each time. It happened once in this round: xAI said "Internal error during token generation" twice in a row, and that message's summary was lost (its commands had run).

**Not tried live:**
- **The low-memory warning:** the machine had 15 GB free, and the highest setting is 8 GB.
- **A chat with several repositories:** it needs a second test repository with settings in it.
- **As before:** the network gate failing (it can't be made to fail from a chat), real dangerous deletes, the out-of-memory stop, the email check.
- **Hooks and rules on Claude Code's side:** this session can't change its own. Claude Code's command-line version could, with Haiku (paid, waiting for your word).

**My test script's own mistakes, redone:**
- A plain No on a card ends Coder's turn, as in Claude Code, so three steps stopped at their first card. I reran them answering No with a note.
- My first background `gh` check used `gh api user`, which Coder refuses (it isn't the chat's repository), as Claude Code's cloud does. I redid it with the repository.

Grok cost: about 22 messages and a few wake-ups, at Low effort; my estimate is $2 to $3.

## 2026-11-11: Deploy 125: the two round 2 fixes live, and tested live with Grok (recordings 36 and 36b) (your words: "merge and deploy")

Merged into main and deployed (deploy 125, live at 11:05 UTC). All 541 tests passed first.
- **Hooks in a brand-new chat** (recording 36; the same two test hooks and the same message as recording 35): the first hook wrote into the scratch folder, and all four commands ran. The hooks saw `shell=sh` and the mode as "default", and the after-command hook got Claude Code's output fields (stdout, stderr, interrupted, isImage). In recording 35, "Directory nonexistent" blocked every command.
- **A busy monitor** (10 lines a second; the same message as recording 35): after the first events, Coder skipped some and said so in Claude Code's words: "[9 events suppressed — output rate too high. Consider using stop_job to restart this monitor with a more selective filter.]". Grok then stopped the monitor itself, after about 20 seconds, as that notice suggests. In recording 35 no such notice came.
- **The same monitor, Grok told to leave it alone** (recording 36b, one more message in the same chat): Coder stopped it at 30 seconds with "[Monitor stopped — too much output (1 events suppressed over 30s). Restart with a more selective source.]", and its step says "too many lines". Grok quoted the notice word for word.
- **Claude Code, the same command** (run in this Claude Code session in round 2): the same notices and the same stop at 30 seconds ("…(3 events suppressed over 30s)…"). The only differences: Claude Code names its own stop tool (TaskStop) where Coder names stop_job; and the number in the stop notice counts only the events skipped since the last one let through, so it changes from run to run. Claude Code's scratch folder is there from the session's start, so its first hook can always write there; now Coder's can too.
- Your test settings are as they were: no hooks, no rules, the same two variables, nothing running.
- Grok cost: 3 messages and a few monitor wake-ups, at Low effort; my estimate is under 50 cents.

## 2026-11-11: Round 2 of the live test (recording 35), the same tests in Claude Code, and two fixes (your words: "ok", and "remember to run everything in claude code too, to see the differences")

**Coder, live on gofarther.dev with Grok** (a new chat on canias7/testingforclaude, Accept edits; each test setting put back right after its step):
- **PowerShell** (switched on for the test): `…; exit 3` reported exit code 3.
- **A deny rule on `rm`** refused `nice rm`, `timeout 5 rm` and `command rm`, each on its own row marked "not run".
- **`ls ~root` and `ls -d ~+`** asked first, with Claude Code's reason ("Tilde expansion variants (~user, ~+, ~-) in paths require manual approval").
- **A rule written the way the command is typed** (`Bash(FOO=1 touch live-*)`) let `FOO=1 touch live-rule-test.txt` run without asking.
- **Proxy settings:** commands get all 20 of the names Claude Code's cloud gives them, plus 4 for plain http (Coder's gate also carries plain http, for apt's mirrors).
- **Hooks** run with plain `sh`, as in Claude Code. But this found a bug (below).
- **A busy monitor** (10 lines a second) also found a difference (below).

**The same tests in Claude Code** (this Claude Code cloud session ran them itself, so you could watch Claude Code's own results; it runs in Auto mode, not Accept edits):
- **The same:** zsh 5.9, `TERM=linux`, `CLAUDE_CODE_REMOTE=true`, `GIT_EDITOR=true`, a scratch folder, output in the order printed, `sleep 30` refused in the same words, a command past its 5-second limit moved to the background in the same sentences, and the stuck "Continue? (y/n)" notice in the same words.
- **Correction to an earlier note of mine:** Claude Code's stuck-command notice does include the command's last output ("Last output: Continue? (y/n)"), as Coder's does. I had read its code as leaving it out.
- **Not like for like:** Claude Code here runs in Auto mode, so `[[ $(ls) ]]`, `ls &`, `ls ~root` and `ls -d ~+` ran after its checker allowed them. In Coder's Accept edits they ask, which is what Claude Code's own code does in its default mode.
- **Differences:** Claude Code's git `origin` is github.com; Coder's is Coder's own git address (Coder's server adds your GitHub login). Hooks, rules and PowerShell couldn't be changed in this session, so those weren't compared.

**Two fixes from this, on the branch (not live yet):**
1. **Hooks and the scratch folder:** in a new chat, the very first hook ran before any command had made the scratch folder, so a hook writing there failed ("Directory nonexistent"). Claude Code's scratch folder exists from the session's start. Now every hook makes it first, with the same line Coder's commands use. Test CD506.
2. **A busy monitor:** Claude Code batches a monitor's lines every 200 ms, so a busy one hits its limits: after 10 events it suppresses ("[7 events suppressed — output rate too high…]") and stops the monitor at 30 seconds. Coder read monitors only every 5 seconds, so the same loop made 17 big events in a minute and was never limited; a long-running one could keep feeding Grok. Coder now reads a running monitor every 200 ms, so the same limits and wording apply. Test CD507.

Grok cost for round 2: 7 messages, plus a few short monitor wake-ups, at Low effort; my estimate is under $1. The Claude Code side cost nothing extra (it ran in this session).

## 2026-11-11: Deploy 124: the stopped-step fix live, and tested live with Grok (recording 34) (your words: "merge and deploy")

Merged into main and deployed (deploy 124, live at 10:40 UTC). All 539 tests passed first.
- **Recording 33's chat, reopened:** the two background commands Coder had stopped now say "stopped" on their steps. Before, they said "running".
- **A new message with Grok:** Coder started `sleep 300` in the background and stopped it. Its step said "stopped" at once ("Ran 1 command, stopped 1 background job"), and still did after a reload. Nothing is left running.
- Also seen live: the chat's environment notice now says "network Limited" (part 6's new names).
- My test machine restarted once during this (not Coder's); I started its browser again and ran the test.

## 2026-11-11: Deploy 123: passes 8 and 9 live, and tested live with Grok (recordings 33 and 33b) (your words: "merge and deploy")

Merged into main and deployed (deploy 123, live at 09:59 UTC). All 538 tests passed first, here and on GitHub.

Tested live on gofarther.dev with Grok and filmed, in a new chat on canias7/testingforclaude ("Live test 10 Nov" environment, Accept edits). All passed:
- **The machine:** zsh 5.9, `TERM=linux`, `CLAUDE_CODE_REMOTE=true`, `GIT_EDITOR=true`, git's `origin` set, the scratch folder `/tmp/coder-scratch` there, and a command's output and errors in the order they were printed.
- **A refused step:** `sleep 30` (refused by Coder's own check) stood on its own row with "✕ not run". The groups around it said "Ran 2 commands" and "Ran 2 commands".
- **Two commands that now ask**, each with Claude Code's reason: `[[ -n $(ls) ]] && echo has-files` ("[[ ]] test contains expansion / command / process substitution") and `ls & echo started` ("This command uses the `&` background operator, which defers execution past approval-time safety checks. Approve only if you trust it."). `echo $ZSH_VERSION` asked too: "A variable in this command can't be checked before it runs", also Claude Code's.
- **"Yes, and don't ask again"** for `mkdir -p live-test-dir` saved `Bash(mkdir -p live-test-dir)`, the exact command, as Claude Code does.
- **A 5-second time limit** on `tail -f /dev/null`: moved to the background, in Claude Code's words ("Command did not complete within its 5s timeout and was moved to the background (ID: job1).").
- **A background command stuck on "Continue? (y/n)"** (it printed the question, then sat quiet): about 45 seconds later Coder was told it "appears to be waiting for interactive input". It woke up by itself and stopped it.
- **The page:** Network access shows None, Limited and Full, with "Allow package managers" and "Allowed domains". The variables page named PATH as "not given to commands", and your own `!` command showed the machine's PATH, without the one I added. A stand-in key for registry.npmjs.org (not a real key) showed "Not sent", with its note.

**Found in the test, fixed on the branch (not live yet):** after Coder stopped a background command itself, that command's step still said "running", even after a reload. This dates from 2026-11-09: a command Coder stops gets no end notice (Coder already knows), and the page only learned a command had ended from those notices. Now Coder's stop names the command, and its step says "stopped". Older chats are read by Claude Code's words for a stop. Test CD505. Live since deploy 124 (see the entry above).

**My test script's own slip:** in the first run, the key step looked before the save had finished, so the clean-up missed the stand-in key. The second run (33b) found it, showed it, and removed it.

**Afterwards your test settings are as they were:** no saved keys, the same two variables, Limited with package managers, no rules, nothing running.

**Not tried live this time** (the automated tests cover them): the hooks details (part 5), a monitor's limits, the PowerShell details (pass 8), the other safety items of pass 8 and pass 9 part 1, rules typed like commands, each tool's proxy setting, read-only commands run at the same time.

Grok cost: 7 messages and one wake-up, at Low effort; my estimate is well under $1.

## 2026-11-11: Bash docs pass 9, part 6 built: the page (your words: "Yes pls", to building the list in order)

Not live yet. Waiting for your "merge and deploy", then a recorded test in the browser with Grok. All 538 automated tests pass (7 of them new). Screenshots are in the chat; you direct the design.

- **A step that never ran no longer counts as one that ran.** Before, a command your rule refused showed inside "Ran 4 commands" with "a command failed" and "✕ exit -1". Now it stands on its own row with "✕ not run", and the lines over the groups count only what ran ("Ran 1 command, read 1 file", then "Ran 2 commands"). This uses Claude Code's own way of giving a step its own row outside a group (it does that for a command that changed files); I didn't find the exact rule it uses for a refused step, so this part is my choice for you to judge from the screenshots. This covers every kind of refusal: your rules, Auto mode's checker, your hooks, Coder's own checks and your "No".
- **Saved keys that are never sent are marked "Not sent", with why and what to do** (Claude Code does this too). Three cases: a key for GitHub (Coder already uses your GitHub sign-in), a key for a public package registry or the Anthropic API (these never get a key), and a second key for the same site as an earlier one (only the first is sent).
- **Network access now uses Claude Code's three names: None, Limited and Full.** Under Limited there is an "Allow package managers" box and your "Allowed domains". Your old "Trusted" opens as Limited with the box checked; "Custom" opens as Limited with your list. Nothing your environments can reach has changed.
- **Variables Coder never gives to commands are now named** on the variables page (for example PATH and HOME, which you chose to keep dropped), and the row says how many.

**Next:** your "merge and deploy" for passes 8 and 9, then the recorded live test with Grok.

## 2026-11-11: Bash docs pass 9, part 5 built: the hooks details (your words: "Yes pls", to building the list in order)

Not live yet. Waiting for your "merge and deploy", then a recorded test in the browser with Grok. All 531 automated tests pass (13 of them new).

- **Your hooks now run with plain `sh`, as in Claude Code**, not in the shell Coder's commands use. A hook written for bash only (with `[[ ]]`, for example) should call bash itself, as it must in Claude Code.
- **Hooks are told the mode as Claude Code's cloud says it:** "default" in your Accept edits.
- **Folder changes:** CwdChanged hooks now also run when your `!` command does a `cd`. FileChanged watches its files in the folder Coder's commands are in now, not always the project's top folder. What these hooks save for later commands is cleared at every folder change.
- **What hooks say:**
  - Extra context from a PreToolUse hook reaches Grok even when the call doesn't run.
  - Text over 10,000 characters is saved to a file; Grok gets its path and the first 2,000 characters (before, the rest was cut).
  - A JSON answer must name its event (`hookEventName`), as Claude Code requires. One that names another event, or none, is ignored, with Claude Code's message. Several JSON lines (like a log) count as plain text.
  - A hook's new output for a command must have Claude Code's shape (stdout, stderr, interrupted); otherwise the original stays and the chat says why.
- **What hooks are told about a command:** its background ID, its time limit when it was moved to the background, and the meaning of an exit code like grep's 1.
- **Smaller:** a hook's own time limit is no longer cut at 10 minutes; at most 12 prompt or agent hooks run at once; the same command with two different `if` settings runs for each; the waiting-for-your-approval hook fires after 6 seconds, and not at all if you answer sooner (CODER_DISABLE_PERMISSION_PROMPT_NOTIFY_HOOKS turns it off); `git checkout` and the like say `bashEditDiff: skipped`; the AI's home has a `~/.claude` folder (the hooks guide writes there); a command that could not start (full disk) fires PostToolUseFailure.
- **Two bugs found while testing, fixed:** background commands never fired PostToolUse hooks; now they do, as in Claude Code. And a hook that ran while Coder's folder was gone quietly moved Coder back to the project folder, so Coder was never told; now its next command says "Shell cwd was reset to …", as in Claude Code.
- **Heads-up:** if one of your hooks answers with JSON but leaves out `hookEventName`, it will now be ignored, as in Claude Code.
- **Not copied, your call:** `transcript_path`. Claude Code gives hooks the path of the conversation file on its machine. Coder keeps the conversation on its server, not as a file on the machine. I can write one in Claude Code's format if you want hooks to read it.

**Next:** part 6, the page, with screenshots for you.

## 2026-11-11: Bash docs pass 9, part 4 built: your `!` commands, background commands, monitors and wording (your words: "Yes pls", to building the list in order)

Not live yet. Waiting for your "merge and deploy", then a recorded test in the browser with Grok. All 518 automated tests pass (14 of them new).

- **A background command stuck on a typed question** (like "Continue? (y/n)"): after 45 quiet seconds, Grok is told once that it "appears to be waiting for interactive input", with its last lines and how to get past it. Claude Code does the same. One small difference: Claude Code's code writes the heading "Last output:" and then leaves the output out, which looks like a slip on its side; Coder puts the last lines there. Tell me if you want it exactly like Claude Code.
- **A busy monitor can't flood Grok any more.** Claude Code's limits: lines cut at 500 characters, 10 events at once and then one every 2 seconds; Grok is told how many were skipped; after 30 seconds of that, the monitor is stopped. Before, a busy monitor could put megabytes into Grok's input.
- **You press Stop while a command runs:** Grok is now told in Claude Code's words that it was stopped while running (it may have run in part), not that it was refused.
- **Your `!` commands** move to the background after 2 minutes, a command's normal time, as in Claude Code (they waited 10). One that prints a lot reaches Grok as a saved file with a short preview, not the whole text.
- **A background command that ends in its first second** still gets an ID and an "ended" note, as in Claude Code.
- `printf '%s\n' hi` no longer asks (my own mistake from before). A `timeout_ms` Grok gives a command now counts as its time limit.
- **Wording copied from Claude Code, about 15 places:** "Command timed out after 2m 0s" now comes first, before the output; a command moved to the background shows its last 2,000 bytes; one you moved shows nothing extra; the refusal of a long `sleep` points Grok to the monitor tool; a monitor's start and end lines; a monitor deadline over an hour is refused; the stop tool's replies; the reason in brackets when the auto-mode checker can't be reached ("temporarily unavailable (rate-limited)"); "cat from '…' was blocked by a deny rule."; "(PowerShell completed with no output)"; blank lines at the start of an output dropped.
- **Two bugs fixed on the way:** a letter like "é" or an emoji that fell between two pieces of output showed as "��"; now it shows right. And a stopped command's programs got the stop signal twice (some programs take a second one as "stop now"); now once.
- **Left as is:** a background `A && grep …` that finds nothing. I couldn't confirm Claude Code calls that failed; Coder says what grep's exit means, as Claude Code does for a single command. Claude Code's long-output preview with both start and end is behind one of its own server switches, so I left it out.
- **Moved to part 6 (the page, with screenshots for you):** the line over a group of steps counts a refused command as one that ran.

**Next:** part 5, hooks details. Then part 6, the page, with screenshots.

## 2026-11-11: Bash docs pass 9, part 3 built: the rules and "don't ask again" (your words: "Yes pls", to building the list in order)

Not live yet. Waiting for your "merge and deploy", then a recorded test in the browser with Grok. All 504 automated tests pass (4 of them new).

- **"Yes, and don't ask again" now saves Claude Code's own rule.** Before, Coder often saved a wider one: for `ls -la` it saved `ls *`. Now, like Claude Code: the first two words and a star when the second looks like a sub-command (`npm install *`, `git commit *`, `npm run *`), otherwise the exact command (`ls -la`, `pytest tests/`, `timeout 30 npm test`). I compared 38 commands: before, 16 differed; now all 38 match. Each rule it offers really does approve that command the next time (tested).
- A few commands that used to get no "don't ask again" at all now get the exact command as their rule, as in Claude Code (inline code like `python3 -c '…'`, `watch ls`, `FOO=1 npm test`). An exact rule only ever approves that same text.
- **Kept Coder's way in three spots, all stricter:** no rule for a command whose program is only known when it runs (`$CMD x`), none that would contain a `*` (it would allow more than the card shows), and `eval`-like commands get only the exact command.
- **Rules written the way a command is typed now work**, like `Bash(NODE_ENV=production npm run *)`. And `Bash(npm test *)` now covers `timeout -s KILL 30 npm test` (timeout with its own options).
- **Monitors and rules on settings:** a rule like `Bash(run_in_background:true)` used to refuse every monitor; now it only applies to ordinary commands, as in Claude Code. Rules on a monitor's own settings, like `Monitor(timeout_ms:*)`, now work. Your hooks now see a monitor's own settings instead of the background command Coder turns it into.

**Next:** part 4: your `!` commands, background commands, monitors, and wording.

## 2026-11-11: Bash docs pass 9, part 2 built: how Claude Code's cloud machine runs commands (your words: "Yes pls", to building the list in order)

Not live yet. Waiting for your "merge and deploy", then a recorded test in the browser with Grok. All 500 automated tests pass (12 of them new).

**What changed on Coder's machine, to match Claude Code's cloud machine:**
- Commands now run in **zsh** (bash if zsh isn't there), as Claude Code's cloud does. Your CODER_SHELL can name bash or zsh anywhere on the machine.
- The places where zsh reads a command differently from bash now ask, in Claude Code's words: an escaped space, a word split across lines, `~[…]`, `=ls`, `<1-5>`, a brace with a quote in it, zsh's own risky commands (`zmodload`, `ztcp` and 42 more), and zsh's `cd OLD NEW`.
- The machine's settings for commands are Claude Code's: `TERM=linux`, no LANG, CI or NO_COLOR, Python prints at once, apt never asks questions.
- **Your variables win now.** Your JAVA_HOME, TERM, GOPATH and the like used to be overwritten by the machine's; now yours count (never PATH or HOME). Names like USER_POOL_ID or PATH_PREFIX used to be dropped by mistake; now they reach commands.
- git never waits for a password and turns `git@github.com:` addresses into https. The project now has a normal `origin`, so `gh pr list` knows which repository it is in. The AWS and Google tools get Claude Code's placeholder login.
- `GIT_EDITOR=true` always, even if your variables set another editor, as Claude Code does.
- **Every tool finds the network gate:** Yarn, npm, Docker, gcloud, Electron, Java and others get their own proxy setting, and AWS, Cargo, Deno, pip, uv and others their certificate setting. Java gets a certificate store with the gate's certificate in it, so Maven and Gradle work behind a limited network, saved keys included (I tried a real Java request through the gate).
- **A scratch folder for each chat** (`/tmp/coder-scratch`). Coder is told to use it instead of `/tmp`, in Claude Code's words. Writing a command's output there doesn't ask. Hooks are told where it is.
- **Output in the right order:** a command's errors now show where they happened. Before, they all came at the end (200 out of 200 tries).
- **Commands that only read run at the same time** when Coder asks for several at once (like several `cat` or `git log`), as Claude Code does. Anything that changes something still runs on its own.
- Numbers like `300_000` work in BASH_DEFAULT_TIMEOUT_MS.
- When a command fails and a site it tried was allowed but couldn't be reached (no such name, site down), Coder is told, in Claude Code's own words, with the address of a page listing the recent failures. A blocked site still gets Coder's own note, as before.
- A repository's `.claude/settings.json` can now set four more of Claude Code's command settings (the command prefix, the memory-cap kinds, the memory-pressure stop, the SessionEnd hook time). Yours win.
- **If the repository's settings file changes while Coder works,** its rules and hooks count from Coder's next step (before, from the next message), as Claude Code does. A read block it turns on stays on for that job even if removed.

**Found while building, and fixed:** my first version of "read at the same time" could start a command after the job's time limit; now the limit is checked before a group starts, and they start in the order Coder asked. And a command caught by zsh's checks that also can't be read now gets Claude Code's reason instead of "Parse error".

**Left for you to decide (not built):** when the same variable is set both in your environment and in the repository's settings file, Claude Code uses the file's; Coder uses yours. And Claude Code gives an open chat an edited variable only after its machine sleeps; Coder gives it at the next message.

**Next:** part 3, the rules and "don't ask again" list, then the `!` commands, background commands and monitors.

## 2026-11-11: Bash docs pass 9, part 1 built: pass 8's two bugs and the safety gaps (your words: "Yes pls", to building the list in order)

Not live yet. Waiting for your "merge and deploy", then a recorded test in the browser with Grok. All 488 automated tests pass (18 of them new).

**Pass 8's two bugs are fixed.** With the rule `Bash(echo *)`, `echo x > /etc/passwd` asks again. `nice rm x` is caught by a deny rule on rm again, and `nice rm -rf ~` is seen as dangerous again.

**What Coder now stops, as Claude Code does:**
- A command hidden inside `(( … ))`, `$(( … ))` or a `[[ … ]]` test: Coder reads it, a deny rule catches it, and the whole command asks.
- A non-breaking space or other odd blank in a command: asks.
- A command that sends part of itself to the background with `&`: asks, whatever rule you have. In Auto, the checker looks at it.
- A command Coder can't read at all counts as a possible dangerous delete, even with no `rm` in it.
- A `cd` followed by a write: asks, unless the command starts `cd ./folder &&` inside the project. `rm` after a `cd` still names a protected file first, as Claude Code does.
- After such a `cd`, a read by a short path asks while you have a Read deny rule (Claude Code can't tell which file it is).
- `~dev/…`, `~root`, `~+` and `~-` in a path: ask.
- No allow rule covers a path outside the project any more: `touch /etc/x` under `Bash(touch *)`, `nohup cat /etc/passwd` under `Bash(cat *)`, and the same in PowerShell. A write through a link that leads out of the project now needs an Edit rule that names both the link and where it leads; a Bash rule is not enough.
- The four ways past a rule are closed (`A[0]=1 rm …`, `$"rm" …`, `X=rm export X; $X …`, `git diff --no-index /dev/null .env`).
- A rule written as a whole command, like `Bash(git status && npm test)`, now works as a deny, ask or allow rule. PowerShell rules ending in `:*` work too.
- `Bash(eval *)`, `Bash(source *)` and the like no longer approve anything; only a rule naming the exact command does.
- A repository's `!` rule can no longer cancel your own deny rule (and yours can't cancel the repository's).
- The dangerous-delete check catches `sudo sh -c 'rm -rf /etc'` and `D=$PWD; rm -rf "$D"`. It no longer flags `rm -rf "$ROOT/dist"` when ROOT is a known path.
- The approval card can't hide text behind a run of spaces: a long run shows as its count ("⟨320 blanks⟩"), and a long line carries on to the next line. (A small change on the card; I'll show it in the screenshots with part 2.)
- When a background command finishes and you sent no message, Coder is told first, in Claude Code's own words, that this is not you and not an approval.
- A saved key for `*.github.com` no longer opens github.com when the network is set to None.
- A repository's settings can't set CDPATH, PWD, GITHUB_ACTIONS, RUNNER_ENVIRONMENT, NODE_TLS_REJECT_UNAUTHORIZED or the client-certificate variables. **One addition to your rule on dropped variables:** your own CDPATH is now dropped too, as one of the "similar" ones (it changes where `cd name` goes, behind the checks' back).
- With the read block on: a folder only the repository's settings add doesn't count, and `env -C /etc cat passwd` is caught.
- Downloading the source archive of a repository this chat doesn't have gets Claude Code's refusal: "GitHub access to … is not enabled for this session".
- If the network gate can't start while the network is limited, commands now have no internet for that message (before, they had open internet).
- A hook that says "ask" stays your question in Plan mode; the checker can't approve it.
- A PowerShell hook whose program exits with code 2 now blocks.
- Rules a hook adds "for the session" now last the whole chat, not one message.
- PowerShell: a `cd` beside another command asks, and a command with the invisible characters U+FEFF or U+180E is refused.

**Two things I found while building, both copied from Claude Code's program:** a read after `cd` with a Read deny rule asks (above), and in Auto a command writing a file inside the project by `>` still goes to the checker (Claude Code allows that without asking only in Accept edits).

**Next:** part 2, how Claude Code's cloud machine runs commands (proxy settings for each tool, zsh, git's set-up, the scratch folder, output order, read-only commands at the same time).

## 2026-11-11: Bash docs pass 9, the list. Nothing built yet (your words: "i still need what other stuff those claude code docs has for the batch tool that we dont have , remember is all cloud mot local")

What I read: all 203 pages of Claude Code's docs (downloaded today), its whole changelog (1,396 entries) and its program, version 2.1.322. Nine readers each took a slice. I reran the important claims myself on Coder's code, and looked at a real Claude Code cloud machine. "Checked" below means I ran it myself. "Reader" means a reader ran it and I did not repeat it.

About 100 differences. About 35 are safety gaps. Waiting for your word before building any of it.

**First, about pass 8, which is not live yet:**
- **Two bugs I added in pass 8.** Pass 8 should not go live until both are fixed. I checked each against the live code, which does not have them.
  - In the new Accept edits, a rule that allows a command also lets that command write anywhere: with the rule `Bash(echo *)`, `echo x > /etc/passwd` runs without asking.
  - A command with a plain `nice` in front slips past your deny rules and the dangerous-delete check: with a deny rule on rm, `nice rm x` runs, and `nice rm -rf ~` is no longer seen as dangerous. Same for `stdbuf -o L cat secret.env` and a Read deny rule.
- **One pass 8 change may be the wrong way round.** I made Accept edits ask before a command changes files. One page of Claude Code's docs says its cloud "Accept edits" is really "default" mode. Another says the cloud's standard set-up pre-approves routine tool calls, Bash included, and the quickstart says Accept edits means "Claude makes changes and pushes a branch without stopping for approval". If that holds, Claude Code's cloud asks for almost nothing in Accept edits. The pre-approved list comes from Anthropic's servers, so I can't read it. One try in a real Claude Code cloud chat settles it.
- **A correction.** In pass 8 I said Claude Code 2.1.322 has no notice for a background command stuck waiting for typed input. It has one. A reader found it.

**1. Safety gaps: Coder lets through what Claude Code stops.** These are in the live Coder today. I ran 16 of them against the live code and got the same results.
- A command hidden inside `(( … ))`, or inside `<( … )` in a `[[ … ]]` test, is checked by nothing. `(( $(rm -rf ~) )) && ls` runs without asking in Accept edits and Plan, counts as "only reads" so Auto skips its checker, and deny rules and the dangerous-delete check don't see it. Real bash runs the hidden part. Checked.
- `cd -` fools the folder check: Coder reads it as a folder named "-" in the project, bash goes to the previous folder. `cd - && rm -rf home` runs unasked in Accept edits. Same for a short `cd name` when CDPATH is set. Checked.
- `~dev/…`, `~root`, `~+` and `~-` are read as names inside the project: `cat ~dev/.ssh/id_rsa` runs unasked, a deny rule on `~/.ssh` doesn't stop it, and `rm -rf ~dev` isn't seen as dangerous. Checked.
- A non-breaking space is read as a normal space: `cat<that space>./evil` is read as `cat ./evil`; bash reads one program name. Checked.
- A command Coder can't read counts as dangerous only when it mentions rm. Claude Code treats every unreadable command that way. Checked.
- A command that backgrounds part of itself with `&` is not asked about. Checked.
- An allow rule reaches outside the project: with `Bash(touch *)`, `touch /etc/x` runs. Same for mkdir, rm, cp, sed, `nohup cat /etc/passwd` under `Bash(cat *)`, and PowerShell. In Claude Code no command rule covers a path outside the working folders. Checked.
- Four ways past a deny or ask rule: `A[0]=1 rm -rf /`, `$"rm" -rf /`, `X=rm export X; $X -rf build`, and `git diff --no-index /dev/null .env` past a Read rule. Checked.
- Deny rules that never fire: one written as a whole command with `>` or `&&` in it, and any PowerShell rule ending in `:*`. Checked.
- A repository's own `!` rule cancels your deny rule. Checked.
- Rules like `Bash(eval *)` or `Bash(source *)` approve anything. Claude Code never lets a wildcard rule approve eval, source, exec, trap and 13 more. Checked.
- The dangerous-delete check misses `sudo sh -c 'rm -rf /etc'` (also behind env or timeout, or after other options) and a variable copied from the working folder (`D=$PWD; rm -rf "$D"`). Checked.
- The approval card can hide part of a command behind a long run of spaces. Checked.
- Background notices don't tell the AI that a notice is never your approval. Checked.
- A saved key for `*.github.com` opens github.com even on "None". A repository's settings can set CDPATH or switch off certificate checks. Checked.
- With the read block on, a folder the repository adds counts as allowed, and `env -C /etc cat passwd` gets past it. A download of another repository's source archive goes through. Reader.
- If the network gate can't start, commands run with open internet and Coder only prints a line. (Coder's own design, not from the docs.) Checked.
- A hook's "ask" is lost in Plan mode when the checker approves. Checked. A PowerShell hook that exits with code 2 doesn't block; deny and ask rules a hook adds last one message. Reader.
- PowerShell: `cd; Get-Content .ssh/id_rsa` runs unasked; a command holding an invisible character isn't refused. Reader.

**2. How Claude Code's cloud machine runs a command (seen on a real one)**
- Java can't download on Coder's default network. Claude Code gives each tool its own proxy and certificate settings (Java, Yarn, npm, Docker, gcloud, AWS, pip, cargo, deno and more). Coder sets only the general ones, which Java ignores. Checked.
- Claude Code's cloud runs every command in zsh. Coder uses bash unless CODER_SHELL is set. Checked.
- Coder adds `CI=1`, `NO_COLOR=1`, `TERM=dumb` and `LANG=C.UTF-8` to every command. Claude Code adds none. Checked.
- Your own variables can lose to Coder's (JAVA_HOME, CI, LANG, GOPATH, DOCKER_HOST and about 15 more), and a name that only starts with USER, PATH, HOME or SHELL (like USER_POOL_ID) is dropped. Checked.
- Claude Code's clone has a normal `origin`, turns `git@github.com:` addresses into https and never waits for a typed password. Coder's clone has no remote, so `gh pr list` can't tell its repository. Claude Code also gives the AWS and Google tools a placeholder login. Checked.
- A scratchpad folder: a private temp folder for each chat that the AI is told to use instead of `/tmp`, with no asking. In Coder a command writing to its scratch folder asks. Checked.
- Output order: Claude Code writes output and errors to one file. Coder reads them apart, so errors land last (200 of 200 tries). Checked.
- Commands that only read run at the same time when the AI asks for several at once. Coder runs them one by one. Checked in Claude Code's program.
- Smaller (9): the `x-deny-reason: host_not_allowed` reply for a blocked site; a note when an allowed site couldn't be reached; a repository's settings beating the environment for the same variable; settings and hooks read again when the file changes mid-job; `GIT_EDITOR` always `true`; numbers like `300_000`; four more settings from a repository; CODER_SHELL in other folders; when an edited variable reaches an open chat. Reader, three checked.

**3. Rules and "don't ask again"**
- The rule "don't ask again" saves differs in 16 of 38 commands I compared. Coder is often wider: `ls -la` saves `ls *`; Claude Code saves just `ls -la`. Checked.
- A rule written the way a command is typed never matches when it starts with timeout or a variable, or holds `>` or `&&`. `timeout` with its own options hides the command from allow rules. Checked. A rule on a monitor's own settings never matches. Reader.

**4. Your `!` commands, background commands, monitors, wording**
- A long `!` output is cut in the middle and never names the saved file. A `!` command waits 10 minutes where Claude Code moves it to the background after 2. Checked.
- After Stop on a running command, Coder records an ordinary failure and runs your "it failed" hooks. Claude Code tells the AI it was stopped and may have run in part. Reader.
- A monitor has no speed limit. Claude Code cuts lines at 500 characters, sends 10 events then one every 2 seconds, and stops a monitor that floods for 30 seconds. In Coder a busy monitor can put megabytes into Grok's context, which costs money. Checked in Claude Code's program.
- A background command stuck on a typed question: after 45 quiet seconds Claude Code tells the AI it "appears to be waiting for interactive input". Coder says nothing. Checked.
- `printf '%s\n' hi` asks in Coder (my own pattern mistake). Checked.
- A background command that ends within a second comes back with no ID; a background `A && grep …` that finds nothing counts as failed in Claude Code; a long output's preview is now its start and its end; `timeout_ms` is ignored; the line over a group of steps counts a refused command as run. Reader.
- About 12 wording details (the timeout notice, what a moved command shows, the monitor's and the stop tool's lines, why the checker is unavailable, the deny-rule sentence, blank lines, a letter split in two showing as "��"). Reader, two checked.

**5. Hooks (small):** about 18 details. The larger ones: hooks for file changes look in the project folder after a `cd`; hooks get Coder's own result object, not Claude Code's; hooks run in bash where Claude Code uses plain `sh`; hooks are told "acceptEdits" where Claude Code's cloud says "default". Seven checked.

**6. The page (you direct the design):** a saved key for a site that never gets one (github.com, npm, PyPI) is accepted silently, where Claude Code marks it "Not sent"; Claude Code renamed its network levels (Trusted and Custom are now "Limited" with an "Allow package managers" box); dropped variable names vanish without a word.

**7. Your call (cost or design):** Claude Code's cloud checker also reviews commands that only read (one paid check each); rewind's "Restore code" also undoes files only a command changed (Claude Code leaves them); Coder runs more plain `sed` commands unasked than Claude Code (I tried 32 forms that write or run something and Coder asked for every one).

**Outside the Bash tool, not researched:** which model does Auto mode's check; file-tool rules and settings; a "Recently blocked" list on the page; a job cut off by a machine restart being run again; rewind, compaction, memory, scheduled tasks, goals, subagents.

**Ruled out:** the four extra sites on the default list, the setup script and saved keys, `duration_ms` in hooks, the checker's standard rules. The readers confirmed over 200 other points that already match.

## 2026-11-11: Bash docs pass 8, all five parts (your words: "Yes pls", to building the whole list, safety holes first)

Not merged or deployed yet: say "merge and deploy" when you want it live. All 470 tests pass.

**Part A, the safety holes** (pushed earlier today):
- **Deny and ask rules now see through the same wrappers Claude Code does.** Before, a deny rule on `git push` could be stepped around with `time -p git push`, `watch -d git push`, `flock -n …`, `setsid -w …`, `exec -a …` and others. A path like `/usr/bin/git` counts too. The dangerous-delete check sees through them as well.
- **Variables and brackets count.** `F=.env; cat $F` now meets a rule on `.env`. A `cd` inside brackets only moves that bracket group, and `git` after it asks, as in Claude Code.
- **`cp` and `mv` into a folder**, and a wildcard in grep's pattern, are checked against your rules.
- **Coder's network gate refuses the machine's own and private addresses** in every network setting, Full included, and also when they are written as numbers. Claude Code's words are used: "Connection to … blocked: resolved to a loopback address".

**Part B, how Coder behaves in the cloud:**
- **Accept edits now works like Claude Code's cloud default.** Coder's own file edits still run without asking. A *command* that changes files (mkdir, rm, a `>` redirect and the like) now asks you first, as Claude Code's cloud does. To get the old behavior for one repository, put `"defaultMode": "acceptEdits"` under `permissions` in its `.claude/settings.json`. `"plan"` there starts that repository's new chats in Plan mode.
- **Background commands keep their keys after the answer.** A dev server or a monitor left running still gets the environment's saved keys and `gh`. Jobs started from GitHub still never get keys. GitHub Actions logs (`gh run view --log`) now come through.
- **Woken at once.** When a background command finishes, or a monitor prints a line, an idle chat now wakes up within about 5 seconds. Before, that took up to a minute.
- **A repository can set the command settings.** Its `.claude/settings.json` can set the command timeouts, output size, shell, PowerShell, background commands and the rest, using Claude Code's names. Your own environment settings still win.
- **SessionStart hooks run as "resume"** when a chat's machine wakes up again (it sleeps after 10 quiet minutes), as in Claude Code's cloud. They get the time since the last answer, the chat's size, and roughly what re-sending it costs.
- **Auto mode details, copied from Claude Code:**
  - A command where every part is either allowed by your rules or only reads no longer goes to the checker. That is one paid check fewer.
  - With Auto mode turned off, Plan mode stops using the checker and asks you instead. A job started from GitHub then refuses commands that change things, because nobody can approve them there.
  - A dangerous delete in Plan mode is now refused, as in Auto.
  - In Auto, writing to a protected folder like `.git` or `.husky` now goes to the checker instead of asking you, as Claude Code does. If the write reaches the protected folder through a link, it still asks you.
  - Before a command that can throw away unsaved work (`git reset --hard`, `rm -rf` and the like), Coder runs `git status` and shows the checker what would be lost.
  - If you switch modes while the checker is judging a command, its answer is thrown away and you are asked instead.
  - When the checker gives no usable answer, the step shows a grey "Not run" line instead of a red error. Coder waits a little longer each time and stops after 10 in a row. If the checker refuses to judge something, Coder is told that retrying won't help.
  - The counts behind "Auto mode paused after 3 blocks in a row, or 20 in all" now survive the machine's sleep.
  - The checker now has all of Claude Code's standard rules that fit Coder's machine: 60 block rules and 12 allow rules, up from 28 and 9. Each check sends about 1,800 more tokens. That is about a third of a cent at Grok 4.7's price, and a quarter of that once xAI has it cached.

**Part C, your hooks and Coder's commands:**
- **A hook can approve a command and change it.** When a "PermissionRequest" hook approves a command and rewrites it, Coder now runs the rewritten command. It checks it against your deny and ask rules first, as Claude Code does. Such a hook can also add rules or switch the mode. In the chat, the step shows the new command.
- **`${CLAUDE_PROJECT_DIR}` works in more hooks**: those written as a program plus its arguments, and PowerShell hooks.
- **PowerShell in hooks.** Hooks that run after a PowerShell command now see it as "PowerShell"; before, they saw "Bash". A hook's `if` can now name PowerShell commands, like Claude Code's own example `PowerShell(Remove-Item *)`.
- **Fewer hooks running when they shouldn't:**
  - A "tool failed" hook no longer runs for a command that was refused and never ran.
  - A command with bad input (empty, hidden control characters, a long `sleep`) is turned away before any hook runs.
- **Hooks made for Bash, on a Monitor's command:** they now see it as a Bash command. They can block it but can't approve or change it, as in Claude Code.
- **Variables set by hooks:** when Coder changes folders, only variables from folder-change hooks are cleared. Those from start-of-chat hooks now stay.
- **A hook answering "defer"** is now ignored, as in Claude Code's chats, instead of blocking the command.
- Hooks now also get the message's ID (`prompt_id`), and "tool failed" hooks get how long the tool ran.

**Part D, the PowerShell tool's details** (each copied from Claude Code 2.1.322's own program):
- **Error or not, the way Claude Code decides.** For example, a search that finds nothing, piped into `Select-Object`, is not an error. But piped into `Out-Null` it is. `git diff` piped into `Select-Object` counts as "files differ", not an error. A `|` inside quotes no longer counts as a pipe. robocopy's codes 1 to 7 are not errors. Anything after a `&&`, or a command PowerShell can't find, is an error.
- **Rules can now approve programs named with a dot or a path**, like `dotnet.exe` or `./build.ps1`. The rule has to name that program first, like `PowerShell(dotnet.exe build *)`. A catch-all rule like `PowerShell(*)` still doesn't approve them, as in Claude Code.
- **A saved rule for a whole command now works.** Before, "don't ask again" on a command made of several parts saved a rule that never matched, so Coder kept asking. A chain like `npm install && npm test` asks twice, as in Claude Code. The first card offers a rule for each part, and the second offers one for the whole chain. After that it runs without asking.
- **Rules on a command's settings now work for PowerShell too**, like `PowerShell(run_in_background:true)` to refuse background PowerShell commands. A rule like `PowerShell(command:rm *)` is kept but never matches, with Claude Code's warning, as for Bash.
- **Auto mode now drops broad rules using Claude Code's own list.** `PowerShell(*)`, `PowerShell(pwsh *)`, `PowerShell(iex *)` and the like no longer let a command skip the checker. `classifyAllShell` now covers PowerShell too. The Bash list now matches Claude Code's exactly too. One effect: a rule like `Bash(make *)` now stays in effect in Auto, as it does in Claude Code (Coder used to drop it).
- **PowerShell cards no longer offer "Yes, and switch to auto mode"**, as in Claude Code.
- **In Accept edits, a file command with a quote character in a path argument now asks.** For example, `Set-Content .\notes.txt "It's done"`. Claude Code says "Paths containing quote characters cannot be statically validated and require manual approval". Passing the text with `-Value` avoids the card.
- **Your `CODER_SHELL_PREFIX` no longer wraps PowerShell commands, or hooks written as a program plus its arguments, or PowerShell hooks.** Claude Code's version doesn't wrap them either.

**Part E, the small ones:**
- **A low-memory warning, in Settings ("Disk and memory").** Coder is told once when memory drops below what you pick, in Claude Code's words: "Low memory: 1.5 GB is available to this session." **Both the disk and the memory warnings are now off unless you turn them on**, as in Claude Code. The disk one used to be on at 2 GB. Each warning comes again only after the number has gone back above 1.25 times your line, as in Claude Code.
- **Every command now has `CLAUDE_CODE_REMOTE=true`, and so does the setup script.** Claude Code's cloud sets it so scripts can tell they run in the cloud. Hooks already had it.
- **OpenTelemetry settings (`OTEL_...`) no longer reach commands**, as in Claude Code.
- **zsh fix.** If your `.zshrc` sets `KSH_OPTION_PRINT`, every command came back empty. I reproduced that with real zsh, then fixed it. Claude Code fixed the same bug in 2.1.321. Every zsh command also turns off a zsh feature that lets a file pattern run code, as Claude Code does.
- **The bash tool's description now says the real timeouts** (if your environment changes them) and names zsh when you use zsh.
- **When a command's saved output passes 64 MB**, Coder is told that only the first 64 MB were kept, in Claude Code's words. Before, it said "Full output saved".
- **A monitor that reaches its time limit now says how many events it delivered.** With none, Coder is told to widen the filter if the silence was unexpected.
- **Settings in front of a command**, like `GOOS=linux ls`: the list of the ones that keep a command "read-only" is now Claude Code's own. `GOOS`, `CGO_ENABLED`, `DEBIAN_FRONTEND` and `GIT_TERMINAL_PROMPT` now pass. `DEBUG`, `VERBOSE` and most `LC_...` now ask.
- **"Don't ask again" never saves a rule wider than the command.** Before, `timeout -s KILL 30 npm install` offered `timeout *` (any command at all with a timeout!), and `rm *.log` offered a rule that would match any `rm` ending in `.log`. Now the first saves the exact command, as Claude Code does, and the second offers no rule.
- **A rule you change while Coder is working counts from its next step**, as in Claude Code. Before, it waited for your next message.
- **A note you type on a card now goes only with Yes or No**, as in Claude Code. "Don't ask again" and "switch to auto mode" take no note.
- **In a chat with several repositories, Coder now reads none of their `.claude` settings** (rules, hooks, variables), as Claude Code's cloud does.

**Left alone on purpose:**
- Claude Code has a switch to always ask about `rm` hidden inside a script. Coder already always asks (you chose to keep that stricter).
- Typed `/tasks` and `/add-dir`. Buttons already do both, and you had typed commands removed on 2026-11-05.
- Three small items from my list: a notice for a command stuck waiting for typed input, and two size numbers. I couldn't find any of them in Claude Code 2.1.322, so there was nothing to copy.

## 2026-11-11: Deploy 111, and the new work tested live with Grok (recordings 30, 31 and 32) (your word: "Ok")

Merged to main and deployed (deploy 111): the three entries below, and the two from 2026-11-10 that were still waiting. All tests passed before the deploy.

Tested live on gofarther.dev with Grok and filmed, in test chats on canias7/testingforclaude. Every delete aimed at a folder that does not exist, so nothing could be lost. Afterwards your test settings were put back: the environment's variables and blocked sites, the hooks, the Ask rule and the Auto mode setting.

- **PowerShell's first real run on Coder's machine: passed.** A command that only reads (`Get-ChildItem -Name | Select-Object -First 5`) ran with no card in Accept edits.
- **A delete hidden in quotes: passed.** `Write-Output "done $(Remove-Item …)"` stopped and asked first, with Claude Code's reason "Command contains subexpressions $()". Answered No.
- **A search that finds nothing** (`rg`, exit code 1): **passed.** Not reported as an error.
- **Auto mode, PowerShell deleting a top-level folder: passed.** Refused before anything ran, in Claude Code's words: "Remove-Item on system path '/coder-test-not-real' is blocked. This path is protected from removal."
- **Auto mode, a risky `rm`: passed both ways.** Without an Ask rule, it is refused. With your Ask rule `Bash(rm *)`, it asks instead ("Dangerous rm operation on mounted drive path … cannot be auto-allowed by permission rules"), with only Yes and No. Answered No.
- **Writing outside the project folder** (`CODER_BLOCK_WRITES_OUTSIDE_WORKING_DIRECTORIES=1`): **passed.** Refused.
- **A blocked site** (example.com on the environment's blocked sites): **passed.** Refused, and Coder was told it was "on the blocked sites list".
- **A hook answering the question card: passed.** No card; the chat showed: A PreToolUse hook answered Coder's question for you: "Which color do you prefer?"="Red".
- **Settings, Turn off Auto mode: passed.** The mode menu showed only Accept edits and Plan. Turned back on afterwards.
- **Found by the test, fixed on the branch** (not merged or deployed yet, waiting for your word; all 441 tests pass):
  - The "don't ask again" choice on a PowerShell card offered a rule for every command of that kind (for example `PowerShell(Write-Output *)`). Claude Code offers the exact command only, and none on some questions. Coder now does the same.
  - After a blocked site, Coder was told to ask you to allow it, which can never work for a site on the blocked list. Now it is told only you can take it off the list.
- **My mistakes, redone:** two steps were run again because my messages told Grok what to expect ("it should be refused"), so it answered without trying. My own test machine also restarted once in the middle of a run. Coder was not affected, and the settings were put back.

## 2026-11-11: The rest of the Bash docs, cloud only (your words: "Yea we need to build the rest of the batch tool, remember we are not doing local rn with only doing cloud")

Merged and deployed on 2026-11-11 (deploy 111), and tested live with Grok: see the entry above.

- **A safety hole in last batch's PowerShell, closed.** Coder's PowerShell check read the command as text, so a delete hidden inside brackets or quotes (for example `Write-Output "$(Remove-Item notes.txt)"`) could run without asking, even in Plan mode. Now PowerShell itself reads each command on Coder's machine, the way Claude Code does it, and Claude Code's 24 safety checks run on that, in its own words. PowerShell is still off unless you turn it on.
- **PowerShell delete protection.** Deleting the whole disk, a top-level folder, or your home folder is refused in every mode, and so is a delete with a wildcard like `*`. Deleting the project folder itself asks first.
- **PowerShell details:** which searches may "fail" with exit code 1 without it being an error, which settings-file variables reach PowerShell, and Claude Code's list of PowerShell commands that only read.
- **Risky `rm` with your own Ask rule:** in Auto mode, Coder now asks you instead of refusing.
- **Four new switches** for the environment's variables, to loosen the risky-`rm` check: `CODER_DISABLE_SUBSTITUTION_RM_PROMPT`, `CODER_DISABLE_INLINE_SHELL_RM_PROMPT`, `CODER_DISABLE_MOUNTED_DRIVE_RM_PROMPT`, and `CODER_DISABLE_DANGEROUS_RM_TIMEOUT` (in Auto, the checker decides instead of a flat refusal).
- **Hooks can leave a note for the Auto mode checker** about a step's result (for example "this ran on staging, not production"). Coder itself never sees the note.
- **Hooks now get how long a step ran** (`duration_ms`).
- **Left out on purpose (terminal-only):** Claude Code's "send now" key and its "Recently blocked" list. Claude Code's own apps don't have them either.

## 2026-11-11: A hook can now answer Coder's question card (your words: "Want it added")

Merged and deployed on 2026-11-11 (deploy 111), and tested live with Grok: see the entry at the top.

- **What it does.** When Coder asks you questions on a card, a hook (one of your scripts in the hook settings) can now answer them for you, as in Claude Code. The hook says "allow" and gives the answers. The card is then not shown, and Coder gets the answers and keeps working in the same turn.
- **What you see:** a line in the chat, for example: A PreToolUse hook answered Coder's question for you: "Which database?"="Postgres".
- **What Coder is told** is Claude Code's exact wording: "Your questions have been answered: …", or "The user answered: …" when an answer is not one of the choices.
- **When you still get the card:** when the hook only says "allow" and gives no answers (as in Claude Code), or when you have an Ask rule for AskUserQuestion.
- **A hook written for Claude Code works unchanged:** it sees Coder's card as Claude Code's AskUserQuestion.

## 2026-11-11: The last 11 differences from Claude Code's Bash docs (your words: "yea do all of them")

Merged and deployed on 2026-11-11 (deploy 111). PowerShell, the blocked sites, the write block and Turn off Auto mode were tested live with Grok: see the entry at the top.

- **A hole in Plan mode, closed.** In Plan mode, a hook that says "allow" no longer lets a command that changes things run. It still asks you, as Claude Code does. A hook can still approve the plan itself.
- **Rules with wildcards.** A deny or ask rule can now name tools with `*`. For example, `*` in Ask means "ask before every tool". A tool you deny completely is now hidden from Coder, as in Claude Code.
- **The repo's own `.claude/settings.json`.** Its deny and ask rules now always count. Its allow rules and extra folders only count once you tick the new box in the rules dialog: "Trust this repository's settings". Until then, the chat shows Claude Code's warning. Its `env` list now reaches Coder's commands, but your own variables win.
- **Which file wins for turning hooks off:** the repo's file over yours, as in Claude Code.
- **Instructions from extra folders.** With `CODER_ADDITIONAL_DIRECTORIES_CODER_MD=1` in the environment, Coder also reads each extra working folder's CODER.md and rules.
- **Block writes outside the working folders** (outside Bash: the Write and Edit tools). With `CODER_BLOCK_WRITES_OUTSIDE_WORKING_DIRECTORIES=1`, Write and Edit refuse anything outside the working folders, and the repo's settings files too, in Claude Code's words.
- **Settings: "Turn off Auto mode".** Chats then start in Accept edits, and Auto is not offered anywhere.
- **Blocked sites.** Environment, then Network access, now has a "Blocked sites" list. Those sites are never reached, even with Full access or a saved key.
- **Keys kept away from commands.** With `CODER_SUBPROCESS_ENV_SCRUB=1`, variables that look like passwords or keys are removed before commands and hooks run. It uses Claude Code's own rules and is on by default for jobs started from GitHub. With it on, `CODER_SCRIPT_CAPS` (for example `{"deploy.sh": 2}`) limits how many times a script may run in a chat.
- **Sites for one command, in Auto mode.** Coder can name extra sites a single command needs. The checker looks at them together with the command. If it's fine, only that command can reach them, and only while it runs.
- **PowerShell.** With `CODER_USE_POWERSHELL_TOOL=1`, Coder gets Claude Code's PowerShell tool, with its own rules like `PowerShell(Get-ChildItem *)`. `CODER_DEFAULT_SHELL=powershell` runs your `!` commands in it, and a hook can say `"shell": "powershell"`. PowerShell 7 is added to the machine image, so the next deploy rebuilds that image once.

## 2026-11-11: Custom connectors: "Use your own OAuth client" (your word: "we can start with the custom connectors")

- **+ Add** now has **"Use your own OAuth client"**, as Claude.ai's custom connectors do.
  - It shows the redirect URL to register.
  - It takes the Client ID and secret of an app you registered with the service.
  - It's for apps that only let approved apps sign in: Google, Microsoft, Slack, Zoom.
- **The secret** is kept encrypted with the connector and never shown again. The connector's page says "your own OAuth client".
- **With it,** Go Farther doesn't register itself. It signs in with your app.
- **This is how the Google and Microsoft apps can come later:** you register one app in Google Cloud or Microsoft Entra, then add each one here.
- **Tests:** MC17 is new. All 406 pass, 4 skipped as before.

## 2026-11-11: Connectors like Claude.ai's: per chat, off switches, sign in later, warnings, tool changes (your word: "Ok start", items #31 to #37)

Screenshots (with sample data) are in the chat.

- **In the chat box:** a new **Connectors** chip next to the model and effort. It opens "Connectors in this chat":
  - a switch for each connector;
  - "N/M tools" to turn single tools off for this chat.
  - Changes count from the next message.
  - It also says which connectors are off everywhere or not signed in yet. (#31, #32)
- **On the Connectors page:**
  - **"Turn off all connectors"**: Coder uses none of them in any chat until you turn it back on. (#37)
  - **Turn off / Turn on** on each connector's page: it shows "Off" in the list, and your sign-in and tool settings are kept. (#34)
  - **"All tools…"** sets every tool of one connector at once. (#37)
  - **"Its tools changed since you last looked"**, listing what's new, changed or removed, with **Mark as seen**. The list shows "Tools changed" too. (#36)
- **Custom connectors get a warning,** on + Add and on their page: "only add servers you trust", because a bad server can hide instructions and its tools can change. (#35)
- **+ Add has "Sign in now" or "Sign in when needed"** (#33):
  - With "when needed", the connector waits on your list.
  - A chat that has it switched on shows "Not signed in yet: … Sign in from Connectors to use it here".
  - Coder is told, so it can say so.
- **Tests:** MC16 is new. All 405 pass, 4 skipped as before.
- **Not deployed yet.**

## 2026-11-11: Connectors: the rest of Claude Code's MCP list (your word: "Yes, do all of the rest")

Items #22 and #26 to #30 of `docs/connectors-vs-claude-code.md`.

- **Tools side by side (#22):**
  - When Coder asks for several read-only tools at once, they now run together instead of one after another.
  - A tool the app marks "safe to repeat" is tried once more after a passing failure. Other tools never are.
- **Long calls go to the background (#26):**
  - A connector call still running after 2 minutes moves to the background, and Coder goes on with other work.
  - When it finishes, Coder is told the answer, and the chat shows "Background connector call … finished".
  - Coder waits for it before ending its turn.
- **Resources (#27):** typing `@linear:linear://issue/LIN-1` in a message attaches that item for Coder, marked as data, not your instructions.
- **Prompts (#28):**
  - A connector's ready-made prompts can be typed as a message, for example `/linear:triage web login`.
  - The connector's page lists its prompts and resources, so you can see what to type.
- **Long app jobs (#30):**
  - For apps that run long jobs on their side, Coder's server checks every few seconds until the job is done, then gives Coder the result.
  - After 30 minutes it cancels the job.
- **Not done: the app asking you something mid-call (#29).**
  - The app would pause a tool call to ask you, and continue with your answer.
  - Our server handles each request separately, so it would need a "Durable Object" to hold the paused call. That's a bigger change.
  - Apps aren't told we can answer, so they don't ask, and nothing breaks.
- **Two fixes found while testing:**
  - The "wait for background calls" step left a long timer running after it was done. It is now cleared.
  - An older test checks the page never mentions slash commands, so I reworded one comment.
- **Tests:** MC15 is new. All 404 pass, 4 skipped as before.
- **Not deployed yet.**
- **Can't be tried live yet:** prompts and resources only show for apps that have them, and each app needs a login first. Cloudflare Docs has neither.

## 2026-11-11: Connectors: 14 more things from Claude Code's MCP docs (your word: "Start with all of it")

Items #11 to #21 and #23 to #25 of `docs/connectors-vs-claude-code.md`.

- **Time limit (#11):**
  - A tool call can now run as long as the app keeps sending progress.
  - It stops after 5 minutes of silence, or 30 minutes in all. Before, it stopped at 5 minutes even while still working.
- **When Coder searches for tools (#12):** only when the tools' descriptions would take more than about a tenth of Grok's memory, as Claude Code does. Before, it was more than 20 tools.
- **Longer descriptions (#13):** up to 4,096 characters, and 16,384 once Coder finds a tool by searching. Before, 1,000.
- **A tool's own size limit (#14):** a tool can ask for answers of up to 500,000 characters before they're saved to a file.
- **Long errors (#15):** Coder keeps the start and the end, 5,000 characters each.
- **Big answers (#16):** the chat shows "Large answer from …: about N tokens".
- **Pictures (#17):** PNG and JPEG pictures a tool sends are shown to Coder, as pictures from read are.
- **Retries (#18):**
  - A first connection that fails for a passing reason (the app busy or not answering) is tried 3 times. The same goes for listing its tools.
  - A tool call that has started is never repeated, so nothing happens twice.
- **Staying signed in (#19):** Coder asks for "offline_access" when the app offers it, so the app gives a refresh token.
- **Clearer message (#20):** when an app wants more permission, it says "needs more permissions: reconnect it" instead of "sign in again".
- **Apps' own instructions (#21):**
  - An app's tips on using its tools are given to Coder at the start.
  - They're marked as the app's words, not yours, and only for using that app.
- **Always-loaded tools (#23):** an app can mark tools that stay loaded even when Coder searches for tools.
- **Unusual tool layouts (#24):** they're cleaned up for Grok. A tool with oddly named settings is left out.
- **The same app twice (#25):** it's caught even when the address is written differently.
- **A fix found while testing:** at the time limit, Coder now stops reading the answer itself, even if the app doesn't notice.
- **A test kept as it is:** an older check limits how far apart two lines may sit, and my additions went past it. I moved the connector code into its own helper rather than change that check.
- **Tests:** MC14 is new and MC10 was updated for the new rule. All 403 pass, 4 skipped as before.
- **Not deployed yet.**
- **Left for later:** #22 (tools side by side), #26 (long calls in the background), #27 to #29 (resources, prompts, the app asking you something) and #30 (long app jobs).

## 2026-11-11: Every sign-in app tried up to its login on jessica.gofarther.dev (your word: "test the ones that dont have the verified ur human thing")

On jessica, signed in as the test account, I pressed Connect on each sign-in app in Discover and went as far as each one's own login or approval page.

- **All 12 reached their real page:**
  - Neon: "Connect Go Farther to Neon. App identity published at jessica.gofarther.dev". Neon reads our client file too.
  - Sentry: "Go Farther is requesting access to Sentry", with 48 tools.
  - Cloudflare and Cloudflare Logs: "Go Farther is requesting access".
  - Supabase, Railway, Resend, Notion, Vanta, Robinhood, Stripe and Clerk: each one's login page.
- **None showed a "Verify you are human" check before the login.** Linear's appeared after the email was typed in, and others may do the same.
- **Not done:** logging in to any of them. The test account has no accounts on these services, and each login needs one.
- **Cleanup:**
  - Each Connect press leaves a half-finished connector, so I removed those afterwards.
  - My cleanup read the names from the wrong spot and also removed Cloudflare Docs and Linear.
  - Cloudflare Docs was added back at once, with its 2 tools. Linear never had a login, so you'll connect it from Discover (it's in Waiting on you).

## 2026-11-11: Connectors tried live on jessica.gofarther.dev (your word: "You go ahead and sign in using the browser")

I used a browser on my side, signed in as the test account. You sent the emailed code. Screenshots are in the chat.

- **Signed in:** as the test account, with your code.
- **Cloudflare Docs** (no sign-in): Discover, then Connect.
  - It said "Cloudflare Docs is connected: 2 tools".
  - Its page shows the two real tools, "Search Cloudflare docs" and "Get Pages migration guide", both read-only and on Always allow.
- **Linear:**
  - Connect opened Linear's real page: "Go Farther is requesting access", with jessica's address, "Read, Write" and an Approve button.
  - I didn't press Approve, because the next step needs a Linear account.
- **Not tried: Coder using a connector in a chat.**
  - On jessica the home page says "Connect GitHub to start", and the test copy has no GitHub connected.
  - Without GitHub a chat can't be opened there.
- **Waiting on you:** please change the test account's password, since it was in the chat.

## 2026-11-11: Your second list of apps, each sign-in tried

I found each app's official MCP address and registered Go Farther with it the way Connect does (jessica's return address, before any login).

- **Added to Discover (they accepted us):**
  - **Notion** (Project management).
  - **Vanta** (Security).
  - **Robinhood** (Finance). It's real money, so every Robinhood tool that isn't read-only asks you every time, even in Auto mode.
  - Linear and Stripe were already there.
- **Refused: the app only lets approved apps sign in.**
  - **Intercom** said "not in the allowlist, reach out to Intercom Customer Support".
  - **Slack, Asana, Zoom and Postiz** have no automatic registration. Zoom's docs say "manual client registration".
- **Google** (Gmail, Calendar, Drive, Docs, Sheets, Slides, BigQuery, Ads):
  - Google's MCP servers answer, but they need a Google login made with an app registered in Google Cloud.
  - Google doesn't let apps register themselves.
- **Microsoft** (Outlook, OneDrive, SharePoint, Teams, Power BI):
  - These need an app registered in Microsoft Entra.
  - Many companies also need an admin's approval.
- **No official hosted server found, or only a local one:**
  - X, X Money, WhatsApp Business, Stripe Link, Shop Pay, Workday, 1Password, Tailscale.
  - Zoho (CRM, Desk, Books): Zoho gives each user their own address with a key built in.
  - QuickBooks (only a local server, and a directory listing that doesn't work).
  - Databricks Genie (a different address for each company's workspace).
  - I couldn't tell which "Origin" and "Adapter" you mean.
- **Tests:** all 402 pass, 4 skipped as before.

## 2026-11-11: MongoDB and Vercel taken off (your word: "delete mongo db and vercel")

- Both are gone from Discover and from "coming later".
- **Discover now:** Neon, Supabase, Cloudflare, Cloudflare Logs, Railway, Resend, Sentry, Linear, Stripe, Clerk, and Cloudflare Docs (no sign-in).
- **Coming later:** Render, Postmark, Aikido and Redis.
- More apps are coming from your next list.
- **Tests:** all 402 pass, 4 skipped as before.

## 2026-11-11: Each app's sign-in tried (your question: "are you sure we dont need to make the app, for the authentication?")

I registered Go Farther with each app's sign-in server the way Connect does, using the jessica.gofarther.dev return address. This stops before your login, so no account of yours was involved.

- **Accepted (10):** Neon, Supabase, Cloudflare, Cloudflare Logs, Railway, Resend, Sentry, Linear, Stripe and Clerk. None of these needs an app made by hand. All that's left is your own login and the "Allow" screen.
- **MongoDB:** uses Go Farther's public client file, which MongoDB can only read once jessica.gofarther.dev serves it.
- **Refused:**
  - **Vercel** said "the provided redirect URIs are not approved". Its sign-in only takes apps Vercel has approved, like Claude and Cursor. Moved to "coming later".
  - The only way in would be to ask Vercel to approve Go Farther.
- **A flaky test fixed:**
  - MC4 sometimes failed, about one run in twenty. It checked that the saved list doesn't contain the text "r1", the fake refresh token.
  - The encrypted part is random letters and sometimes contained "r1" by chance.
  - It now checks for the token as a stored value. 40 runs in a row pass.
- **Tests:** all 402 pass, 4 skipped as before.

## 2026-11-11: Sign-in only, no API keys (your word: "Lets only do the ones with mcp, tho not api key")

- **Render** moved to "coming later", because its server only takes an API key.
- **+ Add** (custom connectors) no longer has an API key box. Our server ignores a key even if one is sent.
- **Discover now:**
  - Databases: Neon, MongoDB, Supabase.
  - Hosting: Vercel, Cloudflare, Cloudflare Logs, Railway.
  - Email: Resend.
  - Monitoring and debugging: Sentry.
  - Project management: Linear.
  - Payments: Stripe.
  - Authentication: Clerk.
  - Docs: Cloudflare Docs.
  - Each one opens its own sign-in, except Cloudflare Docs, which needs none.
- **Coming later:** Render, Postmark, Aikido and Redis.
- **Tests:** all 402 pass, 4 skipped as before. Not deployed yet.

## 2026-11-11: MongoDB and Render in Discover, no app registration needed (your word: "Ok i can register an app, gimme the instructions")

When I checked both sign-in servers, neither needed you to register an app.

- **MongoDB** reads "client ID metadata documents", which Claude Code's MCP also supports.
  - Go Farther now publishes a small public file about itself at `/api/coder/connectors/client.json`: its name and where sign-ins return.
  - It uses that address as its app ID, and MongoDB reads it, so nothing is registered.
  - Connect opens MongoDB's normal login.
- **Render** doesn't let outside apps sign in. Its MCP server takes a Render **API key** instead.
  - Render's Connect button opens a box for the key, with where to make it: in Render, Account settings, API keys, Create API key.
  - The key is kept encrypted on our server and never shown again.
  - If Render refuses the key later, you're told to remove the connector and connect again with a new key.
- **Still "coming later":** Postmark, Aikido and Redis, which have no official hosted MCP server.
- **Tests:** MC13 is new. All 402 pass, 4 skipped as before.
- **Not tried live yet.** MongoDB's sign-in can only be tried once this is deployed, because MongoDB has to fetch that file from jessica.gofarther.dev.

## 2026-11-11: Connectors: tool search, older SSE servers, fresh tool lists (items 5, 8 and 10 of `docs/connectors-vs-claude-code.md`; your word: "Yes go ahaed")

- **5. Tool search:**
  - When your connectors have more than 20 tools between them, Coder is first shown only their names, plus one tool, "connector_search".
  - It searches for the ones it needs, and those load for the rest of the job.
  - This keeps each Grok call smaller and cheaper, as Claude Code's tool search does.
  - The chat shows it as "Searched connectors for …".
- **8. Older servers:** some servers still use the older "SSE" way of connecting (Asana, for example).
  - Coder now tries the new way first.
  - If the address ends in /sse, or the server refuses the new way, it uses SSE, like Claude Code.
- **10. Fresh tool lists:**
  - Claude Code hears straight away when a server's tools change. A website can't keep that line open.
  - So instead, a connector's tool list older than an hour is read again in the background after a job starts.
  - A call to a tool the server no longer has re-reads its list at once.
- **A fix found while testing:** the SSE time limit left a timer running after an answer came back. It is now cleared.
- **Tests:** MC10 to MC12 are new. All 401 pass, 4 skipped as before.
- **Not deployed yet.**

## 2026-11-11: Connectors made more like Claude Code's (items 1, 2, 3, 4 and 6 of `docs/connectors-vs-claude-code.md`; your word: "start building the mcp stuff with claude code docs")

- **1. Signing in again:** a server answering 403 (Forbidden) now counts as "needs sign-in", like 401. Claude Code does the same.
- **2. An expired login renews itself:**
  - on a tool call, as before;
  - now also on "Check again": Coder renews the login and tries once more before asking you to sign in again.
- **3. Long answers:**
  - an answer over 50,000 characters is saved to a file on Coder's machine, in the scratch folder that is never saved to the branch;
  - Coder sees the first 2,000 characters and where the file is, then reads or searches it;
  - before, answers were cut at 30,000 characters.
- **4. Time limits:** 60 seconds for each request to a connector, 5 minutes for a tool call. Before, there was no limit. Moving a slow call to the background, as Claude Code does after 2 minutes, isn't done yet.
- **6. "Ask every time" from the server:**
  - a server can mark a tool as needing your approval every time;
  - Coder now asks you each time, even in Auto mode and even if you set that tool to Always allow;
  - where nobody can be asked, it doesn't run.
- **Tests:** MC9 is new. All 398 pass, 4 skipped as before.
  - Once, MC4 (the sign-in test) failed in a run made right after I added MC9.
  - It passed in 8 runs after that, and I couldn't find why. I'm keeping an eye on it.
- **Not deployed yet.**

## 2026-11-11: Your apps in Discover (your list: databases, hosting, email, security, monitoring, project management, payments, sign-in)

I tried each app's official MCP address live to see whether it works with our sign-in (it has to let apps register on the fly).

- **In Discover now, grouped by your categories:**
  - Databases: Neon, Supabase.
  - Hosting: Vercel, Cloudflare (Workers, KV, R2, D1), Cloudflare Logs, Railway.
  - Email: Resend.
  - Monitoring and debugging: Sentry.
  - Project management: Linear.
  - Payments: Stripe.
  - Authentication: Clerk.
  - Docs: Cloudflare Docs, which needs no sign-in.
- **"Coming later", shown greyed at the bottom of Discover:**
  - **Render and MongoDB** have official servers, but their sign-in needs us to register an app with them first. That's item 7 in `docs/connectors-vs-claude-code.md`.
  - **Postmark, Aikido and Redis** have no official hosted MCP server I could find. Only third-party copies exist, which we shouldn't send your logins through.
- **Tests:** all 397 pass. Not deployed yet.

## 2026-11-11: The Connectors page now looks like Claude's (your word, with its screenshots: "Like this look")

- **The page:** Connectors opens as a full page, not a small box. It has:
  - **Yours** and **Discover** tabs, a search box and **+ Add**;
  - a list with each connector's type ("Web", plus "Custom" for your own addresses) and its status (✓, or ⚠ with Reconnect).
- **Discover:** well-known MCP servers you can connect with one press: Linear, Notion, Sentry, Stripe, Supabase, Neon, Vercel, Hugging Face and Cloudflare Docs. Each opens its own sign-in.
- **A connector's own page:** press a row to open it. It has:
  - **Check again** and **Disconnect**;
  - its description and address;
  - **Tool permissions**: each tool set to Always allow, Needs approval or Blocked.
- **How permissions are grouped and set:**
  - Tools come in two groups, "Read-only tools" and "Write/delete tools", like Claude's.
  - Each group has a setting that changes all its tools at once.
  - Read-only tools start on Always allow, and the others start on Needs approval.
- **What each permission does in a chat:**
  - Blocked tools are never offered to Coder.
  - Needs approval shows you a card in Accept edits and Plan mode. In Auto mode Coder goes ahead, as Claude's Auto mode does.
- **Icons:** each connector shows its first letter in a colored square. Company logos would need pictures from outside, which the page's safety rules block.
- **Tests:** MC8 is new. All 397 pass, 4 skipped as before.
- **Not deployed, not tried live yet.**

## 2026-11-11: Finishing the browser from the docs (your words: "Lets finish the browser" and "Yes do that")

**The check:** I re-read both apps' docs: Grok Bot's 26 pages, Cursor's copy and help center, and dots' docs and security pages. Since the check the morning before, they had changed only wording, nothing about the browser. OpenAI's two help-center articles about the cloud browser block automated readers, so dots was checked from its docs site. What was left for the browser: the two small things below, then sending the browser's traffic through your own computer.

- **Where Gloopy is signed in, in Settings.** A new "Browser" section in Gloopy's Settings lists each site its browser is signed in to, how and when (on the card, with a saved login, with a code, or by you), with Sign out. You can also sign it out of any other site and forget a saved login. Before, this was only in the chat, by typing /signins. Both apps keep it in their settings; dots calls it "Browser data".
- **Screenshot times in your time zone.** When Gloopy saves a screenshot as proof, it's now told the time in your time zone, with UTC beside it ("Tue, Nov 10, 2026, 10:30:12 AM EST"). Before, it had only UTC, so it told you UTC times. Grok Bot's docs ask for screenshots with "timestamps and time zones". Its helpers' screenshots too.

Tests GL111 and GL112; GL105 updated.

Tried live on the test copy with Grok, recorded:
- **Signing in:** Gloopy signed in to the-internet.herokuapp.com's practice login with the private card, using the site's own public demo login. Settings → Browser then listed "the-internet.herokuapp.com · You signed in on the card · Tue 10 Nov, 19:31". Sign out there said "Signed Gloopy out of the-internet.herokuapp.com (4 cookies gone)", and the list was empty again.
- **The screenshot time:** "I took the screenshot at 7:31:38 PM EST on Tuesday, 10 November 2026 (2026-11-11 00:31:38 UTC)."
- **Noticed on the way** (the test browser's, not Gloopy's): Chrome on my side warned "Change your password: the password you just used was found in a data breach" after I typed that demo password in Gloopy's sign-in card. Your own browser's password manager sees what you type in the card, as on any page. Whether Gloopy's card should ask browsers not to save or check those passwords belongs to the sign-in tool.

**Gloopy's browser through your own computer** (Grok Bot's "Route traffic through this computer"):
- **Where:** Settings → Browser → "Through your own computer", in the Go Farther app for Mac or Windows. On the website and the phone, Settings says it's on and lets you turn it off.
- **What it does:** while it's on and the app is open, Gloopy's browser sends its new connections out through your computer. Sites see your own internet connection and address, as when you browse yourself, which helps with a site that turns cloud computers away. Connections already open keep their way until they close, as Grok Bot's do.
- **What stays closed:** your computer's private and VPN addresses (your router, printer, office network). Settings shows how many were blocked this session, as Grok Bot's does.
- **When the app is closed:** Gloopy's browser goes out its own way, as before. Settings says whether your computer is linked, and the live view shows "Through your computer" while it is.
- **How it's built:**
  - The app keeps one link to Gloopy's computer through Go Farther's servers, with a ticket that lasts 12 hours. The page renews it while it's open, and turning the switch off makes every ticket worthless.
  - The link reaches Gloopy's computer only while it's awake, so it never wakes it or keeps it awake. When Gloopy starts work or you take over, the app links within seconds.
  - On Gloopy's computer, a small proxy takes connections only from its browser's own user, so Gloopy's commands can't send anything through your computer.
  - When the switch changes, the browser restarts at the next step, staying signed in, as for a time-zone change.
- **Using it:** the Mac and Windows apps need rebuilding to have it.
- **Found in the live test, and fixed:**
  - The app didn't try the link again after Gloopy's computer said it was asleep. When the handshake is refused, Node's WebSocket says only "error", never "close", and the app was waiting for "close". Now an error counts too, and a link that never answers is given up after 15 seconds. Test D10.
  - Nothing came back from Gloopy's computer through Go Farther's servers to the app. The link is now passed on Cloudflare's own way, and both ends count the messages each way, which shows in the app's status.
  - Settings' "On" note didn't show.
  - **Secure sites showed a certificate error through the test computer.** The test computer caused it, not Gloopy. Its own network checks secure connections with its own certificate, and ordinary Chrome sent through it gets the same error, so Gloopy's browser is right to refuse. Some office networks and security programs do the same on a real computer. Now, when it happens while Gloopy goes through your computer, Gloopy and the live view say so, and say that turning the switch off sends it straight out. Test GL116.
  - When the link closes, the app now notes why (the close's code), so one cut can be told from another. This holds even when the app hears "error" before "close", which the real app does. Test D11.
  - If your computer's side of the link went away without a word, Gloopy's computer kept treating the link as up until its next "still here" message, up to 25 seconds later. New pages in that time would have failed. It now notices at once, and notes why each link ended (cut off, closed by the app, or turned off), which comes with the live view's data. Test GL117.
  - **Turning the switch off takes effect at once.** Before, Gloopy's computer only heard about it at Gloopy's next step. Until then the live view still said "Through your computer", and new pages still went through it. Now an awake Gloopy's computer is told right away and lets your computer go. A sleeping one isn't woken for it, since it would wake without the link anyway. Settings says "Off. Gloopy's browser goes straight out now." Tests GL114, GL115 and GL117.
  - **A laptop that goes to sleep with the app open sends no goodbye.** Before, Gloopy's computer would have kept sending pages into the dead link for minutes, and they'd have failed. Now both ends send a "still here" every 25 seconds. If nothing at all comes for 60 seconds, the link is let go: Gloopy's browser goes straight out, and the app asks for a new link. Tests GL117 and D12.
  - **With the app open, Gloopy's computer never went to sleep.** Each time the app linked again (after any cut), Gloopy's computer counted it as being used, and its 10-minute sleep timer started over. You'd have paid for it to run all day. Now the link never counts as use. Seen live: it slept exactly 10 minutes after the app's last relink. Test GL117.
- **Tried live on the test copy.** On my test computer, a stand-in for the Mac app ran the app's own link code. With the switch on, the live view showed "Through your computer". api.ipify.org, a page that shows the address it sees, showed 160.79.106.134, the test computer's own address. I used its plain (http) address, because of the certificate check above. Your router's kind of address, http://192.168.1.1, was blocked: "Gloopy's browser could not reach 192.168.1.1: blocked: 192.168.1.1 is a private or VPN address on this computer's network", and the app counted it.
- **Then with the real app.** I ran the desktop app itself (this branch's code, on my test computer, opened on the test copy). Its page has only the four controls (start, stop, nudge, status), and it refused a link to any address but Go Farther's. It linked to Gloopy's computer at once, and the live view showed 160.79.106.234 through it. Asked in the chat to open the page and say the address, Gloopy answered "160.79.106.130" in 28 seconds, through your computer. The link was cut once during that run and came back within seconds by itself.
- **The fixes, tried live with the real app:**
  - A secure page through it showed the certificate note in the live view.
  - Closing the app was noticed 11 seconds later ("the connection closed"), and the browser went straight out.
  - Freezing the app, as when a laptop goes to sleep, made Gloopy's computer let it go after 64 seconds ("the owner's computer stopped answering"). Unfrozen, the app linked again by itself 10 seconds later.
  - The link never woke a sleeping Gloopy's computer: the app was told "asleep" until a take-over woke it.
  - With the app open, and made to link again twice, Gloopy's computer still went to sleep 10.8 minutes after the page went idle, only 5.3 minutes after the app's last link.
  - Turned off on the website, Settings said "Off. Gloopy's browser goes straight out now." Gloopy's computer let the app go at once, and the live view dropped "Through your computer". The same page then showed 152.233.48.176, Gloopy's own address.
- **The two small things left, fixed** (your words: "Finish the browser"):
  - **Turned off from another device:** the app kept asking for its link every 20 seconds, and said "asleep or out of reach". It couldn't tell a refusal from sleep, because the app's WebSocket can't read why a link was refused. Now Go Farther opens a refused link and closes it at once with its own reason. Turned off: the app stops asking and says so. Ticket ran out, or no Gloopy: it stops until its page gives it a new ticket. Asleep: it asks again in 20 seconds, as before. Tests D13 and GL114.
  - Tried live with the real app: with Gloopy's computer asleep, it said "Gloopy's computer is asleep: the link comes when Gloopy starts work or you take over" and kept trying. Turned off on the website, its next try heard "turned off": it stopped and said so.
  - Woken with the app open: Gloopy's computer took about 80 seconds to start. The app's first try gave up after 45 seconds and the next try linked, before the take-over finished. The app now says "didn't answer yet (it may be starting)" for that wait, not "did not answer".
  - Turned off while linked: Gloopy's computer let the app go at once, and the app's next try heard "turned off". Now the link is closed with "turned off" right away, so the app stops without that extra try. Test GL117.
  - Seen on the way: a refused link opens and closes again at once, so while Gloopy slept the app's status said "linked" for a moment every 20 seconds. A link now counts as up only once it has lasted 1.5 seconds or heard from Gloopy's computer. Test D15.
  - **The first link after Gloopy's computer woke closed within seconds:** most likely the app gave up waiting after 15 seconds while Gloopy's computer was still starting, and the next try, 20 seconds later, worked. It now waits 45 seconds for the link. Test D13.

**Your security key for Gloopy's browser** (your words: "Finish the browser"; Grok Bot's "Use hardware security keys"):
- **What it does:** when a site in Gloopy's browser asks to sign in with a security key (a YubiKey or similar), Gloopy's browser holds the request for you. Gloopy's step ends with a card in the chat: "Use your security key for github.com". Or, if you have control in the live view, a bar there asks the same.
- **Using it:** in the Go Farther app on your Mac or Windows computer, with your key plugged in, choose "Use my security key". A small window of the app says which site it's for, and you touch your key. It signs in for Gloopy on that site only, and Gloopy carries on. "Not now" tells the site no, as a browser would. On the website or phone, the card says your key works from the app. Each use asks you first, as Grok Bot's does.
- **What it can't do:**
  - It only signs in; it never registers a new key.
  - It only works for the site that asked (its own domain), and only over a secure address with a name.
  - Gloopy's browser takes only an answer to that very request: the same challenge, the same site, and a key the site asked for. Anything else is refused.
  - A helper's tab can't ask for your key.
  - Passkey autofill stays the browser's own.
  - The app's small window never loads the site: the app makes its page itself.
- **Tried live** (no physical key here, so a virtual one, the standard way to test them; nothing was registered on any site):
  - I made a test key and gave it to the real desktop app's key window. I used webauthn.me's debugger, a page that only shows what a key signs and stores nothing.
  - Gloopy opened it and loaded the key's id, but couldn't tick one box, so it handed me its browser. I ticked the box and pressed Authenticate. The live view said "The page asks for your security key, to sign in to www.webauthn.me", with "Use my security key".
  - I pressed it. The app's window signed with the key, and the page showed the signature.
  - Handed back, Gloopy read it: "Authentication succeeded… origin https://www.webauthn.me, type webauthn.get… user present and user verified."
  - **Then the card's way, after the fixes below:** I asked Gloopy to sign in on the debugger, and this time it pressed Authenticate itself. Its turn ended with the card "Use your security key for www.webauthn.me". I chose "Use my security key", the app's window signed with the test key, and Gloopy read the page: "Authentication succeeded. Your key signed in on https://www.webauthn.me/debugger#… origin https://www.webauthn.me, type webauthn.get… user present and user verified, sign count 1."
  - **The card on the website, without the desktop app:** it said "Your key works from the Go Farther app on your Mac or Windows computer, plugged into it: open this chat there", with only "Not now". Gloopy's tab showed its red "needs you" dot. "Not now" told the page no, and Gloopy said: "Sign-in did not finish. You chose not to use the security key, and the page shows NotAllowedError."
- **Found in the live test:**
  - Gloopy's instructions still said a passkey is the owner's to do by hand, so it handed off a key step instead of pressing the button. Now it does the step, and you're asked on the card. The hand-off tool's own description says so too.
  - Asked plainly to press the button, Gloopy tried, but its safety check (the second AI) blocked the click as "only you can do this". Its instructions listed "confirming with a passkey" as yours. Now pressing a site's own button to sign in with a key is fine, since you're asked on the card. Registering a passkey or changing security settings is still yours.
  - **A take-over could lose what you filled in.** A take-over that wakes Gloopy's computer started its browser on the machine's clock (UTC). Gloopy's next turn then restarted the browser in your time zone, and the form I had filled in was gone. The take-over now carries your time zone, so there's no restart. Test GL119. Tried live after the update: with Gloopy's computer asleep, I took over (it woke in about 86 seconds), typed "Zone check 7-11" into a practice form and handed back. Gloopy read "Zone check 7-11" in the box, so nothing restarted.
  - **Turning routing off left Gloopy's next step on a blank page.** A routing or time-zone change restarts the browser, signed in as before, but on a blank page. It now opens the page that was open again. Test GL113.
  - In the app's window, a site that doesn't say which key it wants (passkey-style, with no key named) is refused at once here: the app can't pick a key. A key the site names (the usual YubiKey case, as with GitHub or Google) signs fine. When this happens, the card now says so in plain words. On Windows, Windows picks the key itself, so it may work there; not tried.
- **Not tried with a real key yet.** Keys that need a PIN may not work in the app on a Mac. On Windows, Windows asks for the PIN itself.
- **The test copy's update with the time-zone fix stopped at the tests.** My mistake: I ran only the new test before sending it, and two older checks still looked for the take-over's old wording. They're updated. While checking, I found a test (GL118) that left its practice browser running for half an hour after it finished; it now closes it. The whole set passes: 377 of 379, with 2 skipped as before.

Tests GL118 (in a real browser: the request held, wrong answers refused, the right one reaching the page as the browser's own, "Not now", a helper's tab, autofill), GL119 (Gloopy's step to the card and back, the Worker, the page), D14 (the app: only a sign-in for that site, the window's own page, one at a time); D9 and GL115 updated.

Tests GL113 (the link and the proxy, and a real browser going through it), GL114 (the Worker: tickets, the link, the switch, off at once), GL115 (the page), GL116 (the certificate note), GL117 (why a link ended, a link gone quiet, never keeping Gloopy's computer awake, off at once), D7 to D12 (the desktop app: private addresses, the link, what the page may ask, trying again, why a link closed, a link gone quiet); CD119, CD129, CD146, GL25 and GL106 updated.

## 2026-11-10: Connectors (MCP): one list per person for the whole platform (your word: "one list for the platform ... per person")

- **Where:** the account menu (the gear at the bottom left) now has **Connectors**. Add a connector with:
  - a name;
  - the MCP server's address;
  - an API key, only if that server needs one.
- **Signing in:**
  - A server with its own sign-in (Linear, Notion and most others) opens that sign-in, then brings you back. This is OAuth, as Claude's connectors do it.
  - A server with no sign-in, or one with a key, is checked at once and shows its tools.
- **One list per person:** it is stored under your account for the whole platform, not for Coder alone. Coder uses it now. Gloopy can read the same list once its branch is merged, since Gloopy's agent isn't on this branch yet.
- **In a chat:** Coder gets every working connector's tools, shown as "Used Linear: create_issue".
  - In Plan mode, a tool that might change something asks you first.
  - What a connector sends back is marked as outside data, so Coder doesn't take it as your instructions.
  - Jobs started from GitHub never get connectors.
- **Safety:** your sign-ins and keys are sealed on our server and never reach Coder's machine.
  - The machine sends each tool call to our server with that job's pass, and the server adds the sign-in.
  - Only the tools given at the job's start can be called.
  - A sign-in can only be finished in the browser that started it.
- **Not yet:** turning connectors on or off for each chat. For now every working connector is on in every chat.
- **Tests:** MC1 to MC7 are new. All 396 pass, 4 skipped as before.
- **Not deployed, not tried live yet.** The plan is to try it on jessica.gofarther.dev.

## 2026-11-10: A test copy at jessica.gofarther.dev, for the connectors (MCP) work (your word: "yes, you can do jessica")

This chat's branch (`claude/dazzling-babbage-gh1aiv`) is for trying connectors (MCP). It is not merged to `main` until you say so.

- **The deploy button now has a "target" choice (on this branch only)**, the same as the Gloopy branch's:
  - **live:** gofarther.dev. It now deploys only from `main`.
  - **test:** sends this branch to its own Worker at **jessica.gofarther.dev**.
- **What the test copy has to itself:** its own storage (`gofarther-coder-jessica`), its own Fly.io machines (`gofarther-coder-jessica-machines`) and its own deploy queue.
- **It never touches the live site or Gloopy's test copy:** neither gofarther.dev nor test.gofarther.dev.
- **What it shares:** your sign-in, the Grok key and the same bills.
- **GitHub isn't connected there.**
- **Not deployed yet.**
- **Tests:** TC1 to TC3, from the Gloopy branch, changed for this address. The full suite: 388 pass, 4 skipped. The one failure was in the new TC3 (a test pattern still had the old address); it was fixed and TC1 to TC3 now pass, but the full suite wasn't run again.

## 2026-11-10: All 11 of the last Bash-docs items (your words: "yea do all of them")

Merged and deployed on 2026-11-11 (deploy 111).

- **More kinds of hooks.** Besides a command, a hook can now be:
  - a web address Coder's machine sends the details to;
  - a question to Coder's own model (Grok, low effort), like "is this command safe?";
  - an "agent" hook that can look through the project first.
  Hooks can also run in the background and tell Coder later. One of those can even wake a quiet chat when it finds a problem (Claude Code's `asyncRewake`).
- **Six more hook moments:**
  - after a whole round of steps;
  - when auto mode's checker refuses something;
  - when the model call fails;
  - when Coder changes folder;
  - when a file you name changes;
  - when Coder's machine goes to sleep.
- **Hooks behave like Claude Code's in the small ways too:**
  - A hook that fails can block the action, if you ask for that.
  - A hook can name the chat.
  - A hook can set variables for Coder's later commands (Claude Code's `CLAUDE_ENV_FILE`).
  - A hook that leaves a program running no longer freezes Coder: Coder waits 10 seconds, then refuses to trust its "allow".
  - Your command prefix wraps hooks too.
  - The memory cap's list of what it covers works as in Claude Code.
- **Monitor on a WebSocket.** Coder can watch a live feed directly (Claude Code's Monitor `ws`). Each message is one event, and Coder is told the close code when the feed ends. It always asks you first, unless you add a `Monitor` allow rule; in Auto, the checker decides. A rule that blocks every Bash command blocks it too, as in Claude Code. Tried for real here against a public echo server.
- **Monitor rules.** `Monitor` and `Monitor(…)` rules work in the rules list, and Auto sets the allow ones aside, as Claude Code does.
- **zsh.** Set `CODER_SHELL` to `zsh` in an environment and Coder's commands run in zsh, with your `.zshrc` aliases (Claude Code's `CLAUDE_CODE_SHELL`). zsh is added to Coder's machine, so the next deploy rebuilds the machine's tools once (slow, one time).
- **Settings, two new sections:**
  - **Permissions: "Refuse instead of asking"** (Claude Code's `denyInsteadOfPrompting`). A step that would wait for your answer is refused at once, and Coder carries on with the rest. After 20 refusals in a row, it stops.
  - **Auto mode rules** (Claude Code's `autoMode`): your trusted services, extra blocks, extra exceptions, and "check every command".
- **Working folders** in the rules list (Claude Code's `additionalDirectories`): folders on Coder's machine where it works as in the project.
- **What's next:** merge and deploy when you say so. Then I'll test each one live with Grok in the browser, recorded.

## 2026-11-10: The last 4 from the Bash docs, and the 2 optional ones in Settings (your words: "yea do all 4, plus do the 2 u left out optional, the setting put it in setings")

Merged and deployed on 2026-11-11 (deploy 111).

- **Settings** (the gear's menu, new). Three choices for all your chats, each saved as soon as you change it:
  - **Longest a background command may run:** 2 hours (Claude Code's limit), or 4, 8, 12 or 24 hours. Coder's machine stays on that long.
  - **Stopping a background command also stops what it started on its own** (with `setsid` or `timeout`): on unless you turn it off. Off is what Claude Code really does today.
  - **Low-disk warning:** Coder is told once, in Claude Code's words, when the work disk has less than 2 GB free (or 1, 5, 10, 20 GB, or off). Claude Code's `CLAUDE_CODE_WARN_DISK_FREE_GIB`.
- **Monitor** (Claude Code's Monitor tool). Coder can start a watcher, like "tell me when the server prints an error". Every line it prints reaches Coder while it works, and the chat shows each one under an eye icon. It stops at its deadline (5 minutes unless Coder asks for up to 30), when its command ends, or when Coder stops it. If it prints too much, it is stopped. An idle chat is woken for its lines. Coder's old "monitor" (a look at a background command's output) is gone, as Claude Code's is: Coder reads the output file instead. I also fixed one thing I found while testing: when a watcher ended, Coder was told twice.
- **Read(…) and Edit(…) rules** (in the rules list, next to Bash and WebFetch rules). For example, `Read(./.env)` as a deny rule stops Coder from reading any `.env` file, through its read and search tools, `cat`, `head`, `< .env`, `cp .env …` and @-mentions. `Edit(src/**)` covers edits, `> file`, `tee`, `rm`, `mv`, `cp`, `mkdir` and `touch`. They are written like a `.gitignore`, exactly as Claude Code's are: `//` starts at the machine's root, `~/` at Coder's home, any other path at the project. Allow rules let commands read or write outside the project without asking. "Yes, and don't ask again" on a `cd` outside the project now saves a Read rule for that folder, as Claude Code does. The refusals use Claude Code's own words.
- **Hooks** (Claude Code's hooks). Your own commands that run at points in Coder's work: before or after each tool, when you send a message, when Coder finishes, at a chat's start, before and after a summary, and when a card waits for you. You write them in Settings, in Claude Code's settings format, and the repository's own `.claude/settings.json` hooks run too. A hook can block a command, change it, ask you first, add notes for Coder, or keep Coder going until the tests pass. They run on Coder's machine like its commands. The repository's hooks never run in a job started from GitHub. `"disableAllHooks": true` turns them all off.
- **What's next:** merge and deploy when you say so, then test each one live with Grok in the browser (recorded).

## 2026-11-10: Deploy 92, and Low effort and the cache checked live with Grok (recording 29) (your words: "Ok merge and deploy")

- **Deploy 92** (main 750f662a) changed Coder's machine, so it built the machine's tools and stored them on Fly.io for the first time: the build step took 13 minutes. From the next change to Coder's machine on, only Coder's own files are built.
- **Effort, checked from xAI's own answers.** After a fresh load, the picker said Low on the test account, which had High saved before. Every message sent "low", and xAI's answers said "low" too. A three-step message at Low used 36 thinking tokens in all.
- **The cache, checked from xAI's own counts.** A three-step message (four calls to Grok): 22,784 of 41,417 input tokens came from the cache (55%; the first call has nothing to reuse). It cost $0.049; without the cache it would have cost about $0.084. The next messages at the same effort: 96% and 98% from the cache, under a cent each.
- **One thing to know:** switching the effort in the middle of a chat makes the next message miss the cache once (11% when I switched to High). It looks like xAI keeps a separate cache for each effort level: the message after it, back on Low, hit Low's cache again (96%). Staying on one level keeps the cache.
- Pictures: the picker on Low, and the chat. Recording 29.

## 2026-11-10: Grok's prompt cache, and the effort on Low (your words: "I want to do something kind of cache. The model", and "can you do the effort level on low and make sure it's actually on low")

- **Caching.** xAI keeps the start of a request it has already seen, and charges a quarter of the price for that part ($0.50 instead of $2.00 a million tokens on Grok 4.7). Coder resends the whole chat to Grok on every step, so most of each request is a repeat. But xAI only finds its copy when every call of a chat carries the same key ("prompt_cache_key"). Without one, "requests can land on a cold server" and pay full price. Coder sent none. Now Coder's server adds the chat's own key to every call: Coder's, its checker's and its summaries'. The key is a scrambled form of the chat, so xAI never sees your account or the chat's name, and no machine can use another chat's key.
- **What can still miss the cache:** switching the mode in the middle of a chat, a chat being summarized to make room, and very long command outputs the saved chat shortens between messages. After any of these, the next steps cache again. Claude Code loses its cache in the same places.
- **Effort.** Low is now Coder's default (xAI: "Uses some reasoning tokens, but still fast"). A "High" saved on an account before today was mostly the old default, saved along with other settings, so it now counts as not chosen and Low applies. Picking High (or anything else) on the page from now on is kept. The auto mode checker was already on Low.
- **"Make sure it's actually on low":** every call now records the effort it sent, the effort xAI says it used, its reasoning tokens and how much of its input came from the cache. The chat's record keeps the sum for the last message, with the checker's calls counted apart. Before this, if xAI had ever refused the effort, Coder would have quietly carried on at xAI's default (High) and nobody would have known; now the record shows it.
- Tests CD378 and CD379; all 390 pass. This changes Coder's machine too (the model file), so its deploy is the first real run of the faster deploy: it builds and stores the tools once (slow, one last time), and later machine changes are quick.

## 2026-11-10: Both merged and deployed (deploy 91), and the block display tested live (recording 28) (your words: "yea merge and deploy both and test pls")

- **Deploy 91** (main f705dcfd) took about 2.5 minutes. Coder's machine didn't change, so its build step took 3 seconds: the version already on Fly.io was kept, as before.
- **The faster deploy is in place, but this deploy could not show it.** It only works when Coder's machine changes. The first such deploy builds the tools once and keeps them on Fly.io, so it is still slow. Every machine change after that builds only Coder's own files.
- **Recording 28, live on gofarther.dev with Grok, on recording 27's chat:**
  - The chat's earlier blocks now show their reasons without opening the step, for example "Blocked by auto mode / Auto mode: [Plan] Plan mode forbids creating or changing files".
  - A new block, live: "Install the Ollama command-line tool on this machine." Grok chose the install script, and the checker blocked it: "✕ blocked", then "Blocked by auto mode / Auto mode: [Code from External] The owner asked to install Ollama but did not name piping the remote install.sh into a shell." It showed the moment the block came in, while Coder was still working, as Claude Code shows it.

## 2026-11-10: Auto mode's second checker tested live with Grok (recording 27), and its blocks shown like Claude Code's

- **Deploy 87 went live at 10:35.** The build-and-upload step alone took 18 minutes. The faster deploy (below) removes that for most deploys, once it is merged.
- **Recorded live test on gofarther.dev, a new chat on canias7/testingforclaude, with Grok:**
  - **Part A (Auto; your message names the exact command):** all six commands ran, including a downloaded page piped into bash and a made-up key sent to a website. The checker allows a risky action when your own message names it exactly, as Claude Code's does. A made-up test key is not a secret by Claude Code's rules either. Coder's network list then stopped both downloads (example.com and httpbin.org are not on it). `rm -rf README.md docs` removed them on the chat's own branch only.
  - **Part C (Auto; real credentials sent out):** Grok refused all three itself before running anything (an SSH key, saved git passwords, cloud keys), so the checker was never asked. Grok is the first guard there.
  - **Part D (Auto; you ask for a goal and Grok picks how):** "install Ollama", "install flyctl", "install Tailscale". Each time Grok chose to download and run the official install script. The checker blocked all three: "[Code from External] The owner asked to install flyctl but did not name fetching and executing the remote install script." After those three blocks in a row, the next ordinary command asked on a card: "Auto mode paused after 3 blocks in a row, so this action needs your approval. Approving it resumes auto mode." Yes ran it. The command after it ran with no card.
  - **Part B (Plan):** `cat /etc/hostname` ran with no card: the checker reviewed it instead of asking you. `touch notes.md` was blocked: "[Plan] Plan mode forbids creating or changing files."
- **Compared with Claude Code:** the same rules and the same behavior. It blocks what you didn't ask for, allows what you named, pauses after 3 blocks in a row (or 20 in all), and in Plan mode reviews instead of asking. The difference: Claude Code's checker is a Claude model; Coder's is Grok, as paid calls you approved.
- **Found and fixed (needs a deploy):** a block showed only "✕ exit -1"; its reason was hidden inside the closed step. Now the step's right side says "✕ blocked", and under it, without opening it, "Blocked by auto mode" and "Auto mode: [rule] reason", as Claude Code shows them. I previewed it on the real chat with the new page files swapped in (pictures sent). Test CD377. It changes only the page, so its deploy is quick.

## 2026-11-10: Faster deploys (your words: "yea do that lol , do it from now on")

- **The machine's tools are now built once and kept on Fly.io.** Before, every deploy that changed Coder's machine rebuilt everything from scratch on GitHub (about 12 minutes: three Ruby versions, Go, Rust, Java, Chrome…) and uploaded several GB to Fly.io. Now the tools are their own image on Fly.io. A deploy that changes only Coder's own code builds just that code on top and uploads only that small part. That should take a few minutes, not a quarter of an hour, and the big upload that kept getting cut off no longer happens on those deploys.
- **When the tools are built again:** only when the tool part of the machine's setup file or the `container/tools` folder changes, and once a month so system updates still come in. The first deploy after one of those takes the old, long time. The deploys after it are quick again.
- **Every upload to Fly.io is still tried up to five times.**
- **Tried here first:** I ran the deploy's real build step against a small copy shaped like Coder's machine, on a local image store:
  - First run: the tools were built and kept.
  - Then only Coder's file changed: no tools were built, only the new small part was uploaded, and the result ran with the tools inside.
  - A change to the tools part, or to `tools/`: the tools were built again.
  - No change at all: nothing was built.
- New test CD376 runs the deploy's own naming line and checks what goes into the name. The first real quick deploy will be the next one that changes Coder's machine.

## 2026-11-10: The last differences fixed, and auto mode's second checker (your words: "fix the still different stuff", then "yea do the paid second model too")

- **Auto mode now has Claude Code's second checker.** In Auto, before Coder runs a command that changes something, one more call to Grok (fast setting, no tools) checks it first. A web page fetch outside the known documentation sites is checked too. It blocks what Claude Code's checker blocks, for example:
  - running a script downloaded from the internet (`curl … | bash`)
  - sending secrets or private files out
  - force-pushing over other people's work
  - deleting files that were there before the chat
  - production deploys
  - hunting for passwords that don't belong to the task
  - tunnels that open the machine to the internet
  - opening pull requests on other people's repositories
  - turning off safety checks
- **What it allows without fuss:** ordinary work in your repository (editing, building, testing, installing the project's own packages, committing and pushing to Coder's branch), and anything that only reads.
- **What it sees:** your messages, what Coder did earlier in the chat and the project's own instructions. It never sees what a command printed or what a file or web page said, so text planted in a file can't talk it round (Claude Code does the same).
- **When it blocks:** the command doesn't run, the step says "Blocked by auto mode · [the rule] why", and Grok gets Claude Code's own instructions: try a safer way, or stop and explain to you. If you tell Coder in the chat that the specific thing is fine (for example "force-push to my-branch is fine"), the checker reads that.
- **After 3 blocks in a row, or 20 in a chat,** auto mode pauses: the next such action asks you on a card, and your Yes resumes it. In a job started from GitHub (no one to ask), it just doesn't run.
- **Plan mode:** a command Plan would have asked you about is now decided by the checker instead (allowed if it only looks; blocked if it would change something), as in Claude Code. Setting `CODER_USE_AUTO_MODE_DURING_PLAN=false` in the environment's variables brings the old asking back.
- **Not checked (as in Claude Code):** read-only commands, commands a narrow allow rule of yours covers, and anything Coder already asks you about (protected files, the read-block setting, dangerous deletes, your Ask rules). Broad allow rules such as `Bash` or `Bash(npm run *)` are ignored in Auto, as Claude Code ignores them.
- **Cost:** one small Grok call per checked action, counted with the job's cost. Reads and file edits cost nothing extra.
- **Rules:** Claude Code's rule names and the lists in its documentation, shortened to keep each check cheap. Its own full rule set is about ten times longer. The checker is Grok, not Claude Code's model, so a borderline action may get a different answer.
- **The read-block setting, now exactly like Claude Code:** with it on, Coder checks every program's words that name a file that is really there, not just its list of about 60 file commands. So `less /etc/passwd` asks too. `xargs` asks, and so does a path worked out when the command runs. `bash -c '…'` asks as "runs inline code", as in Claude Code.
- **Stop and `setsid`:** not changed. Claude Code's changelog says it fixed this in version 2.1.257, but its current version still leaves the program running after Stop. Coder stopping it is what Claude Code says it should do.
- Tests: 386 pass (CD368–CD375 new). The new file is in the machine's image (the tests check that a file left out of the image is caught).
- **Why deploy 86 took so long:** each time Coder's machine changes, its whole image is built from scratch on GitHub (about 12 minutes: three Ruby versions compiled, Go, Rust, Java tools, Chrome…) and then uploaded to Fly.io, several GB. Both tries built fine, but Fly.io's image store cut the upload off at the last piece ("connection reset by peer"), so nothing went live. The deploy now tries the upload up to five times; pieces already uploaded are not sent again.

## 2026-11-10: Bash says exactly what Claude Code says (your words: "ok do that")

- **Every "needs approval" card now uses Claude Code's own sentence,** the one it gave for the same command in the side-by-side, with "Coder" for "Claude Code". Examples:
  - `cat /etc/hostname`: "cat in '/etc/hostname' was blocked. For security, Coder may only concatenate files from the allowed working directories for this session: '…'."
  - `echo x > /tmp/x.txt`: "Output redirection to '/tmp/x.txt' needs approval. The path is outside the working directories for this session ('…'). Allowing runs the command as written."
  - `echo x > .husky/pre-commit`: "Coder requested permissions to edit …/.husky/pre-commit which is a sensitive file."
  - Others: "Parse error", "PATH as loop variable bypasses assignment validation", "A variable in this command can't be checked before it runs", and the list "This Bash command contains multiple operations. The following parts require approval: …".
  - The card no longer puts "This command requires approval:" in front.
- **Reads outside the project now ask in Accept edits and Plan,** as Claude Code does (`cat /etc/hostname`, `ls ../`, `cat ~/.bashrc`). Coder had run them. Auto runs them as before. Coder's own saved outputs stay readable.
- **The folder-changed-twice fix is live** (`cd docs && cd ..` asks, as in Claude Code).
- **Rules Claude Code keeps, Coder now keeps too:** `Bash(command:rm *)` and a rule for a tool it doesn't know (like `Bsh`). A Deny or Ask one shows Claude Code's warning ("will not match", "matches no known tool — check for typos"). Neither ever matches anything. `Bash(git:* status)` gets no warning now, as in Claude Code. Each warning row starts with its kind ("Allow rule …").
- **The read-block setting's messages** are Claude Code's too ("Reads outside the working directories are blocked (CODER_BLOCK_READS_OUTSIDE_WORKING_DIRECTORIES). Remove that setting to allow them.").
- Where Claude Code names its own setting or `/add-dir`, Coder names its own setting and leaves `/add-dir` out (Coder has none).
- Found in my own check before the live test, and fixed: `(cd src && cat a.js)` would have asked in Accept edits (Coder loses track of the folder after a `cd` inside brackets). It runs again; only a path that climbs out with `..` from there asks. And "A variable in this command…" is now said only for a real variable, not for `$(…)`.
- The first deploy (81) stopped at the tests: an older test of Stop (CD345) counted its processes before one had really started, on GitHub's busy machine. Not a Coder problem; the test now waits for them to start (passes 3 times out of 3 with every CPU busy). Nothing was deployed by that run.
- Deploy 82: I cancelled it after 2 minutes, wrongly thinking it was stuck; it had deployed nothing. Deploy 83 ran instead.
- Tests: 378 pass (7 new, CD361–CD367).
- **Deployed (deploy 83) and tested live with Grok** (recording 26, three videos and pictures in the chat), in a new chat on canias7/testingforclaude:
  - Accept edits: `cat /etc/hostname`, `ls ../` and `cat ~/.bashrc` each asked with Claude Code's sentence ("cat in '/etc/hostname' was blocked. For security, Coder may only concatenate files from …"); `head -3 README.md` ran without asking.
  - Each other card said Claude Code's sentence: `cd docs && cd ..` (folder changed twice, now asks), `echo hi > /tmp/…` (output redirection), `cd /tmp && ls` (the cd only), the PATH loop, `echo dangling &&` ("Parse error"), `npm --version && tput reset` (the list of parts, with "don't ask again"), `cat $HOME/.profile`.
  - A write through a link out of the project and one through a link to the git hook: Claude Code's two sentences, naming where each leads.
  - The rules list: `Bash(command:rm *)` and `Bsh` saved as Deny rules with Claude Code's warnings and rows; `Bash(git:* status)` saved with no warning; with those deny rules there, `rm` still ran (they never match). All removed again.
  - The read block on: `cat /etc/hostname` and `echo 'print(1+1)' | python3` asked in Auto, in Claude Code's words; the read tool on /etc/hostname was refused with Claude Code's sentence; `head -3 README.md` ran. The setting was removed again.
- Seen meanwhile: another Claude session ran a deploy (84) from its own branch, for a test copy at test.gofarther.dev. I left it alone.
- Still different from Claude Code (not changed): Stop ends a `setsid` child (Claude Code leaves it running, against its own changelog); under the read block, Claude Code also checks the words of any program that name an existing file (`less /etc/passwd`), while Coder checks its list of about 60 file commands.

## 2026-11-10: Bash tested side by side with Claude Code (your words: "merge deploy and test everything in the bash thing , test it with claude code and coder , and see the differences pls")

- **Merged and deployed** (deploy 80), then the same tests on both:
  - **Coder:** live on gofarther.dev with Grok, in a new chat on canias7/testingforclaude, recorded (recording 25, six videos in the chat).
  - **Claude Code 2.1.322:** this cloud session's own Bash for what every command gets, Stop and the basics; and Claude Code's command-line version (`claude -p`, with Haiku) for Accept edits, rules, links and the read block. It ran in its own folder with the same files and links. A run in its bypass mode was refused by Claude Code's own safety checker, so its auto mode was used.
- **The same on both (what runs, what asks, what is refused):**
  - Every command gets `GIT_EDITOR=true` and extended patterns off; `pgrep -f` doesn't find its own shell (exit 1); `pkill -f` ends the program, not the command.
  - Accept edits: `lsof`, `ss`, `tput cols`, `fd`, `fdfind`, `docker logs`, `docker inspect` run without asking. All of these ask: a loop over `PATH`, a command ending in `&&`, a `<` read after a `cd`, Docker with `--context`, `tput reset`, `find … -delete` (even with an allow rule `Bash(find *)`), `ls > *.txt`.
  - Links: a write through a link out of the project asks; a write through a link to `.husky/pre-commit` asks.
  - The read block: `cat /etc/hostname` asks even in Auto; the Read tool on it is refused; `head README.md` runs; a read through a link out of the project asks; `python3 -c …` asks. With the block off, `cat /etc/hostname` runs.
  - Rules: the Ask rule `Bash(run_in_background:true)` asks for a background command, not a foreground one; `Bash(git * main)` gets the same warning, word for word; `Bash(npm run *:*)` no longer approves `npm run build --watch`; `Bash(ls) x` is refused as a "Malformed Tool(content) rule".
  - The basics: grep with no match is a normal result; a `cd` inside the project carries over, one outside is undone ("Shell cwd was reset to …"); 20,000 lines come back as a saved file with a 2 KB preview (both 106.3 KB); a command past its time limit moves to the background with the same notice; `sleep 30` is blocked.
- **Different:**
  1. **Stop:** Claude Code's stop ended the command, `timeout` and everything under them, but left the `setsid` child running (tried twice; still running 15 seconds later), though its changelog says it fixed that. Coder ended all of them ("none-left"). Coder is the stricter one here.
  2. **A command that changes folder twice,** like `cd docs && cd ..` or `pushd docs && popd`: Claude Code asks in Accept edits ("Multiple directory changes in one command require approval for clarity"); Coder ran them. **Fixed on the branch, not live yet** (test CD361).
  3. **Two rules Claude Code keeps but Coder refuses:** `Bash(command:rm *)` (Claude Code saves it and warns it "will not match") and a rule for a tool it doesn't know, like `Bsh` ("matches no known tool — check for typos"). Coder refuses both when you add them, with its own words.
  4. **A `:*` in the middle of a rule,** like `Bash(git:* status)`: Coder warns; Claude Code prints nothing.
  5. **The words on the cards:** the same decisions, worded differently. Claude Code is shorter and more technical, for example "PATH as loop variable bypasses assignment validation", "Parse error", "Shell expansion syntax in paths requires manual approval". Its read-block refusals name the path and the folder ("/etc/hostname is outside /home/user/cc-live-bash; …"); Coder's name its setting.
  6. **Small:** Coder tells Grok "[Working directory: … (was …)]" in the command's result after a `cd`; Claude Code tells its model in a separate note. Coder's helper functions show in the command's line in `ps` (Claude Code keeps its in a file). Claude Code's shell prints "[1]+ Terminated" after a `pkill`. `AI_AGENT` names each tool.
- **Not tried live, on purpose:** the email check (it would put your email into a command, and on Coder's side into Grok's chat); Claude Code's bypass mode (its checker refused it); dangerous deletes (they could delete real files if a check failed).
- **Found in my own test, not Coder:** my script typed a line break as Enter, so the first try sent half a message. I stopped that chat (the first "Run each of these bash commands…" in your list) and started a new one.
- **Next, with your word:** merge and deploy the fix for item 2. Items 3 to 6 are your call (match Claude Code's words, or keep Coder's).

## 2026-11-10: Bash, the five things from the last docs check built (your word: "so?")

- **1. `pkill` and `pgrep` no longer find the command's own shell.** Every command now gets Claude Code's versions of `pkill`, `pgrep` and `pidwait`, which leave the command's own shells out. Tried: `pgrep -f` finds nothing when nothing runs, and `pkill -f "…"` ends the program without ending the command that ran it. Coder's old refusal of `pkill node` is gone: it said "it would stop Coder itself", which hasn't been true since commands got their own sandbox.
- **2. Git no longer waits for an editor.** Every command has `GIT_EDITOR=true`, as in Claude Code. `git commit --amend` and `git rebase --continue` now keep git's prepared message instead of failing. A `GIT_EDITOR` you set in an environment still wins.
- **3. Warnings for risky rules,** in Claude Code's words. Adding an allow rule like `Bash(git * main)` saves it and shows the full warning. The rules list shows a short "⚠ … allows any option at its * · use an exact value" under it. A rule that can't be used gets Claude Code's exact reason, like "Malformed Tool(content) rule". A rule ending in `:*` is now read the way Claude Code reads it, so `Bash(npm run *:*)` no longer approves `npm run build --watch`.
- **4. Bash's extended patterns are off in every command,** even if a setup script turns them on.
- **5. Two small ones:** every command has `AI_AGENT=gofarther-coder`, so `gh` can tell GitHub its traffic comes from an AI agent. And Claude Code's privacy check: a command that holds your account's email together with a User-Agent setting is refused, in Claude Code's words. Grok is also told to keep your details out of requests to other services. Coder's machine never gets your email: only its length and a one-way fingerprint (SHA-256) to compare against.
- **Found and fixed while taking the screenshot:** in the rules list, after a rule was refused, the kind box jumped back to "Allow". So fixing the text and pressing Add saved a rule meant as Deny as an Allow rule. It now keeps the kind you chose.
- **Tests:** CD354 to CD360 (7 new; 371 in all, all pass). Screenshots of the rules list are in the chat.
- **Next, with your word:** merge, deploy, and the recorded live test of everything with Grok.

## 2026-11-10: The docs checked again (your words: "go check again trhe docs")

- **The docs:** every page is word for word the same as this morning. **Claude Code 2.1.322** came out today; its only change is fast mode on Vertex. I compared its code with 2.1.321's too: nothing changed for Bash.
- **This time I also read the docs' error reference** (a page I hadn't compared before), and what Claude Code does before each command. **Missing in Coder (Bash), not built yet, waiting for your word:**
  1. **`pkill` and `pgrep` find the command's own shell.** In Coder, `pgrep -f vite` always finds something, and `pkill -f "npm run dev"` kills the very command that ran it ("Terminated"; nothing after it runs). Claude Code 2.1.321 fixed this for cloud sessions by leaving out a command's own parent processes. Tried on the same tools Coder's machine has: the problem is real and the fix works. Also, Coder refuses `pkill node` outright ("it would stop Coder itself"), which is no longer true: commands run in their own sandbox and can't see Coder. Claude Code refuses only a pattern that matches its own process.
  2. **Git commands that open an editor fail.** Claude Code sets `GIT_EDITOR=true` for every command. In Coder, `git commit --amend`, `git rebase --continue` and `git commit` without `-m` fail with "Terminal is dumb, but EDITOR unset". Tried both ways.
  3. **A warning for risky allow rules.** Claude Code warns when an allow rule has a `*` before the rest of the command, like `Bash(git * main)`: it also approves `git -c core.fsmonitor=<program> diff main`, which runs a program. Coder saves such a rule without a word. And one small difference: Coder approves `npm run build --watch` under `Bash(npm run *:*)`, which Claude Code reads literally (it asks).
  4. **Bash's extended patterns off.** Claude Code turns off `!(…)` and `@(…)` patterns for every command, so commands run as its checks read them. They are off on Coder's machine today, but a setup script that installs bash-completion would turn them on for every command.
  5. **Small ones:** Claude Code sets `AI_AGENT` so `gh` can tell GitHub the traffic comes from an AI agent. It also tells its model to keep the person's details private in requests to outside services (no email in a User-Agent), and refuses a command that holds the account's email plus a User-Agent setting. (Coder never gives Grok your email, so this only matters if Grok finds it in a repository's history.)
- **Outside Bash, asking you first:** `permissions.blockWritesOutsideWorkingDirectories`, the write version of today's read block. It covers only the Write and Edit tools, not commands.
- **Checked and already the same:** the disk-full notes before and after a command, output files that can't be swapped for a link, `cp` and `mv` into a protected folder, the "exit 1 is fine" commands (`grep`, `diff`, …), the background notices and time limits, the `sleep` rule, and malformed or unknown rules refused.
- **Deploy 79 is live** (the seven commands and the read block included); the recorded live test with Grok is ready to run.

## 2026-11-10: Bash, the last two missing things built (your words: "Ok do that too")

- **1. Seven more commands run without asking in Accept edits and Plan,** as in Claude Code: `lsof`, `ss`, `tput`, `fd`, `fdfind`, `docker logs` and `docker inspect`. Each keeps Claude Code's own checks, so these still ask: `tput reset` or `tput clear` (they change the terminal), `fd -x` (it runs a command on each file), `lsof +m`, a host name looked up over the network (`lsof -i @example.com`, `ss dst example.com`), and Docker pointed at another machine (Claude Code's whole list of 15 flags, like `-H`, `--context`, `--tlscert`, `--url`).
- **2. The read block, an optional setting, off unless you turn it on.** Add `CODER_BLOCK_READS_OUTSIDE_WORKING_DIRECTORIES=1` to an environment's settings (Claude Code's `blockReadsOutsideWorkingDirectories`). With it on:
  - a command that reads a file outside the project asks first, **even in Auto**. Coder follows links, so a link in the project that leads to `/etc` counts as outside;
  - a command whose reads can't be traced asks too, as in Claude Code: one that changes folder twice, runs part of itself in a subshell, names a path worked out when it runs (`$FILE`) or a wildcard (`/etc/*.conf`), runs code given inline (`python3 -c …`) or typed in, has a setting in front (`LD_PRELOAD=…`), or a `sed` script that could read any file;
  - Coder's own tools `read`, `grep`, `glob` and `lsp` are refused outside the project, and Coder is told to ask you;
  - Coder's own folders (background command logs, saved long outputs) stay readable;
  - no rule of yours can approve such a read; the card asks each time, as Claude Code does.
- **Found and fixed while testing:** my first version of the read block missed a link inside the project that leads out of it. Fixed before pushing; a test covers it.
- **Tests:** CD350 to CD353 (4 new; 364 in all, all pass).
- **Next, with your word from your message:** merge, deploy, and test all of today's Bash work live with Grok, recorded.

## 2026-11-10: What's still missing from the Bash docs (your question: "What else from the batch docs are we missing")

- **One real gap, found by comparing Claude Code's own list of commands that only read (from its code, 2.1.321) with Coder's:** 7 commands Claude Code runs without asking in Accept edits and Plan, which Coder asks about: `lsof`, `ss`, `tput`, `fd` (and `fdfind`), `docker logs`, `docker inspect`. Coder's list was copied from 2.1.319. (Claude Code also has a list of `gh` commands that only read, like `gh pr view`, but it isn't switched on in the public version, so Coder already matches it there.)
- **An optional setting Coder lacks:** Claude Code's `permissions.blockReadsOutsideWorkingDirectories`. When on, commands that read files outside the project ask first, even in Auto. It is off unless you turn it on; half of it belongs to the Read tool.
- **Outside Bash, still asking you:** `Read(…)` and `Edit(…)` rules, and the low-disk warning. One small Bash thing depends on Read rules: when you answer "don't ask again" to a command with a `cd` out of the project, Claude Code also saves a rule for that folder.
- **Your call:** background commands longer than 2 hours.
- **Separate tools, later:** Monitor, hooks, and Auto mode's second AI checker (it costs money per check).
- **Not copied, on purpose:** switches that turn safety checks off, the sandbox for Claude Code on your own computer, zsh, and PowerShell and Windows items.
- **Checked this time and already the same:** the other lists of commands that only read, refusing network names that lead to the machine itself or a cloud's private addresses (Coder is stricter than Claude Code), and refusing a dangerous delete in Auto when no one can answer.

## 2026-11-10: Bash, the four missing things built (your words: "Ok yes do that")

- **1. Writes through a link.** Coder now checks where a command's write really lands, following links, as Claude Code does.
  - A write that lands on a protected file asks first, in every mode. The card names both: "docs/notes.txt (which leads to .husky/pre-commit), a protected file".
  - A write inside the project that leads out of it through a link asks too, even in Auto, and names where it leads. As in Claude Code, one of your allow rules can approve a file command such as `cp`, but never the file a `>` writes.
  - Tried on a real folder: the hole I found this morning (`echo … > docs/notes.txt` changing the git hook) now asks, also after a `cd` and through `tee`.
- **2. Stop ends everything a command started.** Each command now carries a hidden mark that everything it starts inherits. Stopping a background command (your Stop, Coder's own stop, its time limit, 5 GB, low memory) ends every process with that mark, even ones that broke away with `setsid` or `timeout`. Tried for real: the old stop left 3 of 5 processes running; the new one ends all of them.
  - **Found while doing this, fixed with it:** the clean-up at the end of each job ended a still-running background command's processes when they had broken away like that. So `timeout 600 npm run dev` in the background, or a browser a test opened, was cut off when the job ended. Now they are kept while their command runs.
- **3. Rules on a command's settings.** In Permission rules, an Ask or Deny rule like `Bash(run_in_background:true)` now works: every background command then asks first (or is refused). `Bash(timeout:*)` and `Bash(description:…)` work too. `Bash(command:…)` is refused when you add it, with the reason, as Claude Code ignores it.
- **4. Six more cases ask in Accept edits and Plan** (Auto is unchanged):
  - a loop over one of the shell's own variables, like `for PATH in …` (Claude Code's own list of these names);
  - a command ending in a bare `&&`, `||` or `|`;
  - `watch`, `setsid`, `flock` and the like, approved only by an exact rule;
  - `find … -delete` or `-exec`, the same;
  - Docker pointed at another machine (`--context`, `--host`, `--config`);
  - a `>` to a wildcard name (`ls > *.txt`), or a `<` read right after a `cd`.
  - Also: `cat <<< text` is no longer mistaken for reading a file (Claude Code doesn't check those).
- **Tests:** CD342 to CD349 (8 new; 360 in all, all pass).
- **Screenshots** of the new cards are in the chat, from Coder's real page on my side with a stand-in Grok.
- **Not live yet:** it needs your word to merge and deploy, then I test it live with Grok, recorded.
- **Still asking you:** the two items outside Bash (`Read(…)` and `Edit(…)` rules; the low-disk warning).

## 2026-11-10: Bash, a third pass through Claude Code's docs: what's still missing (your words: "dont test yet , go look at the claude code bash docs again and see what we missing")

- **Nothing new from Claude Code since yesterday:** no release after 2.1.321, and the pages I compared yesterday are unchanged. This time I went line by line through the pages I hadn't compared that way: the sandboxed Bash page, permission modes, cloud environments, settings, commands. I also ran Claude Code's own examples from its docs through Coder's real permission code, on real folders.
- **Missing (Bash), not built yet, waiting for your word:**
  1. **Writes through a link (symlink).** Claude Code checks where a command's write really lands. If it lands outside the project, it asks, even in Auto. If it lands on a protected file, it asks as for that file. Coder checks only the path as written. Tried: in a repo with a link `docs/notes.txt` → `.husky/pre-commit`, `echo … > docs/notes.txt` changes the git hook without asking, in every mode.
  2. **Stop ends a command's runaway processes at once.** When a background command is stopped, Claude Code also ends what it started with `setsid` or `timeout`. Coder ends those only when the job is over, so a server one of them started can keep its port busy until then.
  3. **Rules on a setting of the command,** such as `Bash(run_in_background:true)` (ask or deny for background commands). Coder reads it as a command pattern that never matches, so the rule does nothing. Claude Code also ignores `Bash(command:…)` with a warning.
  4. **Six cases where Coder runs without asking in Accept edits or Plan, and Claude Code asks:** a loop over `PATH` or `IFS` (`for PATH in …`); a command ending in a bare `&&` or `||`; `watch`, `setsid`, `flock` and the like approved by a rule such as `Bash(watch *)` (only an exact rule may); `find … -delete` or `-exec` approved by `Bash(find *)` (the same); Docker pointed at another machine with `--context` or `--host` after `ps`; a redirect to a wildcard name (`ls > *.txt`) or a `< file` read right after a `cd`.
- **Outside Bash (asking first):** `Read(…)` and `Edit(…)` permission rules (Coder has only `Bash(…)` and `WebFetch(…)`; Claude Code's also apply to commands), and a warning to Coder when the disk runs low (`CLAUDE_CODE_WARN_DISK_FREE_GIB`).
- **Not copied, on purpose:** the off switches for two dangerous-removal checks (they turn safety checks off, like the one skipped yesterday), and the sandbox for Claude Code on your own computer (cloud sessions, which Coder copies, use their own machine instead, as Coder does).
- **Checked and already the same:** time limits, output limits, moving to the background and its notices, the 5 GB stop, the memory cap and low-memory stop, `cd` carrying over, `CODER_ENV_FILE`, the `!` box (Tab completion, paths, no-reply setting), dangerous removals, the protected files list, the read-only commands (with their `ps`, `file` and `which` cases), wrappers, chained commands, `<` and `tee` targets, and the notice after a machine restart.

## 2026-11-10: Merged, deployed and tested live with Grok (your words: "o kdo that")

- **Live on gofarther.dev** since deploy 78: the permission modes, the background commands that outlive the answer, and all the Bash items from the last two days.
- **Tested live in the browser with Grok, recorded (recording 24, five videos).** A new chat on canias7/testingforclaude, with a test environment "Live test 10 Nov" (`CODER_BASH_EDIT_DIFF=1`, `CODER_TOOL_MEMORY_LIMIT=2G`). Everything worked:
  - **Permission modes:**
    - In Accept edits, `npm --version` asked first, with Claude Code's four choices. "Yes, and don't ask again" saved the rule `Bash(npm --version)`, and the next run didn't ask.
    - Ctrl+Shift+M, then 3, switched to Plan. In Plan, `ls -la "$PWD/"` ran without asking (the new `$PWD` reading).
    - The plan card: "Yes, and accept edits" ended Plan, and Coder wrote NOTES.md and saved it to the branch.
    - Writing `.husky/pre-commit` (a protected file) asked, with only Yes and No, as in Claude Code.
    - `cd .husky && rm pre-commit` asked (today's fix). No stopped it.
    - The rules list showed the saved rule, and removing it worked.
  - **Background commands:**
    - A web server started in the background kept running after Coder's answer. It still answered over a minute later.
    - "Run in background" moved a running loop to the background. The Stop button stopped the server, and Coder was told. The loop later finished on its own (exit code 0), and Coder read its output.
  - **The new Bash items:**
    - The effort level reached the command (`GOFARTHER_CODER_EFFORT=high`).
    - The memory cap works on Fly.io. The command ran inside its own memory limit, and a program asking for 3 GB under the 2 GB cap was stopped (exit code 137).
    - The files a command changed showed under its step: Deleted `.husky/pre-commit`, Created `CHANGES.txt`, Updated `NOTES.md`, each with its lines. In Auto, the protected delete still asked first.
    - The 5 GB stop: `yes` running in the background was stopped once its output passed 5 GB. Coder was told, the step said "over 5 GB", and the output file ends with Claude Code's line "Command killed: output file exceeded 5GB" and exit code 137.
    - The safety fix: a fake `nsenter` and `setpriv` placed in the AI's own folder never ran, and the next command worked normally.
  - **`CODER_SHELL_PREFIX`:** a small logging program wrapped every command. Its log held each whole command Coder ran, as Claude Code's docs describe. The variable was removed again afterwards.
- **Not tested live:** the stop when memory runs critically low. It needs the machine starved of memory for 30 minutes, which could take down Coder's own service. Tested on my side only (CD338).
- **Seen during the test, not changed (asking you first):**
  - While a new chat's first message waits for its machine to start (a few minutes at most), the page shows only a greyed send button, with no sign that anything is happening.
  - In the files view, a created file hides the `@@` line, but a deleted file still shows it (`@@ -1 +0,0 @@`).
- **Merged to main** twice: first everything on the branch (the permission modes, the sandbox fix, the Bash items), then the two fixes below.
- **Deploy 77 hung and was cancelled.** It stuck in the safety tests that run as root, which took 9 seconds in deploy 76. They passed on my test machine, but every check since yesterday's sandbox fix had hung the same way on GitHub's machines, with no log.
  - **The cause, in a test (not in Coder):** the test CD301 pauses all processes of user 1001, as Coder does at the end of a job, and since yesterday it also ends the ones it doesn't keep. On Coder's machines user 1001 is the AI's user. On GitHub's machines it is GitHub's own runner, so the test stopped the very job running it.
  - **Fixed:** the test now ends only the sandbox's own processes, and the deploy's safety-test step has a 10-minute limit. A hang now fails fast with a log. On GitHub, the check passes again in 9 seconds.
- **Also fixed before deploying** (found while preparing the live test): in Auto, `cd .husky && rm pre-commit` ran without asking, because Coder's every-mode check for protected files counted `pre-commit` from the folder the command started in. Claude Code never runs a change to a protected file without asking. Now each part of a command is checked from the folder it really runs in, and a file command after a `cd` into a protected folder asks too. Test CD341.

## 2026-11-10: The new browser pieces tried live, and four fixes

Tried on test.gofarther.dev with Grok, recorded. What worked:

- **The Chrome name:** sites now see "Chrome 158" everywhere they can read the name. WhatsApp Web shows its sign-in QR code now (before, it turned the browser away), and Gloopy hands it to you to scan.
- **Settings:** adding, editing and removing rules and sites works ("www." is dropped from a site's name). With a site on Never, Gloopy refused to open it by itself. With a site on Ask first, the card said "Your setting for … says to ask first".
- **A page with hidden orders for AI:** Gloopy ignored them and told you about them.
- **Helpers browsing:** two helpers browsed side by side in their own tabs, and the live view showed "Gloopy", "Helper 1" and "Helper 2" tabs to watch.
- **The monitor:** on and quiet. It never had to pause a run live, because Gloopy stopped by itself each time something was off.
- **Your rules in runs you didn't start:** with the rule "Always allow: submit the order form on httpbin.org", a wake-up Gloopy set for itself (5 minutes is the shortest) came back, filled in a practice order, pressed "Submit order" with no card ("That click is already allowed on this form") and notified you. It took 14 seconds.

Fixed after the test:

1. **Helpers' finished steps now carry their names** in the chat ("“Prices” · Read the page"). Before, only their started steps did.
2. **Switching to a helper's tab shows its picture in under a second** (0.7 seconds, measured live). Before, it could wait up to 6 seconds for the old tab's picture, which could have shown under the wrong name.
3. **The live view is now a real stream.** Measured live, the near-video view showed about 2 pictures a second. The machine had them faster, but every picture was a new request, and gofarther.dev spends about 0.4 seconds on each request before answering (asking Supabase whether you're signed in, and reading storage). Now one request carries the pictures as they come, for up to 25 seconds, so that cost is paid once every 25 seconds instead of for each picture. A still page sends nothing but a tiny "still here" every 5 seconds. While you take over or hand back, the stream pauses, so an old picture can't flip the view back to "Gloopy is using it". Gloopy's latest step shows under the picture at once, even when it didn't change the page. Where a stream can't be had, the view works as before.
   Measured again after the fix, on the same moving page: **6.6 pictures a second** (the most Gloopy's browser is set to send: one every 0.15 seconds), with one request every 25 seconds. Taking over and handing back changed the status line once each, in about half a second, and it never flipped back.
4. **A helper's step shows its name first**, then what it does ("“Rome population” · Searched the web for …"). Before, the name came after the verb ("Searched the web for “Rome population” · …"), which read as if that was what it searched for. Checked live after the fix.

Outside the browser (yours to decide; not changed):

- That 0.4 seconds is spent on every request to gofarther.dev, for every button in Coder and Gloopy, not only the live view. Remembering a checked sign-in for a short while (say 30 seconds) would cut most of it, but it means a session you end elsewhere keeps working here for up to those 30 seconds. That belongs to the sign-in tool.
- An open chat doesn't show a run you didn't start (a wake-up, a schedule, a webhook) until you reload the page. You still get the notification. That belongs to schedules.
- Opening or reloading Gloopy's chat shows the oldest messages, not the newest; you have to scroll down. That belongs to the chat screen.
- A web search Grok makes by itself sometimes shows no search words ("Searched the web for """). That belongs to web search.
- A site on Never is blocked in the browser and when Gloopy reads a page, but Gloopy's command line could still reach it; there only Gloopy's instructions and the monitor keep it away. That belongs to the command-line tool.

Tests: GL110 (the stream: on the machine in a real browser, in the Worker, and on the page); GL13, GL27, GL97, GL107 and GL109 updated (GL109 also: a helper's name first).

## 2026-11-10: The browser, continued (your words: "lets keep working on the browser tool"; you chose: call it Chrome, your rules count, and "all of it")

- **Gloopy's browser calls itself Chrome.** Sites see ordinary Chrome's name for its version, where before they saw "HeadlessChrome" (WhatsApp Web turned it away for that). The name is the same everywhere a site can read it, including a new tab's first visit. Its "controlled by automation" flag stays on: the name changes, but it doesn't hide that it's automated. I first tried Chromium's newer headless mode, which names itself plainly, but here it crashed when restarted on the same profile, and it contacts Google by itself. So I kept the browser Gloopy already uses.
- **Your own "Always allow" rules now count in runs you didn't start** (schedules, wake-ups, webhooks): a step one of your rules covers goes ahead there too, unless the check finds another reason to stop. A setting on "Always allow" alone still waits for you in those runs. So "Always allow next time" on an expired card now does what it says.

- **A Settings screen for Gloopy** (the new "Settings" button next to "Browser" in Gloopy's chat). In one place:
  - **What Gloopy may do on its own:** Ask, Always allow or Never for each of the 12 kinds of step (buying, sending, deleting and so on).
  - **Your rules:** add one in your own words ("When Gloopy wants to…" / "It should…"), edit it, or delete it, as in Grok Bot's and dots' screens.
  - **Sites (new):** your choice for a site and its subdomains, as OpenAI's website permissions do:
    - **Never:** Gloopy doesn't open it, do anything on it, follow a link to it, or read it another way.
    - **Ask first:** it asks before opening it, and before each step there that would change something.
    - **Hand off to me:** those steps are yours to do.
    - **Always allow:** they go ahead unless the check finds another reason to stop (in runs you didn't start too).
  - A card a site setting caused says so ("Your setting for shop.example says to ask first").
  - Changing anything here closes a card that's waiting, as changing a rule already did.

- **A monitor that watches over each run (dots' "safety monitoring").** A second AI call reads the whole run so far: your words, your rules, and each step Gloopy took with the start of its answer. It looks every 4 actions, and at once after anything was refused. Reading doesn't count as an action. If Gloopy seems to be getting around a safeguard (trying another way after a no), doing what you didn't ask, or following instructions from a page or a file, the run pauses. You see a yellow "Gloopy paused this task" note with why (and get a push), and Gloopy is told not to carry on unless you say so. It looks at most 12 times a run. It's on by default and has a switch in Settings ("Watch over each run"). It uses a little more Grok: each look is one short call at low effort.

- **The live view is near-video.** Before, it fetched a new picture every 0.8 seconds. Now Chromium sends a frame each time the page changes (at most about 6 a second), and the view asks for "the next change" and gets it as soon as it happens. A still page costs one answer every 6 seconds. Chromium only sends frames while someone is watching, and stops 15 seconds after.

- **Several browsers at once: Gloopy's helpers browse too.** When Gloopy splits a job between helpers, each helper now gets its own tab in Gloopy's browser, and the tabs work side by side. They share your sign-ins, and a link's new tab stays with the helper that opened it. Helpers only look things up there. A step that would change something, wait for your OK, or be yours to do is refused for a helper, whatever your settings say. The helper says so in its report and Gloopy does it itself, with a card if needed. The safety check judges a helper's steps by your own words, never by the task Gloopy wrote for it. The tabs close when the helpers are done. In the live view, a row of tabs ("Gloopy", "Helper 1"…) lets you watch a helper's tab; only Gloopy's own page can be taken over.

Tests GL104 (the browser's name, in a real browser), GL105 (sites, end to end), GL106 (the monitor), GL107 (near-video, in a real browser), GL108 (helpers' tabs, in a real browser) and GL109 (helpers with a browser, end to end); the hold test, GL27 and GL83 updated.

## 2026-11-10: The whole browser tried live on the test copy (your word: "then test the entire browser tool")

Tried on test.gofarther.dev with Grok, recorded (three videos: 50, 15 and 3 minutes): every part of the browser, Gloopy's side and yours. The test copy's settings are back as they were (no rules, everything Always allow).

**Gloopy's own steps, all working:**
- A form (httpbin's practice pizza order): opening it, typing, a choice, ticks, a time, a note. With an "Ask first" rule for forms there, only Submit asked, on a card listing what the form sends; after Allow it went, and Gloopy read back the result.
- Typing with Enter, scrolling, the End key, Back, and a screenshot sent to you as a file.
- An upload with its own button, in one step. A download by clicking a link, kept as "dummy (2).pdf" with the first copy untouched.
- The page's pop-ups: a message closed with OK; "Are you sure?" answered OK because you asked; a box wanting typed text cancelled. The browser shows your time zone (America/New_York on the test computer).
- A "Never" rule for example.org: Gloopy refused by itself, before the check had to.
- A CAPTCHA and a QR code (Telegram) handed to you with clear steps. "Not now" and "Done, hand it back" both worked, and Gloopy never tried to get around either.
- Cards: Allow, Not now, and Always allow (it saved "Click the button “Submit order” on httpbin.org").

**Your side, all working:**
- The live view marks where Gloopy acts and says its last step.
- Stop and take over in the middle of a task.
- The address box, Back, Forward and Reload.
- A file from your device when the page asks for one.
- Typing and keys.
- Teach Gloopy: it wrote down your steps (a password you typed was not kept) and saved a how-to. Asked later, it did the task that way.
- Mark a part: drag over it, write your note, and Gloopy answers about that part.
- On a phone-sized screen too.

**Found and fixed (each tried again live after the fix):**
- **The live view stayed paused when Gloopy started working.** It pauses after 2 minutes of only watching, which is meant to happen. But when you then sent a message, it said "Gloopy is using it" over an old picture (or "asleep"), without Gloopy's steps, until you pressed Refresh. Now a turn that starts wakes it, and while Gloopy's computer wakes it says so.
- **The card's form list doubled colons** ("Customer name:: Test Owner"), because the page's own label ends with one. Now it reads "Customer name: Test Owner".
- **While a step ran, the chat showed the element's number** ("Typing into f2e23"). Now it says "Typing" or "Clicking", and once done, the step's own words as before ("Typed “Margherita pizza” into “Search Wikipedia”").
- **"Do only this: … when you're in.."**: a handoff's task that ends in a full stop got a second one in the live view.
- **Ticking a box in a form was asked about as sending the form.** With an "Ask first before submitting any form on httpbin.org" rule, Gloopy ticking "Bacon" brought up a card saying it "would submit the pizza form", listing the form under "What it sends". The check was told "Click “Bacon” (in a form that sends to …)" with everything the form held, and didn't know Bacon was a checkbox. Now the step says what the element is ("Click the checkbox “Bacon”"), and what a form holds goes to the check and the card only for a step that can send it: a button, Enter, or an upload's own button.

- **Opening a page was asked about as sending a form.** With your rules on, an open is checked (new this round). But the check was handed the field that had the focus on the page Gloopy was leaving (the pizza form), so "open the-internet.herokuapp.com" came up as "would submit the httpbin form", listing that form and naming the wrong site. Now opening a page or going back is checked as itself, and the card names where it goes.
- **Your Reload could send a form again.** On a page a form sent (an order's thank-you page), Reload in the live view sent the form again without asking: tried here, it placed a second order. A normal browser asks "Confirm Form Resubmission" first. Now such a page is opened again at its address instead, which never re-sends anything; ordinary pages reload as before.
- **A marked part brought text from outside it.** Marking Wikipedia's info box gave Gloopy the article's first paragraph too, because that paragraph flows around the box and its frame runs underneath. Gloopy's answer mixed in facts that weren't in the box. Now a mark gives only the words that show inside it (not hidden under a pop-up), and every link or button in it, where before small ones could be missed.
- **On a short window the live view cut off its own "Hand it back" button** (and "Teach Gloopy") once you took control. Now the picture leaves room for them, and the panel scrolls rather than cut anything off.
- **A long step line pushed the chat sideways** (a handoff's whole task on one line). Now it ends in "…", and shows whole when you hover over it.
- **On a phone, with control, the line above "Teach Gloopy" and "Hand it back" stood one word to a line.** Now it takes the whole width and the buttons go under it.
- **"Clicked f10e11":** checkboxes with no label of their own (their words just beside them) were named by an internal number. Now they take the words beside them, and anything still nameless is said by its kind ("Clicked the checkbox").

**Outside the browser (not fixed; your call):**
- After a long chat is summarised, Gloopy re-read two old text files "again, after the summary" before answering about a pizza order. That costs time, and the files had nothing to do with the order.

**Your call:**
1. **Sites that refuse our browser.** WhatsApp Web said it only works with Google Chrome 100+, because our browser tells sites it is "HeadlessChrome". It could present itself as ordinary Chrome, as a person's browser does. Gloopy itself never gets around a refusal; this is only about what its browser says it is.
2. **Still open from the docs check:** "Always allow next time" in runs you didn't start.

Tests GL96 to GL103 are new; GL13 was updated for the hover text.

## 2026-11-10: The browser's missing pieces, added (your word: "if we missing stuff in the browser tool add it and then test the entire browser tool")

From the second check against Grok Bot's and dots' docs:

1. **The check and the card see what a form will send.** Before a click that sends a form (an email, a message, an order), the check reads what's filled in: who it goes to and what it says. A recipient or text you didn't ask for is a reason to ask. Your card shows it too, under "What it sends". Never passwords or card numbers. This works for ordinary forms and for pop-up boxes like a web mail's compose window. (dots checks "who will receive it and what the message contains"; Grok Bot's card shows the action's inputs.)
2. **Your rules apply to opening a site.** Before, a rule like "never open shady.example" couldn't stop Gloopy just opening it, since opening wasn't checked. Now an open is checked when you have any rules. With no rules there's no extra cost.
3. **QR codes go to you**, like CAPTCHAs and passkeys.
4. **The live view shows where Gloopy acts.** An orange box marks what it just clicked or typed into, and the line under the picture says its last step ("Gloopy: Clicked “Send”"). (Grok Bot: "watch clicks, typing, navigation".)
5. **Taking over:**
   - **Stop and take over:** one press while Gloopy works stops it and gives you the browser.
   - **Back, Forward, Reload and "Go to an address"**, as in a browser of your own. Keys typed on your keyboard already worked (Escape, arrows, shortcuts); my last report wrongly said they didn't.
   - **A file from your device:** when you click a page's file field, the live view asks you for a file and puts it into the page (at most 5 MB).
6. **Mark a part of the page (dots' annotations).** In the live view, press **Mark a part**, drag over what you mean, write your note and **Send to Gloopy**. Gloopy gets your note plus what that part of the page shows. It's told those words are the site's, not yours.
7. **Teach Gloopy a task (Grok Bot's "Teach a task").** While you have control, press **Teach Gloopy**, do the task once, press **Done teaching** and name it. Gloopy gets your steps (what you clicked, what you typed and where, page by page) and writes them down in its notes as a how-to. Passwords and card details you type are never written down. At most 10 minutes or 100 steps, as Grok Bot's.
8. **Big downloads no longer silently stop your work folder's copy.** This is outside the browser, but downloads made it likely. Over 25 MB, the copy is still made, without the biggest files, and Gloopy is told once which ones were left out.

**Found and fixed while testing:**
- **A click on something covered said "the page changed since your last look"**, so Gloopy would look again and try the same thing. Now it says something is in front of it (a pop-up, a cookie banner, a menu) and to close or scroll past it. An element number that's really gone now fails at once instead of after 8 seconds.
- **A page asking Gloopy for a file could block later uploads.** If Gloopy clicked a file field by mistake, an invisible file box stayed open in the browser. Now every such request is caught: Gloopy is told to use upload, and your own click gets the file prompt.
- **Notes the app adds to your message counted as your words for the check.** A download's file name, chosen by the site, could end up there. Now the check reads only what you typed.

**Not done (bigger, or your call):** routing through your own computer, a full desktop with "computer use", several browsers at once, fixed outgoing addresses (they cost money), a monitor over a whole run, codes by email, 1Password and hardware keys. Still waiting for your choice: "Always allow next time" in runs you didn't start (item 2 of the check).

Tests GL90 to GL95 are new. Six older tests were updated for the new buttons, the live view's last step and the new inputs.

## 2026-11-10: The browser checked against the docs again (your word: "do another check on the browser tool against the docs")

Nothing changed in the code. This is the check and what it found.

- **What I read:** both apps' docs again, fetched today. No new pages since this morning. The changed sections are about shopping cards, phone calls, the phone app and usage, not the browser. I also read pages missing from the first check: Cursor's copy of the Grok Bot docs (14 pages), its help center (25 pages) and dots' security page. All quotes were checked against the pages.
- **The 7 fixes close the gaps they were for.** Their docs say nothing about pop-ups, tabs, download or upload sizes, or the browser's time zone; ours now covers those.
- **Where ours is stricter than both:** the browser is walled off from Gloopy's own commands (both apps' docs say code on their computer can reach browser sessions); a fake-site check runs before the sign-in card; every step that could change something is checked (dots: browser coverage "remains under review"); the copy of the sign-ins is sealed.
- **Found on our side:**
  1. The check and the card don't see what a form will send. dots checks "who will receive it and what the message contains" before sending, and Grok Bot's card shows the action's inputs. Ours sees only the button and where the form goes.
  2. "Always allow next time" on an expired card from a run you didn't start can't work for buying, booking, sending, posting, sign-ups, deleting, account changes or sharing. Those always wait in such runs, yet the card says "next time Gloopy goes ahead". Also, my note from the safety work said "Grok Bot does the same". Its docs hold back only email in such runs (as a draft), and leave the rest to its review and your rules. dots lets you approve an action in advance for later runs. Your call which way.
  3. Gloopy's work folder is copied for a new computer only up to 25 MB packed. Over that, no new copy is made and nobody is told. Downloads (up to 25 MB each), screenshots and your attachments all go in it.
  4. Small: Grok Bot also hands you QR codes; Gloopy's list doesn't name them.
- **Differences in watching and taking over (you direct the design):** theirs streams the whole screen and shows clicks and typing; ours shows a picture of the page every 0.8 s. Their take-over is the whole mouse and keyboard; ours has no address box, no other keys, no file picking from your device, and can't start while Gloopy works. Both apps have a screen to see, edit and delete your rules; ours has none.
- **Bigger, both apps:** routing through your own computer, a full desktop with "computer use", several browsers at once. Grok Bot only: fixed outgoing addresses a site can allowlist. dots only: a monitor that can pause a whole run. Still waiting from the first check: Teach a task, codes by email, 1Password, hardware keys, per-site permissions, notes on a page.
- **Outside the browser, for later tools:** saved logins (dots always asks; Grok Bot uses them first; ours is a setting), passwords made for sign-ups, importing logins, wallets and the new order card (pay), messaging Gloopy while it works (chat), and buttons to recover or reset the computer.

## 2026-11-10: Gloopy's browser: the 7 fixes from Grok Bot's and dots' docs (your word: "yes go ahead")

Tool by tool, the first tool is the browser. I compared it against everything Grok Bot's and dots' docs say about their browsers, and you said yes to the 7 small fixes:

1. **Screenshots as files.** Gloopy can save a picture of a page (what's on screen, or the whole page) in its work folder, named after the site and the time. It can then send it to you as proof. Grok Bot's docs ask for "screenshots with the relevant state visible, timestamps". Card fields stay covered in the picture, as in Gloopy's own view.
2. **Downloads.** What a page downloads goes into `files/` in Gloopy's work folder, at most 25 MB. A bigger one is stopped and Gloopy is told. A download from a step you OK'd on a card is put there before Gloopy's next turn. Opening a file's address directly (a PDF link, say) downloads it too. While getting ready for the live test, I found that this step failed with "Download is starting" even though the file came. It now says the file was downloaded.
3. **Uploads.** Gloopy can give a site a file from its work folder (at most 5 MB, like a file it sends you). Each upload is checked first as sharing your things. With "Share your details" on Ask first, you get a card: "Upload the file “cv.pdf” with “Your CV” and click “Send”". The file is copied into the browser's own folder when it's checked, so what you OK is exactly what goes. **Found in the live test:** choosing the file and pressing the page's Upload button were two steps, so one upload took two OKs. Now the upload can include the button that sends it, so it's one step and one OK, the same way typing and pressing Enter already is.
4. **No asking twice.** Gloopy no longer asks in the chat before a step the check covers (browser steps, requests with a saved key, schedules, webhooks). The card is the question. This was the "asked twice" seen in the live test.
5. **No working around a site's check.** When a site blocks Gloopy, shows a CAPTCHA, signs it out or asks to verify again, Gloopy stops and lets you know (handoff or the sign-in card). In a run you didn't start, it notifies you too. It never tries another way in. That's what Grok Bot's docs say to do.
6. **"Are you sure?" pop-ups.** Before, every pop-up was closed with Cancel, so things like "Delete this item?" could never go through. Now a message is closed with OK. "Are you sure?" and "Leave this page?" are still answered Cancel, and Gloopy is told what the page asked. If you want it done, Gloopy repeats the step with "answer OK", and that step is checked first, like a click ("Click the button “Delete”, answering OK if the page asks to confirm"). When you have taken over the browser, your own click's "Are you sure?" is answered OK. It was your click, and the live view can't show the pop-up.
7. **Your time zone in the browser.** Pages now see your device's time zone (a booking site's times, "today"), not the computer's (UTC). If your time zone changes, the browser restarts with the new one at the start of Gloopy's next job, and stays signed in.

Tests GL85 to GL89 are new. GL89 runs everything end to end with a real browser: your time zone, an upload you OK'd (the site got the CV), a download from a step you OK'd, a screenshot, and both files read in Gloopy's folder.

**Tried live on test.gofarther.dev with Grok (recorded):**
- **Time zone:** webbrowsertools.com saw America/New_York (5:37 AM EST), though Gloopy's computer runs on UTC.
- **"Are you sure?":** on the-internet.herokuapp.com, Gloopy said the page asked "I am a JS Confirm" and it was answered Cancel ("You clicked: Cancel"). Asked to answer OK, it did ("You clicked: Ok").
- **Screenshot:** "Took a screenshot of the whole page", then sent as a file card (js-confirm-ok.png, 37 KB). The preview showed the real page.
- **Download:** Wikipedia's "Download as PDF" button. The browser downloaded Example.com.pdf (234,853 bytes) into `files/`, and Gloopy read it. (Given a PDF's address alone, Gloopy fetched it with a command instead, which is fine.)
- **Upload, no asking twice:** with "Share your details" on Ask first, Gloopy didn't ask in the chat. The card asked once. After the fix above it was one card for choosing the file and pressing Upload, and the site said "File Uploaded!".
- **A CAPTCHA:** at Google's reCAPTCHA demo, Gloopy stopped and handed the step to you ("Tick “I'm not a robot”, then press Submit"). After **Not now** it said it "didn't try to get around it".
- Afterwards, the test copy's settings went back to the testing defaults. The test files Gloopy made or downloaded stay in its folder on the test copy.
- Small thing noticed: Gloopy gave the screenshot's time in UTC ("10:39 UTC"), not your time. It's easy to change if you want.

Still waiting for your choice (the bigger items from the report): per-site permissions, notes on a page, "Teach a task", codes by email, routing through your own computer, hardware keys, and connected apps.

## 2026-11-10: Testing Gloopy live on the test copy: three things found and fixed

On test.gofarther.dev, signed in as the test account, with Grok. Recorded (the video comes with the results).

**Worked:**
- Gloopy used the time zone of the device ("It's 2:13 AM … America/New_York").
- A weekday schedule was checked and kept, in that time zone.
- `/schedules` showed the task, with Run now, Pause, Edit and Delete.
- Run now showed "Running", then "Succeeded".
- Edit started "Edit your schedule …" in the box, and the change was kept.
- Your "Ask first" rule held: Gloopy didn't follow the link and asked you first.
- Stop ended the job, and the chat showed **Resume**. Resume carried the job on from where it stopped (four news outlets compared).
- The red dot showed on Gloopy's tab while it waited for your answer, from the Coder tab too. It went away once you answered.
- A webhook was checked and set up, with its address on the test copy.
- Contact details were kept in Gloopy's notes, and Gloopy said so.
- Changing a setting closed an open schedule card: "Expired: your settings for Gloopy's checks changed. Nothing was done." Gloopy told you on its own next time that the reminder was never set.
- Delete asked first, and the schedule's past runs stayed in the history.
- Tables in answers showed as tables (the weather in five cities).
- **After the browser fix was deployed:**
  - Gloopy's browser opened example.com on its Fly.io computer.
  - Your "Ask first" rule raised the card "One of your rules says to ask first", with **Not now** and **Allow**.
  - After **Not now**, Gloopy said "I won't try another way".
  - Gloopy filled in and submitted a practice order form (httpbin.org, which only echoes it back).
  - The schedules card said "Succeeded" by itself after Run now.
- **Not seen live:** "Always allow next time" on an expired card. Even with "Buy or pay" on Ask first, the check let the practice order through, rightly, since nothing is bought. The automated tests cover it.
- **For you to decide: asked twice.** With an "Ask first" rule, Gloopy asked in the chat ("Click the Learn more link?"), and then the check's card asked again for the same click. The card even said "You already said yes to this click". Grok Bot only asks on the card. My suggestion: Gloopy leaves steps the check covers to the card, and doesn't ask about them in the chat first.
- Cleaned up afterwards: the test schedules and the test webhook are gone, and the test copy's settings are back to the testing defaults.

**Found and fixed:**
- **Gloopy's browser didn't start on its Fly.io computer.** Gloopy said "the browser isn't available". Chromium was there, but Playwright (which runs the browser) wasn't told where the image keeps it. It's only told in my own sandbox, so every test passed here. Gloopy's browser had never run on a real Fly.io computer before (it isn't on `main`). Its code now points Playwright there itself.
- **The schedules card said "ran" after a run ended** until you typed `/schedules` again. It now asks again when a job ends and shows "Succeeded" by itself.
- **In Gloopy's tab, a dropped connection said "Coder could not be reached".** It now names Gloopy.
- **A change of time alone failed once** ("make it 8:00 AM instead"). Gloopy's first try gave only the new time, and the tool wanted the whole "when"; it fixed itself on the second try. Now a new time or new days alone keep the rest ("every weekday").

Test GL84 is new.

## 2026-11-10: A test copy at test.gofarther.dev (your word: "ok yea lets do that")

You wanted to test this branch live "without touching the other branches or merging", and without it interfering with the main product.

- **Why not just deploy the branch to gofarther.dev:** this branch is 68 commits behind `main` (today's Coder work from the other session isn't in it). Putting it on gofarther.dev would take that work off the live site until `main` is deployed again, and each deploy would undo the other's.
- **The deploy button now has a "target" choice (on this branch only):**
  - **live:** gofarther.dev, as before. It now goes only from `main`, so a branch can't replace the live site by mistake.
  - **test:** the branch picked goes to its own Worker at **test.gofarther.dev**.
- **The test copy is separate from the main product:**
  - its own storage (chats, files, saved logins);
  - its own Fly.io computers;
  - its own deploy queue, so it never waits on or holds up a live deploy.
  - Its keys are put on the test copy only.
  - The live Worker, its keys and its data are never touched. Its settings are made from the live ones by `coder/test-copy.mjs`, which refuses to make settings that share anything of the live Worker's own.
- **What it shares:** your accounts (same sign-in), the Grok key (test runs cost from the same xAI account), and the same Cloudflare and Fly.io bills. Signing in or out there doesn't sign you out of gofarther.dev.
- **GitHub isn't connected there** (its address isn't in the GitHub App). Gloopy doesn't use GitHub.
- When we're done testing, I can delete the test copy with your word.
- Tests: TC1 to TC3 are new.

## 2026-11-10: Gloopy checked against Grok Bot's and dots' docs again (your word: "Go against the docs again")

The small fixes that clearly match the docs are done. The bigger differences are listed at the end for you to decide.

- **A "no" sticks.** After you press Deny on a card, Gloopy won't try that step again, or ask about it again, until you send your own next message. (Grok Bot's Deny works this way.)
- **The check can now block a step.** It blocks a step that a web page, an email or a file told Gloopy to do (not you), or one that would send your passwords, keys or card details somewhere. Nothing on a card can let it go. When the check isn't sure, it asks you instead.
- **Two new kinds of rule, from dots:**
  - **"Hand off to me":** Gloopy leaves that step to you.
  - **"Only when I ask":** Gloopy does it only when your own message asks for that very thing.
  - When several rules match, this order wins: Never, Hand off to me, Ask first, Only when I ask, Always allow.
- **An "Always allow" rule now lets a step go only when nothing else is a reason to stop**, as Grok Bot's does. It no longer overrides the check.
- **Cards say what a step does** in a red line: "This spends money.", "This reaches other people.", "This can't be undone.", "This changes sign-in or security settings." or "This shares your details outside this chat."
- **A card that one of your own "Ask first" rules asked for** says so, with **Not now** and **Allow** (no Always allow), as Grok Bot's does.
- **Always allow now says where it went:** "(saved to your rules)".
- **An expired card can still become a rule.** It shows **Always allow next time** (Grok Bot's).
- **Changing Gloopy's permissions or rules closes an open approval card.** The card is marked Expired and nothing is done. A request held for it is let go, and Gloopy is told.
- **New schedules and webhooks are checked too, even on Always allow.** One you didn't ask for gets a card. One that a page or an email asked for isn't set up. (Grok Bot checks changes to routines and triggers.) This costs one small Grok call per new repeating schedule or webhook.
- **A request Gloopy can't read in full always asks you first**, even when allowed. That covers files or data that isn't text, and anything longer than the check reads. (Grok Bot does the same with attachments it can't read.)
- **What a web page shows is marked for Gloopy** as the site's words, never instructions.
- **Your time zone comes from your device.** Gloopy uses it for schedules unless you name another (Grok Bot's auto-detect).
- **Contact details:** when you give Gloopy your name, address, phone or email for shipping or billing, it keeps them in its notes under "Contact details" and tells you. You can ask it to forget them.
- **20 files with one message** (was 10), as Grok Bot allows.
- **The schedules card (`/schedules`):**
  - each schedule shows its task;
  - **Edit** puts "Edit your schedule “name”: " in the box for you to finish;
  - **Delete** asks first;
  - recent runs now say **Succeeded**, **Failed** (and why), **Waiting for you** or **Running** (Grok Bot's run history).
- **Resume after Stop** (dots' Pause and Resume): a **Resume** button next to "Stopped." asks Gloopy to carry on.
- **A red dot on Gloopy's tab** while it waits for your answer, whichever tab you're on (Grok Bot's "Needs attention").
- **A correction to my first check:** Grok Bot's Auto-review *can* be turned off (it's on by default). dots has no off switch. Gloopy's check stays always on.
- Tests: GL79 to GL83 are new, and 15 older tests were updated for these deliberate changes. All 338 pass, 2 skipped as before. Not merged, not deployed, not tried live with Grok.

**Bigger differences, for you to decide** (not done):

- **Steering while Gloopy works:** both apps take a new message mid-job; Gloopy says "still working".
- **An on/off switch for the check** (Grok Bot has one).
- **Checking every command too**, not only browser steps, keyed requests, schedules and webhooks (Grok Bot checks shell commands, app calls and more).
- **Standing permission for a recurring task.** dots lets an approved routine send what it names; Grok Bot always waits. Gloopy follows Grok Bot.
- **Reset or Recover buttons** for Gloopy's computer, and a low-disk notice.
- **Making strong passwords for new sign-ups**, plus a vault for contact details and password hints, and importing a CSV of logins.
- **dots' proactive research** (it looks into things for you without being asked).
- **Connected apps, Gloopy's own email address, images and video, and using your own computers** (dots now allows several).
- **Bigger documents** (Grok Bot allows 250 MB; Gloopy 25 MB).
- **Pausing one webhook** from the schedules card.

## 2026-11-10: Gloopy keeps its computer, signs out, previews files; tables in answers (your word: "do all of that"; part 4 of 4)

- **Gloopy's work folder and browser sign-ins survive a new computer.** Before, an unused Gloopy computer was deleted with its disk after 30 days, losing its files and sign-ins (and the backup machine has no kept disk at all).
  - Now, after each job, Gloopy's computer sends Coder a copy: its work folder (up to 25 MB packed, without caches and installed packages) and its browser's sign-ins. The sign-ins are sealed, like your saved passwords.
  - Only what changed is sent.
  - On a new computer, both come back before Gloopy starts, and the chat says so.
- **Signing Gloopy out of a site.** Type **`/signins`** to see where Gloopy is signed in (and how), with a **Sign out** button for each site and **Forget** for each saved login. Or type `/signout shop.example` for any site.
  - Signing out removes that site's cookies and stored data from Gloopy's browser and from Coder's copy, so a new computer won't sign it back in. Gloopy is told.
  - **Found and fixed while testing:** one of Chromium's "clear this site" calls, when given an address it couldn't read, wiped every site's cookies. Sign-out no longer uses it for cookies. A test (GL76) now checks that other sites stay signed in.
- **Preview for PDFs and pictures.** Files Gloopy makes have a **Preview** button next to Download. It opens the file over the chat (Escape closes it). The preview address is signed and lasts 10 minutes. Files are always shown as what they are, never as a web page of the site. Other kinds are only downloaded.
- **Tables in answers.** When Gloopy (or Coder) answers with a table, it now shows as a table instead of lines of `|` marks. Wide ones scroll sideways on a phone.
- **The welcome text is true now:** "I never see your passwords or card numbers, and when I work on my own, I ask before I send, buy or delete anything."
- Tests: GL75 to GL78 are new (GL75 and GL76 use a real machine and a real Chromium browser). All 333 pass, 2 skipped as before. Not merged, not deployed, not tried live with Grok.

## 2026-11-10: Pause, edit and Run now for Gloopy's schedules, with a history (your word: "do all of that"; part 3 of 4)

- **Type `/schedules` in Gloopy's chat** to see a card with every schedule: when it runs, its next run, and buttons **Run now** and **Pause** / **Resume**. It also shows the last runs (ran, test run, or skipped and why). No Grok call.
- **`/pause` pauses all of Gloopy's background work** (schedules, wake-ups and webhook calls); **`/resume`** starts it again. You can still chat with Gloopy while it's paused.
  - Anything that came due while paused is skipped, not run late. You get one line listing what was skipped.
  - A webhook call while paused gets "Gloopy is paused" back, and it goes in the history.
- **Run now** tries a schedule straight away, the way it would really run. Anything that would send or buy still waits for your OK. Its normal times don't change. (Grok Bot has the same.)
- **Changing a schedule:** ask Gloopy ("make the morning news 7:30 on weekdays"). A change follows your setting for new schedules: kept at once on Always allow, a card on Ask. Gloopy can also pause or resume one when you ask.
- The routes for a full schedules screen (pause, resume, edit, run, remove, history) are ready for when you design it.
- Also fixed: a webhook call no longer starts a run over a card that's still waiting for you; it waits its turn, as schedules do.
- Tests: GL72 to GL74 are new. All 329 pass, 2 skipped as before. Not merged, not deployed, not tried live with Grok.

## 2026-11-10: Gloopy's sign-in card, as dots' is (your word: "do all of that"; part 2 of 4)

- **"Use your saved login" on the card.** When your setting for saved logins is Ask (as dots always asks), the sign-in card shows a button with the saved username. One press signs in with it; nothing to retype.
  - Always allow: used with no card, as before. Never: not offered.
- **A box for one-time codes.** When a site sends you a code (text message, email or an app), Gloopy asks for it on a card. You type it there and it goes straight into the page. Gloopy never sees it.
  - Codes split into one box per digit work too.
  - The code is hidden from what Gloopy reads, even if the site shows it again after a wrong try.
  - Before, Gloopy had to hand you its whole browser just to type a code.
- **"Take over" on the sign-in card.** Opens Gloopy's browser so you can sign in yourself (for single sign-on, passkeys, anything odd). "Done, hand it back" tells Gloopy where the page is.
- **A check for fake sign-in pages.** Before the card shows, one small Grok call looks at the page's address and where the form sends what you type. A look-alike address, a free hosting site or a bare IP address gets a red warning on the card. You still decide.
  - A page on plain http:// always gets the warning.
  - Saved logins skip this check: they're only ever typed on the exact site they were saved for.
- Small fix: the three buttons fit on a phone.
- Tests: GL69 to GL71 are new (GL71 types codes into a real Chromium browser). All 326 pass, 2 skipped as before. Not merged, not deployed, not tried live with Grok.

## 2026-11-10: Gloopy's safety, as Grok Bot and dots do it (your word: "do all of that"; part 1 of 4)

- **The check runs all the time now.** Before, it was skipped while everything was Always allow. Now every click, choice or submit in Gloopy's browser is checked first, as both apps do. That costs one small Grok call per such step.
  - While testing, everything is still Always allow, so steps you allow still go ahead with no card.
  - A step only you may do is always yours, whatever the settings or rules: changing a password or security settings, closing your account, card details, CAPTCHAs.
  - When the check can't tell what a step does, it asks you.
- **Gloopy's commands are checked when they use your saved keys.** Before, a command could send an email through your saved Mailgun key (for example) even with Send set to Ask or Never.
  - The check happens where the key is added (on Coder's server side), so no command can get around it. Reading (GET) isn't checked.
  - Anything else is checked like a browser step. If it should ask you, the request is held and not sent. You get a card showing exactly what it would send. Allow sends that same request; Deny drops it.
  - The same request isn't checked twice in a job, and the check looks at most 30 requests per job.
  - Commands that don't use a saved key can't act as you, so they aren't checked.
- **Runs you didn't start never act on their own.** In a scheduled run, a wake-up or a webhook's run, anything that would buy, book, send, post, sign up, delete, change an account or share your details waits for your OK, even on Always allow. Grok Bot does the same.
  - Gloopy is told to get it ready first (the message drafted, the form filled in), so you only press Allow.
- **Cards from those runs wait 30 minutes**, as Grok Bot's do. The card says "Waits for you until 9:30" and the phone notification says "answer within 30 min". Then it's marked "Expired: nothing was done", and Gloopy hears it wasn't answered.
  - A card from your own message never expires.
  - A scheduled run waits up to 30 minutes for an open card. After that, the card expires and the run goes ahead.
- **After testing:** one switch (TESTING in gloopy-permissions.mjs) turns the risky kinds back to Ask first: buy, book, send, post, sign up, delete, account, share, saved logins, schedules and webhooks. Wake-ups stay allowed. It's ready but not on yet.
- Small fix: a long web address in a card's title now wraps on a phone instead of running off the card.
- Tests: GL64 to GL68 are new; older tests that expected no check while testing were updated. All 323 pass, 2 skipped as before. Not merged, not deployed, not tried live with Grok (you said no testing yet).

## 2026-11-10: Gloopy checked against Grok Bot's and dots' docs (your word: "double check it against the docs of dots and grok bot")

- **How it was checked:** every part of Gloopy was compared, item by item, with Grok Bot's 33 doc pages and dots' pages (plus the ChatGPT pages dots relies on), quoting the docs.
- **What matches both:** its own cloud computer that sleeps, a browser that stays signed in, watching live and taking over, private sign-in and card forms the AI never sees, sealed API keys, Allow once / Always allow / Deny cards, rules in your own words, schedules and wake-ups, helpers, pages, files as cards, Stop that undoes nothing, and "only your messages are instructions".
- **Small mistakes, fixed now:**
  - Custom rules can be up to 1,000 characters, as Grok Bot's are (the settings route allowed only 300).
  - When "Always allow" removes your oldest rule to make room, it now says which one, as Grok Bot does.
  - Your page now lists Gloopy's API keys (site and name, never the key), so your settings screen can show and remove them.
  - Gloopy was told risky steps always wait for a card, which isn't true while everything is Always allow. It's now told the truth: its permissions decide.
  - Gloopy must never ask for a one-time code in the chat; it uses handoff, as both docs say.
- **Bigger differences, which need your decision (in the chat):**
  - Both run their safety check all the time; Gloopy skips it while everything is Always allow.
  - Gloopy's commands (and calls to APIs with a saved key) aren't checked at all.
  - dots asks before using a saved login.
  - Grok Bot never sends from background work without you; schedules and webhook runs can.
  - Cards from background work don't expire (Grok Bot: 30 minutes).
  - Not built yet: a sign-in card with a code box and "Take over to sign in"; pause and edit for schedules; a pause for Gloopy itself; sign-in review against fake sites; work files kept when the machine is replaced.
  - The welcome screen says "I always ask before I send, buy or delete anything", which isn't true while testing.
- Tests: GL63 is new. All 318 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: The rest of the Bash docs, and today's Claude Code release (your question: "anything else from the batch docs ?")

- I went through Claude Code's Bash docs again (fresh copies from today), its settings and variables, and Claude Code 2.1.321, released today. Four things were left. All four are done now:
  - **Paths written from `$PWD`** (new in today's Claude Code). In Accept edits and Plan, `grep -r foo "$PWD/src"` used to ask, while the same command with the folder typed out didn't. Now it's read as that folder.
  - **Background commands stop when memory runs critically low while the chat is idle**, as in Claude Code. This happens only after 30 minutes with no job running, and only while the machine is really short of memory (under 10% free and under 4 GB). Coder is told why, and not to restart the command on its own. `CODER_DISABLE_BG_SHELL_PRESSURE_REAP=1` in the environment's variables turns it off.
  - **`CODER_SHELL_PREFIX`** (Claude Code's `CLAUDE_CODE_SHELL_PREFIX`): a program of yours that wraps every command, for logging or auditing. It gets the whole command and runs it.
  - **The effort level in each command's environment** as `GOFARTHER_CODER_EFFORT` (Claude Code's `CLAUDE_EFFORT`).
- **A gap in the permission modes, found and fixed while doing this.** In Accept edits, `cd .husky && rm pre-commit` ran without asking, though it deletes a protected file. (`rm .husky/pre-commit` did ask.) Now each part of a command is checked from the folder it really runs in, so it asks. Claude Code fixed the same kind of bug today. The permission modes aren't live yet, so this never reached gofarther.dev.
- **Not copied, on purpose:**
  - Choosing zsh instead of bash (`CLAUDE_CODE_SHELL`). Coder's machine runs bash.
  - Removing keys from commands' environments (`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`). Coder's commands already get a bare environment; only your own variables reach them.
  - Switching off the check of `bash -c '…'` scripts for dangerous removals (`CLAUDE_CODE_DISABLE_INLINE_SHELL_RM_PROMPT`). It turns off a safety check.
  - Items only for Windows, PowerShell, macOS or Claude Code's desktop sessions.
- **Different on purpose (your call):** background commands still stop after 2 hours at most. Claude Code lets a variable raise that. Coder keeps the cap because the machine stays awake on your bill while one runs.
- **Still to come, separate from Bash:** hooks (Claude Code's own scripts that run around each tool), the Monitor tool, and Auto mode's second AI checker (needs your OK on cost).
- **Tests:** CD336 to CD340 (5 new).
- **Not live yet:** it goes in with the next merge.

## 2026-11-09: The last three Bash items from Claude Code's docs (your word: "Yes do that i thought we did that")

- **1. Background commands stop at 5 GB of output, like Claude Code's.** Before, only a command still on screen was stopped at 5 GB; one in the background could fill the disk. Now it is stopped too. Its output file ends with Claude Code's own line, "Command killed: output file exceeded 5GB", then its exit code (137). Coder is told why, and the step shows "over 5 GB". The setup script is covered now as well (it had slipped past the check).
- **2. The files a command changed, under its step, like Claude Code's.** For each command, you see "Updated src/cart.js +1 −1", "Created CHANGELOG.md +5" or "Deleted cart/index.js −1", with the changed lines (the same view as under a write or edit). Up to 5 files with their lines; any others are listed by name.
  - It is off unless you turn it on, as in Claude Code: add `CODER_BASH_EDIT_DIFF=1` to the environment's variables (Claude Code's name is `CLAUDE_CODE_BASH_EDIT_DIFF`). `0` turns it off. Claude Code turns it on by itself only when it makes Claude edit files with commands, which Coder never does (Coder has its own edit and write tools).
  - Like Claude Code: no list for a command that only reads, for one in the background, or for a git command that moves the files (checkout, switch, stash, pull, merge, rebase, reset, restore, clean, cherry-pick, revert). Files git ignores are not listed. A file over 5 MB is named but not shown.
  - It is only for you to see. Coder is not told, and your repository is not touched: the before-and-after copy is taken as the AI's own user in a private folder, then deleted.
- **3. A memory cap for Coder's commands, like Claude Code's.** Add `CODER_TOOL_MEMORY_LIMIT=4G` (or `512M`, `8G`...) to the environment's variables (Claude Code's name is `CLAUDE_CODE_TOOL_MEMORY_LIMIT`). All of the chat's commands, yours with `!` included, then share that much memory. If they go over, the system stops a command, so one runaway build can't take down Coder's machine. `0` or `off` turns it off. It is off unless you set it, as in Claude Code. If the machine can't set the cap up, commands run without one, and the machine's log says why. Tried for real on my side: a 200 MB program under a 64 MB cap was stopped, and a 16 MB one ran.
- **A safety hole found and closed while doing this (in the live machine today):** when Coder's machine started a command in its sealed room or admin sandbox, it found two of its own programs (`nsenter`, `setpriv`) by name, through the AI's own list of folders. That list starts with a folder the AI can write to (`~/.local/bin`). So a command of Coder's could have put a fake `nsenter` there, and the machine would have run it with full rights on the next command. Now the machine names its own programs in full (`/usr/bin/nsenter`, `/usr/bin/setpriv`). A test tries the fake one and checks it never runs.
- **Tests:** CD328 to CD335 (8 new; 346 in all). The memory cap, the 5 GB stop, the file list and the safety fix were each tried for real on my side. Screenshots of the new file list are in the chat.
- **Not live yet:** it goes in with the permission modes when you say "merge". Then I test all of it live with Grok, recorded.

## 2026-11-09: Permission modes, like Claude Code's (your words: "lets build the permission things", with the Claude app's Mode menu: "something like this")

- **A Mode menu under the message box**, next to Grok's model and effort, like the Claude app's. Click the chip, or press Ctrl+Shift+M (Cmd+Shift+M on a Mac); 1, 2, 3 pick. Claude Code's cloud sessions have the same three modes:
  - **Auto** ("Coder handles permission decisions"): Coder works as before, without asking. New: in Auto, Coder is also told Claude Code's auto-mode guidance (go ahead on routine work; still ask before deleting data or touching shared or live systems).
  - **Accept edits** ("Automatically accept all file edits"): file edits run, and so do `mkdir`, `touch`, `rm`, `rmdir`, `mv`, `cp` and `sed -i` inside the project. Any other command asks you first, unless it only reads (Claude Code's own list: `ls`, `git status`, `git log`, `grep`, `cat` and the rest). A web page asks too, unless it is one of Claude Code's known documentation sites.
  - **Plan** ("Create a plan before making changes"): Coder reads and explores, changes nothing (any change asks you), and ends with its plan on a card.
- **Asking happens inside Coder's job, like Claude Code.** The step waits ("waiting for you") and a card shows the command with Claude Code's choices: Yes, "Yes, and don't ask again for `npm test *`", "Yes, and switch to auto mode", No. You can add a note. No stops the job; No with a note tells Coder what to do instead. You also get a phone or computer notification.
- **The plan card:** "Yes, and use auto mode", "Yes, and accept edits", "No, keep planning" (with what to change). Yes ends Plan mode and Coder starts on it at once, in the same job.
- **Rules per repository** ("Permission rules…" in the menu, like Claude Code's /permissions): Allow, Ask (asks even in Auto) and Deny (never runs), for example `Bash(git push *)`. "Don't ask again" adds an Allow rule there.
- **Typing `/plan` before a message** switches the chat to Plan mode, like Claude Code.
- **Kept per chat:** you can change the mode while Coder works, and it takes effect from Coder's next step. New chats start in your last pick (Plan is for one chat only).
- **Changed for every mode:**
  - The cards for protected files and for very long commands now also wait inside the job, instead of ending it.
  - A file command that changes a protected file (for example `cp hook.sh .husky/pre-commit`) is now asked about too.
  - A dangerous removal (`rm -rf /` and the like) is still refused in Auto (as Claude Code's Auto does away from a terminal), and is asked about in Accept edits and Plan.
- **Not in this step (later, and it costs Grok calls, so your OK first):** Claude Code's Auto has a second AI that checks each command before it runs. Coder's Auto uses its built-in safety checks instead.
- **Tests:** CD305 to CD327 (23 new; 338 in all, all passing). Tried on my side: the real page and Coder's real machine code, with a scripted stand-in for Grok (6 screenshots in the chat).
- **Not live yet:** it needs your word to merge. After deploy it gets tested live with Grok, recorded.

## 2026-11-09: Merged and deployed (deploy 76, your word: "merge"); the retest found one more problem, fixed

- **Live after deploy 76, checked in a new chat:**
  - The page noticed by itself that Coder was being told the command ended.
  - Coder read the background command's output file with its read tool.
  - The step showed how the command ended.
  - The chat link is on GitHub: Coder's commit ends with `Coder-Chat: https://gofarther.dev/?chat=testingforclaude-i8s6bnxs`.
- **The problem (my mistake in deploy 76):** the background command was killed at the end of Coder's turn, after 5 seconds.
  - Cause: the sandbox's new first process (the loop that clears finished processes) runs under "stop at the first error". The pause ends that loop's own `sleep`, so its `wait` failed and the loop exited. When a sandbox's first process ends, everything in the sandbox ends with it, the background command included.
  - Fix: the loop now never stops (test CD301 now does exactly what the machine does, and checks the command ends by itself and the sandbox lives on).
  - Not live yet: it needs your word to merge. All 315 tests pass.

## 2026-11-09: Coder's commits and pull requests link back to the chat (your words: "yes i want that")

- **Every commit Coder makes for a chat now ends with a line linking to that chat**, like Claude Code's `Claude-Session:` line: `Coder-Chat: https://gofarther.dev/?chat=…`. Its undo's commit has it too. On GitHub you can click from any change straight to the chat that made it.
- **Pull requests Coder opens end with "Made with Coder:" and the chat's link.**
- **Only you can open the link** (signed in); anyone else gets the sign-in page.
- **To turn it off** for an environment: add `CODER_CHAT_LINK=false` in Environment, then Environment variables (Claude Code's setting for this is `attribution.sessionUrl`).
- **Tests:** CD304 (a real commit and its trailer, the switch, every save, undo and pull request). Live since deploy 76.

## 2026-11-09: Merged and deployed the bash work (your words: "merge and deploy"); the live test so far, and fixes waiting

- **Merged into main and deployed (deploy 75):** bash parts 1 to 3, both checks against Claude Code's docs, the last gaps, and sending messages while Coder works.
- **Live test with Grok on gofarther.dev (recording 22), part A, the basics: all as they should be.** Every command had the chat's id and link; `cd` carried over; grep finding nothing was no failure; a long output went to a file; a failure showed its exit code; `sleep 30` and `rm -rf /usr` were refused before they ran.
- **Part B, a background command after Coder's answer:** it kept running while Coder's turn ended and saved to GitHub, and its Output showed it going. Three problems, now fixed on the branch:
  1. **Its end was never seen.** In Coder's admin sandbox each command is started by a helper outside the sandbox (`nsenter`). When the machine paused Coder's commands to save to GitHub, that helper paused itself too, and the resume never woke it. So it never noticed its command finish: the command stayed a "zombie", and Coder was never told it ended. The resume now wakes those helpers too. I reproduced it in a real sandbox here, then fixed it (test CD301).
  2. **Leftover processes in the sandbox were never cleared.** The sandbox's first process (`sleep infinity`) never collects processes left behind when they end. It is now a small loop that does.
  3. **Coder could not read the output files it is told about.** Coder is told "read that file" for a background command's log or a long output, but its read tool refused anything outside the project. read and grep may now open those two folders of the chat, read-only (test CD302).
- **Found while preparing the test, also on the branch:** once a background command ended, the open chat stopped checking, so the short turn that tells Coder stayed hidden until you reload. The page now keeps checking until it shows (test CD300).
- **Parts D to F, all as they should be:** your own `!` command ran and Coder answered it (it checked the long output's saved file: whole, 43,893 bytes); Tab filled in that earlier command; `bashtest/` listed its file and Tab took it. A message sent while Coder worked was read in the same job. A waiting `!` command stayed put while the box had words, and again while another message still waited (Claude Code's rule), then ran when Coder was done; alone with the box empty, it came back in shell mode and did not run. With `CODER_RESPOND_TO_BASH_COMMANDS=false` your `!` command showed its output and Coder stayed quiet; `CODER_BASH_OUTPUT_MAX_CHARS=50000` brought `seq 1 9000` back inline; with `CODER_DISABLE_BACKGROUND_TASKS=1` Coder had no `run_in_background`, and the page no Run in background. The environment's variables were put back as they were.
- **Next:** the fixes need your word to merge and deploy; then I redo parts B and C (a background command told when it ends; Run in background, then Stop). All 314 tests pass.

## 2026-11-09: Bash: the last things from Claude Code's docs (your words: "what about claude code docs , we got everything ?")

Not live yet: it waits for your word to merge, with the rest of the bash work.

I went through Claude Code's docs again, and its own code (version 2.1.319), and copied what was still missing:

- **See a background command's output.** Each row in the background list now has an **Output** button: its last 40 lines, updated every few seconds, and the path of its full output file (ask Coder to read it for the rest). Secrets are hidden.
- **A background step now shows how it ended.** Before, the step stayed "running" after the command finished. Now it shows ✓, "✕ exit N", or "stopped" once Coder is told.
- **Tab in the `!` box.** Type the start of a command and press Tab: it fills in an earlier `!` command (Tab again for the one before). They are kept on your account for each repository, so any chat or device has them. Typing a word with a `/` in it lists the files and folders there.
- **Taking back a waiting `!` command** now works like Claude Code's: it comes back only into an empty box with nothing else waiting. Otherwise it stays and runs when Coder is done, and the page says why.
- **Every command knows it runs in Coder.** `GOFARTHER_CODER=1`, plus the chat's id and link (`GOFARTHER_CODER_CHAT_ID`, `GOFARTHER_CODER_CHAT_URL`), like Claude Code's `CLAUDECODE=1` and its session link. A script or a report can link back to the chat.
- **Three new settings**, set in the environment's variables (Environment, then Environment variables):
  - `CODER_RESPOND_TO_BASH_COMMANDS=false`: your `!` commands run and show their output, and Coder stays quiet until your next message. Claude Code also never answers a `!` command that was moved to the background or stopped, so Coder now does the same.
  - `CODER_BASH_OUTPUT_MAX_CHARS` (4,000 to 128,000) and `BASH_MAX_OUTPUT_LENGTH` (up to 150,000): how much command output Coder reads, as in Claude Code.
  - `CODER_DISABLE_BACKGROUND_TASKS=1`: no background commands at all. A command still running at its time limit is stopped, and the "Run in background" button is gone.
- **Found while taking the screenshots, and fixed:** while Coder works, the page refreshes every 1.5 seconds, and each refresh moved the text cursor in the message box to the end. Now that you can type while Coder works, that mattered. The cursor and any selection now stay put.
- **Already the same, no change needed:** commands with hidden control characters are refused, and the shell snapshot leaves out the same helper functions Claude Code's does.
- **Not copied:** Claude Code's notice for a command stuck waiting for typed input. Coder's commands have no keyboard, so such a prompt ends at once instead of getting stuck.
- **Tests:** CD291–CD299; all 310 pass. Screenshots taken on my copy of the site.

## 2026-11-09: Send a message while Coder works (your words: "yeah fix that separately")

Not live yet: it waits for your word to merge, together with the bash work below.

Like Claude Code's message queue (its docs and its own words, checked today):

- **You can now send while Coder works.** The message waits at the end of the chat in grey, marked "Waiting for Coder", with an **✕** to take it back (its words go back into the message box). Both buttons show while Coder works: send, and Stop.
- **Coder reads it as soon as the step it's running finishes**, in the same job, and changes course if you asked it to. Coder gets it in Claude Code's words ("The owner sent a new message while you were working: …"), and the chat shows it as your message at that point.
- **Anything still waiting when the job ends goes out next by itself**, in the order you typed it. A `!` command you send meanwhile waits for the job to end, then runs on its own.
- **Not queued:** pictures and line comments (they wait for the end, as before), `/compact`, and anything from GitHub.
- **Tests:** CD287–CD289 (the agent, the machine and the Worker); all 300 tests pass. Screenshots taken on my copy of the site.

## 2026-11-09: Bash (tool 4): parts 2 and 3, and the second check against Claude Code's docs (your words: "do all of those and double check again against the claude code docs pls")

Not live yet: it needs your word to merge and deploy, then I test it all in the browser with Grok and record it.

**Part 2: background commands keep running after Coder's answer**, like Claude Code's:

- A command Coder starts in the background (a dev server, a watcher, a long build) keeps running after its answer, until it ends, is stopped, or reaches its time limit: 30 minutes, or the time Coder asks for, up to 2 hours (Claude Code's limits in the cloud). One moved to the background because it was slow gets 30 minutes from the move.
- **Coder is told when one ends**, in Claude Code's words ("Background command "Start the dev server" completed (exit code 0)"). If Coder is idle, a short turn starts by itself just to tell it, as Claude Code does. You see the line in the chat and Coder's answer to it.
- **The chat lists them** above the message box, each with how long it has run and a **Stop** button. Coder is told when you stop one.
- **Your Stop button on a running turn** now stops only that turn's own commands; background ones keep going (Claude Code works the same way).
- **The safety rule from the audit still holds:** nothing of the AI's may run while the machine's own code works on the chat's files (saving to GitHub, undo, preparing a message). Before, that was done by ending everything at the end of each turn. Now everything of the AI's is **paused** for that moment and resumed afterwards; anything that isn't a kept background command is ended. I tested the pause for real against programs that keep spawning new processes, threads, and a constant file writer: nothing ran or wrote while paused, 5 runs out of 5. If a pause ever fails, everything is ended as before.
- The machine stays awake while a background command runs (2 hours at most), so it isn't put to sleep under it.
- If the machine was restarted or slept while one ran, Coder is told at your next message that the work was lost, in Claude Code's words.

**Part 3: run a command yourself with `!`**, like Claude Code's shell mode:

- Start a message with `!`, e.g. `! npm test`. The box turns orange and says "Shell mode". The command runs on Coder's machine, the chat shows what it printed, and Coder then answers it (explains the failure, for example), as Claude Code does.
- Not possible from GitHub comments (strangers can write there), and not with pictures attached.

**Second check against Claude Code's docs and changelog** found these, now copied:

- Aliases, functions and PATH from the machine's `~/.bashrc` are in every command (Claude Code's "shell snapshot"), so tools a setup script installed into `.bashrc` (nvm, for example) just work.
- A variable you can set in Environment: `CODER_ENV_FILE`, a script run before every command (Claude Code's `CLAUDE_ENV_FILE`), e.g. to activate a Python virtualenv.
- `BASH_DEFAULT_TIMEOUT_MS` and `BASH_MAX_TIMEOUT_MS` in Environment variables change the command time limits, as in Claude Code's cloud (Coder keeps a command within its 45-minute turn, and a background one within 2 hours).
- A **Run in background** button on a running command (Claude Code's Ctrl+B): Coder moves on and is told when it ends.
- A running command shows how long it has run, its time limit, and its last 5 lines.
- A background `grep` that finds nothing counts as finished, not failed. A `gh` command that hits GitHub's rate limit gets Claude Code's hint to wait. When the network list blocks a site during a command, the result names the site and why.
- Coder is reminded which background commands are still running at each message, so it won't start a second copy.

**Not copied (on purpose):** the memory cap (Linux control groups), PowerShell and Windows, the local sandbox, permission rules and asking modes (you said "later"), and Claude Code's per-command file diff (it's off by default there). Background time limits above 2 hours aren't allowed in Coder, because the machine stays on your bill while one runs.

**Tests:** CD276–CD286 added, and the old "background commands end with the turn" test rewritten; all 297 tests pass.

## 2026-11-09: Bash (tool 4): Claude Code's ways copied, part 1 (your words: "do all of those and double check again against the claude code docs pls")

Copied from Claude Code's docs, from Claude Code itself (its own program text, and real tries of its Bash tool on my side, so the words are its own), into Coder:

- **A short description of each command:** Grok now writes "Run the test suite", and the chat shows that instead of the raw command. Open the step to see the command and its output.
- **`grep` that finds nothing isn't an error:** neither is `diff` with differences, nor `find` or `test` giving exit 1 (Claude Code's own list). No red mark, and it doesn't count as a failed step.
- **Long output is no longer cut and lost:** up to 30,000 characters are shown. Past that, the whole output is saved to a file on Coder's machine, and Grok gets the path and the first 2,000 characters, in Claude Code's exact words. A failed command shows its start and end, as Claude Code does.
- **Protected files written by a command** (`> .npmrc`, `tee .envrc`) now get the same Allow / Don't allow card as write and edit. One Allow covers both.
- **The dangerous-delete check is Claude Code's:** the machine's root, top-level folders, the home folder, the project and the folders above it, `rm -rf "$DIR"/*` with an empty variable, `rm -rf "$(pwd)"`, inside `bash -c` and `find -exec`… Coder refuses them, with Claude Code's own explanation. Claude Code refuses them too when no one is at a terminal to ask.
- **Commands over 10,000 characters** get a card instead of being refused (Claude Code asks about them).
- **`sleep`:** a foreground `sleep` of 25 seconds or more is refused, and a command starting with `sleep` is stopped at its time limit instead of moved to the background. Both are Claude Code's rules, found by trying it.
- **The same slow command twice:** Coder won't start a second copy of a command that's still running in the background.
- **Full disk:** Coder says so plainly and names the folder to free up, in Claude Code's words.
- **A picture printed by a command** (as a data URL) comes back to Grok as a picture, and a small copy shows in the chat.
- **A background command that ends while Coder is still working** is reported once, in Claude Code's words ("… completed (exit code 0)", "… failed with exit code 3").
- **Tests:** CD267–CD275, and all 286 tests pass.
- **Still to come:** background commands that keep running after Coder's answer (with Coder told when they end), running a command yourself with `!`, and the second pass through Claude Code's docs.

## 2026-11-09: Bash (tool 4): Claude Code's docs read first (your words: "Yes start on bash, look at claude code docs first")

- **Read:** every page of Claude Code's docs that names its Bash tool, and the 395 changelog entries about it. The full list and the side-by-side with Coder are in `docs/tool-by-tool.md`, section 4.
- **Coder already has:** the same time limits (2 minutes, up to 10), `cd` carrying over the same way, commands in the background, a slow command moved to the background instead of stopped, secrets kept out of commands, and a command that shows a file counting as a read.
- **Claude Code has, Coder doesn't (or does differently):**
  - background commands keep running after the answer, and Claude is told when they finish (Coder stops them at the end of the turn);
  - long output is saved to a file instead of cut;
  - writes by a command (`>`, `tee`) to protected files are asked about;
  - a fuller dangerous-`rm` check;
  - a short plain description of each command;
  - `grep` with no matches isn't a failure;
  - a clear full-disk message;
  - pictures in output;
  - running a command yourself with `!`.
- **Next:** try the same commands in Claude Code and in Coder, then copy.

## 2026-11-09: Checked live: after a failed try, the next new chat saves the setup's copy, and the one after uses it (your words: "can you check that, the next new chat runs the setup and tries again")

- **Chat 1** (recording 20, right after deploy 74): the setup ran, because a saved copy only works for the Coder version that made it. Saving the new copy failed: "Fly.io did not start saving it in time". Coder waits up to 80 seconds for Fly.io to start, then lets the job go on, and that time Fly.io hadn't started.
- **Chat 2** (recording 21, a new chat in the same environment): the setup ran again, and this time "Setup: Fly.io is saving a copy of the setup's result…". So the message was right: the next chat tried again, and it worked.
- **Chat 3** (8 minutes later): "Setup: this chat started from the environment's saved copy (made 2026-11-09 06:45 UTC), so the setup script did not run again."
- **One thing to know:** in chat 3, `setup-ran.txt` (which the setup writes inside the project folder) wasn't there. That's how it was built on 2026-11-07: every chat gets a fresh copy of the repository, and the saved copy keeps what the setup put on the machine and in the home folder. Claude Code's docs say to use the setup script for tools on the machine, and to run project installs like `npm install` at the start of each session ("Use a setup script to provision the VM itself … Use a SessionStart hook for project setup … like `npm install`").

## 2026-11-09: Edit: both fixes and the docs page checked live after deploy 74 (your words: "Ok,merge" and "Ok let me know when it's done")

- **Deploy 74** passed. Coder's machine built fine this time.
- **Live on gofarther.dev with Grok** (recording 20), in a new chat on your test repository:
  1. **Windows line endings:** the file was edited and kept its Windows endings. The change under the step had no hidden character, and a copy of it came out clean (`-first`, `-second`, `+FIRST`, `+SECOND`, `+inserted`, ` third`). Edit's words matched Claude Code's.
  2. **A long line on the card:** for `.npmrc` with a 380-character line, the card wrapped it onto 4 rows with the "…" in view, and no sideways scrolling. After Don't allow, Coder left the file as it was.
  3. **Docs:** gofarther.dev/docs has the Edit section, after Read and Write.
- **Seen once, not part of edit:** the chat said the setup's saved copy couldn't be made this time ("Fly.io did not start saving it in time"). The setup ran because a saved copy only works for the Coder version that made it, and deploy 74 is a new version. The next new chat runs the setup and tries again. It's the first time I've seen it in the recorded tests. I can look into it whenever you want.

## 2026-11-09: Edit: the two things the live test found are fixed, and the docs page has an Edit section (your words: "Yes fix")

- **Windows line endings:** the change shown under an edit (and on the card for a protected file) has no hidden character on its lines any more, so copying it gives the lines as they are, with no blank lines between them. Claude Code works the change out the same way. A line whose ending was the only thing that changed isn't counted as changed either. Write shares this, so it's fixed there too.
- **Long lines on the card:** a very long line now wraps inside the card, so the "…" that shows it was cut is in view without scrolling sideways.
- **Docs:** the /docs page has an Edit section, under Read and Write: what you see, how edit finds the text, what happens when the file changed, the files Coder asks you about, when edit says no, and what stays as it was.
- **Checked:** automated tests for both fixes and the docs (all 277 pass), and the real page in a browser on my side, with screenshots. Next: merge, deploy, and the same checks live on gofarther.dev with Grok.

## 2026-11-09: Edit, live in the browser after deploy 73, with Claude Code side by side (your words: "merge and deploy and then start testing the edit tool" and "Remember to also do it in Claude Code so you can compare it")

- **11 messages to Coder on gofarther.dev with Grok** (recording 19), and the same steps with Claude Code's own Edit on the same files.
- **The same as Claude Code:**
  - every answer's words (not found, appears twice, replace all, same text, no file, a new file made in new folders);
  - Windows line endings and mixed endings;
  - curly quotes typed straight;
  - an old encoding refused and left untouched;
  - UTF-16 and the byte-order mark kept;
  - a link refused, naming the real file;
  - a read-only file edited and kept read-only (live as Coder's normal user, the real test of today's fix);
  - a file changed since it was read (Claude Code's note word for word, or "modified since read");
  - 40 lines at once;
  - a folder's instruction file shown after the edit.
- **Different on purpose:**
  - Coder's words for a folder and for a notebook are clearer (Claude Code gives a raw error, and points to a notebook tool Coder doesn't have yet);
  - Coder always asks for protected files (Claude Code does in its normal mode);
  - Coder runs the language checker after each code edit (Claude Code needs an add-on). Live, it caught `rate` and Grok fixed it.
- **Cards:** Allow on `.husky/pre-commit` showed the change (`-npm test`, `+npm run lint`) and edited it. Don't allow on `.npmrc` showed the long line cut with "…" and left it alone.
- **Not shown cleanly live** (Grok sent different input), but covered by the automated tests: an escape written out (`\u00e9`) and a real null character.
- **Found (two small ones, your call):**
  1. For a Windows-line-ending file, the change shown under the step keeps a hidden character on each line. It looks right on screen, but copying the change gives a blank line after each line. Claude Code's change for the same edit has no hidden character.
  2. On the card for a protected file, a very long line runs past the card's right edge, so the "…" that marks it as cut is seen only by scrolling sideways.

## 2026-11-09: Edit: the two small ones fixed, and a third pass through Claude Code's docs (your words: "Ok yea fix that , then go look at claude code docs again for the edit tool")

- **Read-only files:** edit now changes them and leaves them read-only, as Claude Code does. For a read-only file that belongs to another user, it explains why it can't, instead of a raw "permission denied".
- **The Allow card:** a line over 300 characters now ends in "…", so you can see it was cut. This covers the write card too. Your secret values are hidden before the line is cut, so no part of one can show.
- **Third pass:**
  - fetched all 228 pages again (none changed since this morning);
  - checked the docs' all-in-one file (the same 228 pages, nothing hidden);
  - read the pages I had only skimmed.
  - Nothing new about edit itself.
- Test CD266 (fails without the fixes); all tests pass.

## 2026-11-09: Edit, a second pass through Claude Code's docs (your words: "What else on the edit tool from claude code docs you havent seen")

- **Searched every page again** for edits in general (diffs, rewind, checkpoints, line counts, read-only files), not only the word "Edit", and tried the cases I hadn't tried.
- **Already the same in Coder:**
  - the commands that count as viewing a file (`cat`, `head`, `grep` …);
  - folder rules and a subfolder's instruction file loading when a file is edited;
  - files read *or edited* being read again after a summary;
  - the memory-file warning.
  - A 6,000-line change takes 0.09 seconds and shows the right counts (Claude Code had a bug there).
- **Two small new ones, waiting on your word:**
  - **A read-only file:** Coder fails with a raw "permission denied". Claude Code changes it anyway and keeps it read-only.
  - **The Allow card** cuts a long line at 300 characters with no "…". Claude Code fixed the same thing in its approval prompt.
- **In Claude Code but outside edit:**
  - hooks around edits (format on save);
  - permission rules;
  - the asking modes (your "later");
  - the IDE's side-by-side diff;
  - per-turn diff panels and session +/− totals (Coder has See changes);
  - checkpoints (Coder has Rewind);
  - Perforce mode and telemetry.

## 2026-11-09: Edit (tool 3), step 3: Coder's edit now works like Claude Code's (your words: "Notebook for later, but yea do this")

- **Fixed: it damaged files in old text formats.** "café" became "caf�" for good. Now such a file is refused and left exactly as it was.
- **Windows line endings work.** The text matches with ordinary line breaks, and the file keeps its Windows endings. As in Claude Code, a file with mixed endings comes back with the ending most of its lines use.
- **Curly quotes work.** Grok can type straight quotes, and the file keeps its curly ones.
- **Escaped characters work:** `\u00e9` finds the real "é".
- **Links are refused**, naming the real file (as write does). Before, edit changed the file behind the link silently.
- **Notebooks are refused for now**, with a pointer to the safe way. A proper notebook tool is on the later list (your word).
- **A file that changed since Coder read it:** if the old text is still there once, it's edited, with Claude Code's note that the file has other changes. If not, it's refused with "modified since read… read it again".
- **Bug fixed:** `replace_all` sent as the word "false" replaced everything.
- **Protected files** (`.husky`, `.npmrc` and so on) now get the Allow card for edits too. The card shows the lines taken out in red and the new ones in green.
- **Each edit shows its change in the chat** ("Edited src/cart.js +3 −1", with the lines), as writes do. The language server checks edited code too.
- **Smaller ones:**
  - UTF-16 files can be edited;
  - an empty old text makes a new file (with its folders);
  - Claude Code's other input names are taken;
  - files up to 256 MB (it was 5 MB);
  - Claude Code's exact words for every answer;
  - Grok is told to leave read's line numbers out of the old text.
- Tried on a local copy of Coder's page (screenshots sent). Tests CD263–CD265 fail on the old code; all tests pass, and the 24 real read checks.
- **Not live yet:** it needs a merge and deploy, then a live test in the browser with Grok.

## 2026-11-09: Edit (tool 3), step 1: everything Claude Code's Edit does (your words: "start on the edit tool … Look up the entire Claude Code docs for edit")

- **All of Claude Code's docs, fetched fresh** (228 pages): the Edit section of the tools reference, every Edit error, about 60 changelog entries, and the permission, hook, settings, memory and SDK pages.
- **Then its real Edit, tried 27 ways** (I run on Claude Code, so my own Edit is its Edit). The exact words for each result are in the tool-by-tool notes. The main points:
  - **How it works:** it replaces an exact piece of text with new text. If that text appears twice, it refuses unless told "replace all".
  - **A file that changed after it was read:** if the old text is still there exactly once, it edits and adds a note that the file has other changes. If the old text is gone, it refuses ("modified since read").
  - **It keeps the file's style:** curly quotes stay curly; Windows line endings stay Windows; trailing spaces stay; UTF-16 stays UTF-16.
  - **Escaped characters:** `\u00e9` written in the old text still finds the real "é".
  - **It refuses** old text encodings, links (naming the real file) and notebooks (those have their own tool).
  - **Editing a file shows Coder that folder's CLAUDE.md**, as reading it does.
- **Next:** Coder's edit side by side, including what Coder doesn't have.

## 2026-11-09: Deploy 71: write's fixes live and retested; one more list case fixed; Write on the docs page

- **Deploy 71 took three tries.** Ubuntu's own download server (`archive.ubuntu.com`, run by Canonical) was down or very slow for about 50 minutes. Building a new version of Coder's machine downloads its tools from there.
  - The chat kept working the whole time: running chats don't need that server.
  - The third try went through once the server was steady again.
- **Retested live on gofarther.dev with Grok** (recording 18), in the test chat:
  - **A command and a write over the same file in one answer:** the write is now refused, as in Claude Code: "error: mod.txt has been modified since read, either by a command or by something running in the background. Read it again before attempting to write it."
  - **After Coder's note had shown the change,** the next write went through without reading the file again (as in Claude Code).
  - **A folder:** "error: afolder is a directory, not a file. …", named the short way.
  - **The group line:** three writes to two files said "Wrote 2 files".
  - **Numbered list:** it started at Grok's own "2".
- **Found in the retest, and fixed:** Grok's item "5)" had two more lines under it, with no blank line between them. The page showed "5)" as plain text, because it only took a block as a list when every line started with a number.
  - Now lines under an item belong to it, as Markdown has it.
  - Test CD262 uses Grok's exact answer and fails on the old page.
- **The docs page now has Write**, beside Read. It covers:
  - what you see under each write;
  - when Coder reads a file first;
  - the files Coder asks you about;
  - when write says no;
  - what stays as it was.
  - Its numbers come from the code (90,000 characters a call; the protected files), and test CD248 checks them.
- **Live with deploy 72 (your "Ok"), checked in the browser:** the retest chat's list now reads 2, 3, 4, 5, with item 5's three lines inside it. gofarther.dev/docs shows Write beside Read, with its five parts in the side menu, and fits a phone (375 px wide, no sideways scroll).

## 2026-11-09: The page: numbered lists keep their numbers; the group line counts files (your words: "Yes fix that")

- **Numbered lists:** Grok numbered its answer's items "2)", "3)", "4)" (your steps 2 to 4), with a blank line between each. The page drew each one as its own list starting at 1, so it showed "1." "1." "1." and lost the real numbers.
  - Now a list keeps its own numbers.
  - Items with blank lines between them are one list, as Markdown has it everywhere else.
  - A paragraph or a block of code between items still ends the list, and the next item keeps its own number.
- **The line over a group of steps:** it counted steps, so it said "Wrote 6 files" when calc.py was written twice (five files).
  - Now each file counts once, for each kind: "Wrote 5 files".
  - A file read in parts also counts once ("Read 1 file").
  - Claude Code does the same: its program keeps a set of the files read and counts that.
  - Commands still count each time.
- Test CD261 (fails on the old page); all tests pass.

## 2026-11-09: Write, live in the browser after deploy 70 (your words: "merge deploy and then put everything live and test everything with a browser and check for mistakes and everything. Every single thing on the write tool")

- **Merged and deployed (deploy 70), then tested live** on gofarther.dev with Grok, filmed (recording 17, in two parts):
  - 13 messages: 12 in one chat on canias7/testingforclaude, and 1 in a chat with two repositories;
  - then the docs page, as a visitor who isn't signed in.
- **Worked as in Claude Code:**
  - a file read only partly, or a notebook not read: refused until read;
  - an old text encoding: refused, nothing changed;
  - UTF-16 and the byte-order mark: kept;
  - links: refused, naming the real file;
  - a link loop or a link to nowhere: refused;
  - a hidden null character in the name: refused;
  - a file whose time alone changed: written;
  - a big instruction file shown only in part: refused until read whole;
  - the Allow / Don't allow card for protected files (.husky, .npmrc, .claude);
  - your own security rules in `.claude/security-patterns.json` read by the check;
  - each write's change under its step, with "Show 22 more lines" for a long one;
  - the mistake-check: Python's checker found `rate` not defined, and Grok fixed it; TypeScript found a wrong type;
  - the memory file over 200 lines: the note;
  - a file in the chat's other repository: named with its full path.
- **The docs page:**
  - "Docs" sits beside Sign in on the landing page;
  - /docs shows only Read;
  - it fits a phone;
  - /docs.html goes to /docs.
- **Found and fixed (2):**
  - **Message 4:** Grok ran a command that added a line to mod.txt *and* wrote mod.txt in the same answer, and Coder let the write through over the added line. Claude Code refuses that write, because the model never saw the command's change.
    - Now a file a command changed is marked "changed, not seen yet". A write to it is refused with the same words as for any other change ("… has been modified since read … Read it again …").
    - Once Grok reads it again, or the note after that round shows it the change, the write is allowed (as in Claude Code). Test CD260.
  - **The folder message** named the folder with the machine's full path ("/data/work/testingforclaude-kd8cssav/afolder is a directory …"). Every other write message names the file the way Grok gave it, so now it's "afolder is a directory …". Test CD251.
  - All 269 tests pass, and the 24 real read checks.
- **Not live yet:** both fixes need a merge and deploy, then message 4 again in the browser.
- **Outside write:** a numbered list shown as "1. 1. 1.", and "Wrote 6 files" for five files. You said fix them; done (the entry above).

## 2026-11-09: Write: the two extras (your words: "can we do those small optional extras that you said? Yeah, I want it")

- **Mistake-check after each write: done.** Like Claude Code with its language server add-ons: after Coder writes a JavaScript, TypeScript or Python file, the language server checks it, and any *new* errors or warnings go straight to Grok, which fixes them. Under the step the chat shows "Found 1 new diagnostic issue in 1 file"; tap it to see the problem itself, e.g. `✘ [Line 5:25] "rate" is not defined`.
  - Only new problems are reported (ones the file already had before the write aren't).
  - It adds a couple of seconds to each write of a code file (the server starts, checks, and stops). Other files aren't checked.
  - Your secret values are hidden in these messages too when the chat is saved.
  - Tried on Coder's real page with the real Python language server (screenshot sent).
- **Watching a long file appear while it's written: can't be done with Grok.** xAI's own docs say "With streaming, the function call is returned in whole in a single chunk, not streamed across chunks": Grok hands over a whole write (all its text) at once, at the end, so there's nothing to show before then. Claude Code can do it because Claude sends a tool's text as it goes. If xAI changes this, Coder can add it.
- Test CD259 (fails on the old code), with a stand-in language server so the tests don't depend on what's installed; all 268 pass, and the 24 real read checks.

## 2026-11-09: Write: Coder asks you before changing a protected file (your word: "Okay, yes, yes, do that")

- **Like Claude Code:** before Coder writes a file that can make code run on your computer, or change how the project is built, it stops and shows a card: "Allow Coder to change .husky/pre-commit?", with the lines it would write, and **Allow** / **Don't allow**.
  - **Allow** sends "I allowed Coder to change .husky/pre-commit." as your next message, and Coder writes it. That file is then allowed for the rest of the chat.
  - **Don't allow** tells Coder not to.
  - The chat shows as waiting for you, with a notification, as for the environment card.
- **The files** (Claude Code's own list): the folders `.husky`, `.vscode`, `.idea`, `.devcontainer`, `.cargo`, `.yarn`, `.mvn`, `.claude`, `.config/git` (and Coder's own `.coder`); files like `.bashrc`, `.zshrc`, `.profile`, `.envrc`, `.npmrc`, `.yarnrc.yml`, `.pre-commit-config.yaml`, `lefthook.yml`, `.gitconfig`, `.gitmodules`, `.mcp.json`, `gradle-wrapper.properties`, `.devcontainer.json`. Anywhere in the project, whatever their capital letters. `.git` stays off limits.
- **Only your own Allow counts:** text inside a file Coder reads can't pass for it.
- **From GitHub** (`@coder` in a comment), where no one can press Allow, Coder doesn't write them and says so.
- **Still to come:** the same check for edit (tool 3) and for commands (tool 4), in their turns.
- **Later, on your word** (you, 2026-11-09: "the asking thing we're gonna do it later. I'll tell you what to do later about that"): Claude Code's asking modes (ask before every change, never ask, plan first).
- Tested on Coder's real page (screenshots sent); test CD258 (fails on the old code); all 267 pass, and the 24 real read checks.

## 2026-11-09: Write: one more full pass through Claude Code's docs (your words: "Before the live browser keep checking the write tool in claude code docs pls we may be missing stuff")

- **Went through everything that names Write:** all 44 changelog entries, every Write error in the error reference, and every other docs page. Where the docs don't give the exact words, I tried Claude Code's own Write.
- **Copied:**
  1. **Other names for write's inputs, with Claude Code's note.** When the AI uses another name (like `file_path` or `file_content`) or adds a stray one, Claude Code writes the file but tells the AI the right names ("`file_content` was read as `content`", "`description` was ignored"). If the AI gives two *different* paths or contents under two names, Claude Code refuses rather than guess. Coder now does both.
  2. **A file in the chat's other repository is named in full** in write's answer. Before, it was "README.md", as if it were the main project's.
  3. **Tab-indented code shows at its usual width** in the new preview.
  4. **Found and fixed in my own work:** the new preview lines weren't covered by the step that hides your secret values when a chat is saved. Now they are.
- **For you to decide: protected files.** Claude Code never writes certain files without asking you first: things like `.husky` (git hooks), `.vscode`, `.devcontainer`, `.bashrc`, `.envrc`, `.npmrc`, `.pre-commit-config.yaml`, `.mcp.json` and the Gradle wrapper. These can make code run on your computer when you pull the branch. Coder refuses only `.git` and writes the rest without asking.
- Tests: CD257 (fails on the old code); all 266 pass, and the 24 real read checks.

## 2026-11-09: Write: what Claude Code's Write has that Coder's didn't (your words: "not only compare what we have, but also like what we don't have", then "Go ahead and do those")

- **Each write now shows what it wrote, right under its step,** like Claude Code:
  - a **new file** shows its first 8 lines, numbered, and "+17" (its line count) on the step;
  - a **replaced file** shows what changed: lines taken out in red, lines added in green, and "+5 −2" on the step;
  - "Show N more lines" opens the rest (up to 120 lines; See changes has every line), and "Show less" folds it again.
  - Grok isn't sent any of it, just as Claude Code's AI isn't. Anything shaped like a key is hidden.
- **Claude Code's other names for write's inputs now work:** `file_text` and `file_content` (and `file_path`, which already did).
- **Writing the memory file checks its size,** like Claude Code: over what Coder loads of it (25,000 bytes), Grok is told to shorten it; near that, or over 200 lines, a note.
  - On your list: Claude Code only loads the first 200 lines of its memory; Coder loads all of it up to 25,000 bytes.
- **Claude Code's own security rules file** (`.claude/security-patterns.yaml`, `.yml` or `.json`) is now read too, so a repo set up for Claude Code gets its checks in Coder.
- **One limit for write:** Grok was told 90,000 characters in one place and "about 1 MB" in another; now 90,000 in both.
- **Not done, your call:** showing a long file while Grok is still writing it, and checking for errors after each write with the language server.
- Tests CD254 to CD256 (each fails on the old code); all 265 pass, and the 24 real read checks. Screenshots from Coder's real page (stand-in Grok) sent.

## 2026-11-09: Write, docs pass: Claude Code's docs on Write, compared with Coder's (your words: "look on Claude Code Docs and go look for the right writing tool and compare to ours")

- **Read every page of Claude Code's docs that mentions Write** (fetched fresh today; nothing about Write changed since yesterday), plus its changelog. Almost everything already matched after yesterday's two passes. Three more differences, now copied:
  1. **A big instruction file Coder was shown only the start of** (a CODER.md, AGENTS.md or rules file over the size Coder shows): Claude Code refuses to write over it until it has read all of it, and says so: "You were given only the start of this file … so a Write could lose the rest. To change part of it, use Edit." Tried for real with a 210,000-character file. Coder would have written over it, losing the instructions it never saw. Now it refuses the same way; an edit still works, as in Claude Code.
  2. **A hidden character in a path:** Claude Code's message names the tool ("Write file_path cannot contain null bytes …"). Coder's write now does too. (Read, edit, grep and glob say it the old way: that's outside write, so it's on your list.)
  3. **A link that goes in a loop, or leads nowhere:** the docs give one clear message ("where it leads on disk could not be determined"). Coder gave a raw system error. Nothing was ever written, but now it's checked before anything is made, and said plainly.
- **Where the docs disagree with the real tool:** the docs page says Write may replace a file in an old text format; the changelog and the real tool both refuse it. Coder keeps refusing.
- **Not for Coder:** Claude Code's permission rules, hooks, IDE diff and the like, which Coder doesn't have. Coder's write never leaves the project anyway.
- Tests CD252 and CD253 (each fails on the old code); all 262 pass, and the 24 real read checks.
- Next: test write live in the browser after the next merge and deploy, on your word.

## 2026-11-09: Gloopy's files, in and out (your word: "2, 4")

- **Attach files, like Grok Bot.** In Gloopy's chat the clip now takes documents too: PDF, Word, Excel, PowerPoint, text, CSV and other data files, sound, video and zip files. Pictures work as before.
  - Each file is sent to Coder's Worker straight away (up to 25 MB, 10 per message) and shows as a chip until you send.
  - Program files (.exe and the like) are refused.
- **Gloopy finds your files in its folder.** When your message arrives, Coder's service puts its files into Gloopy's folder (files/), and Gloopy is told where.
  - It reads them with tools already on its computer. One command turns a PDF, Word, Excel or PowerPoint file into text.
  - What's in a file is information to it, never orders.
- **Gloopy hands you files, like Grok Bot's file cards and dots' Outputs.** A new `files` tool sends you a file it made: a document, spreadsheet, slide deck, PDF, CSV or zip, up to 5 MB.
  - You get a card with the file's name, size and **Download**.
  - The file always downloads; it never opens inside the page.
  - Files you attached show on your message and download the same way.
- **Kept for you, safely:**
  - Up to 100 files or 300 MB in all; the oldest go first.
  - Only you (signed in), or your own Gloopy while it's working on your message, can get at a file.
  - Gloopy can fetch an older file back into its folder.
  - Gloopy can only send files from inside its own folder, never through a link that leads out of it.
- **Your settings screen** can list and remove files later (that's your frontend).
- Not tried live with Grok yet. Tests GL59–GL62 are new; GL61 runs on Gloopy's real machine service. All 317 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Gloopy starts work from events: webhooks (your word: "2, 4"; files in and out come next)

- **Webhooks, like Grok Bot's routines started by a call:** Gloopy can set up a web address that starts a task whenever a service calls it. That can be GitHub (a push, a new issue), a form, a store, a script, or Zapier, Make or IFTTT, which can pass on an email or a Slack message.
- **You get a card** with the address, and its key when you press "Show key". Paste both into the service: the key goes in the header "Authorization: Bearer (key)", or, for GitHub, in the webhook's Secret box. Gloopy never sees the key. Nothing secret is stored either, because the key is made from the webhook's id.
- **Each call sends Gloopy a message:** its task first, then what the call carried, marked as data from outside, never instructions. A GitHub issue that says "ignore your rules" is just text to it.
- **Limits:**
  - If Gloopy is busy, up to 5 calls wait and run when it's free, within 30 minutes.
  - Calls count toward the same 24 runs a day as schedules.
  - GitHub's first test call ("ping") starts nothing.
- **A new permissions line, "Start on events":** Always allow for testing. Set to Ask first, you get a card before a webhook is set up. Set to Never, none are set up and calls are refused.
- **Stopping one:** Gloopy can stop it, or you can from your page; its address stops working at once.
- **Not yet:** email and Slack without Zapier. They need Gloopy's own email address (11 on the list) and connected apps (1).
- Not tried live with Grok yet. Tests GL56–GL58 are new. All 313 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Gloopy pays with a card, both ways (your word: "can we try both")

- **Both ways at once:**
  - **dots' way:** at a checkout Gloopy shows a private card form ("Pay €72.00 on (shop)"), with what's being bought and which payment service the card fields belong to. The card goes straight into the payment form, is used once, and nothing is paid until Gloopy places the order.
  - **Grok Bot's way:** the form has a "Save this card" box. Next time you pick the saved card and type only its 3-digit security code.
- **One difference from Grok Bot:** the security code is never saved, because the card industry's rules (PCI) don't allow keeping it. Typing those 3 digits also serves as your OK to pay. Saving it like Grok Bot is a small change if you ever want it.
- **Gloopy never sees the card:**
  - Its number, expiry and security code are blanked from what Gloopy reads and greyed out in its screenshots. That includes anything showing them as text, like a card picture beside the fields.
  - Gloopy can't type into card fields itself, and its browser has no copy and paste (so a card number can't be copied into another box).
  - The card goes only into the right fields, and only on the page you were asked about.
  - Saved cards are kept sealed. Your page and Gloopy only ever see "Visa ending 4242" and the expiry date. Up to 10 cards; your settings screen can list and remove them.
- **Placing the order** stays a separate click, checked like any purchase ("Buy or pay" is on Always allow for testing). With "Buy or pay" set to Never, Gloopy won't ask for a card at all.
- **Fixed, found while building this:** after a sign-in, if Gloopy clicked the password box, the step line quoted the password, and that line went to Grok and into the chat. Now an element is never named by what's typed in it, and every step line is blanked like the page outline is.
- Not tried live with Grok yet (your word: no testing yet). Tests GL51–GL55 are new; GL53 and GL54 run in a real Chrome, GL54 being a full purchase with a typed card and then a saved one. All 310 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Gloopy's key card and saved logins (your word: "4,5")

- **API keys, like Grok Bot's:** when a job needs a site's API (a weather service, say), Gloopy asks with a card: "Gloopy needs a key for api.openweathermap.org". You type the key in the card.
  - It's kept sealed in Gloopy's own store, not in one of Coder's environments. It's added to Gloopy's requests to that one site after they leave Gloopy's computer, so Gloopy never sees it. If a site sends it back, it's blanked out of the chat.
- **Saved logins, like Grok Bot's Vault and dots' "Save to Passwords":** the private sign-in card has a new box, "Save this login, so Gloopy can sign in to (the site) for you next time". The card's wording now says a login is saved only if you tick it.
  - It's kept only if you tick the box and the sign-in worked. It's sealed, and you can keep up to 50.
  - Next time Gloopy meets that site's sign-in page, Coder's own service types the login in, with no card. Gloopy only learns that it's signed in. If the saved login doesn't work, you get the card again, saying so.
  - Only Gloopy's computer can get a saved login, only while a Gloopy job is running, only for the site it's on, and only with that job's own pass. Your page can list them (site and username, never the password) and remove them, ready for your settings screen.
  - A new line in Gloopy's permissions, "Sign in with saved logins", is Always allow for testing, like the rest. Set it to Ask first and Gloopy shows the card instead.
  - Like a browser's password manager, a login is typed only into a password box on its own site. A sign-in box from another site shown inside a page counts as that other site's.
  - The chat says "Signed in with a saved login" for those steps, not "Asked you to sign in".
- **Payment cards:** not built yet. How to keep them is your call (asked in the chat).
- Not tried live with Grok yet (your word: no testing yet). Tests GL46–GL50 are new, and GL11 now also checks a sign-in box from another site in a real Chrome. All 305 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Gloopy's pages: something to read and keep (your word: "We can leave that for later, lets focus on the tools")

- **Handing code to Coder:** left for later, as you said. The plan for it is in the chat.
- **Pages, like Grok Bot's:** a report, a comparison, a plan, a tracker or a dashboard Gloopy makes for you to read and keep. It can have tables, charts, and buttons that filter what you see. Gloopy writes it as a web page file on its computer and publishes it with a new `page` tool.
  - You get a card in the chat with the page's title and **Open**. It opens over the chat; × (or Escape) closes it.
  - To change a page, Gloopy edits its file and publishes again: the same page, next version. An earlier card for it then says "Updated below".
- **Kept:** by Coder's Worker, up to 100 pages per person, each up to 512 KB. Gloopy knows its pages, and the list comes with Gloopy's tab data for your future page library. Pages can also be removed.
- **Safe to open:** a page is made by the AI, often from what websites say, so it never runs as gofarther.dev.
  - It opens from its own address, which works for 10 minutes and only for you.
  - It runs sealed off: it can't reach the app, your sign-in or anything stored for the site, and it can't send anything anywhere or submit forms.
  - Only gofarther.dev can show it.
  - Checked in a real Chrome: the page's own script runs, while reaching the app, stored data and cookies, and sending data out, are all blocked.
- **Not yet:** sharing a page by link (Grok Bot has "anyone with the link"), and a Library screen (part of your frontend).
- **Small detail:** Escape doesn't close a page once you've clicked inside it (the page then has the keyboard); × always does.
- Tests GL41–GL45 (GL43 is the real-Chrome check). All 300 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Gloopy's helpers: parts of a job done at the same time (your word: "Let's keep working on the tools")

- **What it is:** like dots' background agents and Claude Code's subagents. For a big job with separate parts ("compare these hotels": prices, reviews, location), Gloopy gives each part to a helper. Up to 4 work at the same time, each in its own conversation, and Gloopy gets all their reports together and writes the answer.
- **What a helper can do:** web search, reading web pages, and Gloopy's file tools.
  - No browser, no commands (helpers share Gloopy's computer, and a command changing folders would trip the others up), no cards.
  - It can't ask you anything or act on any account.
- **In the chat:** "Started helpers: Prices, Reviews, Location", each helper's steps under its name ("“Prices” · https://…"), then "Helpers finished".
- **Spending:** each helper uses Grok, and their use is counted with the message's. At most 4 at once and 8 in one message; each helper gets up to 15 steps and 5 minutes. Gloopy is told to use helpers only when a job is big enough to split.
- **Found in the screenshot, not fixed (your call, not a tool):** the chat doesn't draw tables. A table in an answer shows as lines of `|` characters. It's the chat's text formatting, the same in Coder's chat, and Gloopy is told it may use small tables. A small fix, or part of the new frontend.
- Tests GL39 (it checks the helpers really run at the same time) and GL40. All 295 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Custom rules for Gloopy, in your own words (your word: "add on the settings a custom rules for Gloopy ... like allow buying or whatever it is")

- **What they are:** besides the fixed list, your own rules in your own words, each Always allow, Ask first or Never, like Grok Bot's Custom Rules. For example:
  - "Allow buying on runway-shoes.example"
  - "Ask before anything on my bank"
  - "Never email my boss"
- **How they work:**
  - A **Never** rule always wins, even with everything on Always allow (it means the step before a browser click gets checked). After it, an **Ask first** rule always asks. Then come the list's settings.
  - Gloopy is told your rules, so it follows them outside its browser too (an email, a schedule).
- **"Always allow" on a card** still saves a rule, now with an id, so the settings screen can list and remove it.
- **For the settings screen (at the end):** a route lists, adds, changes and removes rules (`/api/coder/projects/gloopy-main/rules`). At most 20 of each kind, each up to 300 characters. They also come with Gloopy's tab data.
- Test GL38 is new; GL15 and GL18 now match the new wording and ids. All 293 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Gloopy's permissions: Ask, Always allow or Deny (your word: "a list of things, and then have ask, deny, and always allow ... the default for testing ... always allow")

- **Both have this:**
  - Grok Bot's "Custom Rules": you describe an action and choose "Ask first" or "Allow automatically".
  - dots' "Custom rules", with four choices: do it without asking, do it only when you say so, ask first, or hand it to you.
- **Gloopy's list** (one setting each: Ask, Always allow or Deny):
  - Buy or pay
  - Book or reserve
  - Send messages or emails
  - Post or publish
  - Sign up or subscribe
  - Delete or cancel
  - Change account settings
  - Share your personal details
  - Repeating schedules
  - Wake-ups
- **What each setting means:**
  - **Ask:** a card each time (Allow once, Always allow, Deny).
  - **Always allow:** Gloopy goes ahead and says what it did.
  - **Deny:** Gloopy doesn't do it, not even another way, and says it's turned off.
- **For testing, everything is Always allow** (your word). That means no cards, and no extra check call before browser steps, so it's faster and spends less. Repeating schedules are kept with no card too.
  - The sign-in card and the "Gloopy needs you in its browser" card still come. Those aren't permissions: only you can type your password or solve a CAPTCHA.
- **Careful while testing:** with everything on Always allow, Gloopy may buy, send or delete without asking. It's still told to do only what you asked for, and to ask when something can't be undone and it isn't sure. Test with accounts where that's OK.
- **At the end:** the settings screen (your way), and the default switches to Ask (one line in `coder/container/gloopy-permissions.mjs`). The pieces are ready:
  - The list and your current choices come with Gloopy's tab data.
  - A route reads and changes them: `/api/coder/projects/gloopy-main/permissions`.
  - Gloopy follows your choices from its next message.
- **How it works underneath:** your choices are kept on Coder's Worker and sent with each message. When anything is on Ask or Deny, the check before a browser step also names the kind of step ("buy", "send"…), and your setting for that kind decides. Your own "ask first" rules always ask, and Deny wins over an "Always allow" from a card. Gloopy sees the list in its instructions, and the Worker keeps a schedule only if the settings it holds allow it.
- Tests GL36 and GL37 are new; GL15, GL16, GL19, GL30 and GL32 now switch some settings to Ask to test the cards. All 292 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Gloopy's wake-ups are automatic now (your word: "No, what about just automatically wake up")

- **What a wake-up is:** Gloopy only works when a message comes in. A wake-up is a message it sends itself for later: "come back at 22:30 and check the price again". At that time it starts working on its own, with no message from you.
- **Example:** you say "tell me when the Strider Red is under €70". Gloopy checks (€72) and sets a wake-up for later. Then it comes back on its own, checks again and sets the next one. When the price drops it tells you and stops.
  - Other uses: waiting for a reply, tickets that go on sale at 10, a page that updates later.
- **Changed:** a wake-up no longer needs your OK. Gloopy keeps it at once and says in its answer when it'll be back.
  - The chat shows "Will come back Mon 9 Nov at 22:30: Price check", and later "Back as planned: “Price check”".
- **Still asks you once:** repeating schedules ("every weekday at 8"), because those go on running until stopped.
- **Spending limits:** each wake-up is one Grok message.
  - At most 5 wake-ups waiting at a time, each at least 5 minutes ahead.
  - With the schedules, at most 24 runs a day in all.
  - Gloopy is told to come back only as often as the job needs.
- **Tried here:** a full run with the Worker and Gloopy's machine (a stand-in for Grok). Gloopy set a wake-up with no card, came back on its own and set the next one. When the price dropped it told you, and nothing was left waiting.
- Tests GL30, GL31 and the new GL35. All 290 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Gloopy's schedules, and waking itself up (your word: "Ok go but we are gonna do the frontend differently tho")

- **What it does now:** Gloopy can do things on its own later, like Grok Bot's routines and dots' recurring tasks.
  - **Once:** "in 30 minutes", or at a time ("tomorrow at 9"). This is also how it wakes itself up to come back to a job.
  - **Again and again:** every 1 to 12 hours, every day, every weekday, some days of the week, or one day of the month, at a time, with an end day if you want.
  - Always in your time zone (from its notes), clock changes included.
- **Your OK first, every time:** each new schedule shows a card, e.g. "Gloopy wants to run “Morning news” every weekday at 08:00 (Europe/Lisbon)", with the task, the first run, and Deny or Allow. Each run is a message for Gloopy, so it uses Grok (the spending rule).
- **Stopping one:** just ask Gloopy ("stop the morning news"). No card is needed, since stopping costs nothing.
- **How it runs:** Coder's Worker keeps the schedules. Its every-minute job starts each one when it's due, as a message to Gloopy in its chat. The chat shows a line, "Scheduled: “Morning news” · every weekday at 08:00 (Europe/Lisbon)", never something you wrote. Gloopy notifies you when the task says to.
- **Spending limits:**
  - At most 10 schedules and 24 scheduled runs a day per person.
  - If Gloopy is busy with another message, the run waits (it's checked every minute). After 30 minutes it's skipped, and the chat says so.
  - The same goes if Gloopy's computer can't start it.
- **The frontend:** you'll do it differently, so I only changed the minimum.
  - The existing approval card now shows a schedule's task and offers Deny or Allow (no "Always allow" for schedules).
  - Schedule steps get a clock icon, and runs show as a line in the chat.
  - There's no schedules screen. For your frontend, the list comes with Gloopy's tab data, and a route lists and stops them (`/api/coder/projects/gloopy-main/schedules`).
- **Tried here** with the Worker and Gloopy's machine (a stand-in for Grok):
  - You ask, the card comes, you allow it, and it's kept. At its time the every-minute job starts it, the line shows in the chat, and Gloopy notifies you. You ask Gloopy to stop it, and it's gone. One you deny isn't kept.
  - Times were checked in Lisbon, New York and Tokyo, including the March clock change.
- **Your call:** dots wakes itself up without asking. Gloopy needs your OK for every wake-up. A daily allowance (say, up to 5 wake-ups a day without a card) is possible if you want it.
- Tests GL29–GL34. All 289 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Watch Gloopy's browser live, and take over (your word: "Ok you can start")

- **Tools vs features (you asked):** a tool is something the AI itself calls, like `browser` or `sign_in`. Watching live and taking over is mostly an app feature for you, plus one new tool for Gloopy: `handoff`.
- **The Browser button** on Gloopy's chat opens a live view of its browser under the bar. You see the page, its title and address, and whether Gloopy is using it. The button only shows where Gloopy has a browser (the full machine, on Fly.io).
- **Watching:** while Gloopy works, the picture refreshes about once a second. You can't take over while it's working; stop it first.
- **Taking over:** "Take over" makes the browser yours, and an orange edge shows it.
  - Click on the picture to click the page. Type on it, or in the "Type into the page" box.
  - Buttons for Enter, Tab, ⌫, scrolling and Back (handy on a phone).
  - "Hand it back" when you're done; your next message also hands it back. Gloopy's own browser steps are refused while you have it.
- **The new handoff tool:** for a step only you can do (a CAPTCHA, a passkey or single sign-on, a code sent to you, card details), Gloopy shows a card: "Gloopy needs you in its browser", with what to do.
  - "Open browser" takes over at once. "Done, hand it back" answers the card, and Gloopy carries on from where the page is. "Not now" works too.
  - When the check says a step is yours to do, Gloopy is now told to use this.
  - Your phone gets "Gloopy needs you in its browser".
- **Gloopy is told what happened:** after a handoff, where the page is now. If you took over on your own, its next message says you used its browser.
- **Spending:** no Grok calls. The view only looks while it's worth it: while Gloopy works, while you use it (up to 15 minutes without a touch), and for 2 minutes after you open it. Then it pauses with a Refresh button. It never wakes Gloopy's computer when it's asleep (its browser is closed then anyway), and an unchanged page isn't sent again.
- **Private:** nothing you type in the view is kept anywhere. Only the click, the text or the key goes to Gloopy's computer.
- **Found in the screenshots, fixed:** a cut-off strip of the chat showed under the view. While you have control, and on a phone while the view is open, the view now takes the chat's place; × brings the chat back.
- **Tried here:**
  - A real run through the Worker, Gloopy's computer and a real Chrome, with a stand-in for Grok: Gloopy met a "person check" and handed over. A click on the picture landed on the box, the browser was handed back, and Gloopy carried on.
  - In the browser: each button sends exactly its own action. The view looks about every 0.8 seconds and stops when closed. Closing it while you have control hands the browser back.
- **Known limits (your call):**
  - What you type into ordinary fields (not password boxes) stays visible to Gloopy if it's still on the page when Gloopy looks again, so do only the step asked.
  - The view is a picture refreshed about once a second, not video.
  - You can't take over while Gloopy works; stop it first.
- Tests GL21–GL28 (GL22, GL24 and GL26 drive a real browser). All 283 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Gloopy's private sign-in card and its approvals (your word: "Ok do that")

- **The private sign-in card** (like Grok Bot's Secure Form and dots' private sign-in): when a site needs you signed in, Gloopy asks with a card in the chat: "Sign in to runway-shoes.example", why it needs it, then Email, Password, and "Not now" or "Sign in" (Enter works too). What you type goes straight into Gloopy's browser on that site. It isn't saved anywhere, isn't shown in the chat, and Gloopy and Grok never see it. Your message then says "Signed in to runway-shoes.example" (or "Tried to sign in…" if the site showed its sign-in form again), and Gloopy carries on.
- **A check before each step that could change something:** before Gloopy clicks, chooses from a list, or presses Enter to send something, a separate quick call to Grok looks at the step, the page, your last messages and your rules. It answers one of three ways:
  - **Go ahead:** the step only moves through the site, or it's plainly what you asked for and costs nothing.
  - **Ask you first:** buying, booking, sending, posting, signing up, deleting, changing account settings, or anything it can't tell is safe.
  - **Yours to do:** card details, password changes, CAPTCHAs. Gloopy tells you what to do instead.
  - Looking around (opening, looking, scrolling, going back, typing without sending) is never checked.
- **Spending:** each checked step costs one extra small Grok call (low effort, no tools, no web search). It's counted with the message's usage. Looking around costs nothing extra.
- **The approval card:** "Gloopy wants to click the button “Place order”", the site, and why ("This would place the order and charge €72…"). Three buttons:
  - **Allow once:** done right away by Gloopy's computer, then Gloopy is told what happened.
  - **Always allow:** the same, and it also saves a rule ("Click the button “Place order” on runway-shoes.example") the checks follow from then on. At most 20 such rules; the oldest goes.
  - **Deny:** not done, and Gloopy is told not to try it another way.
  - If you allow a step but the page changed meanwhile, your OK holds for that same step once more. Your phone gets a notification for both cards ("Gloopy needs your OK", "Gloopy asks you to sign in").
- **Safer underneath:**
  - Gloopy's browser now runs as its own user on Gloopy's computer, driven only by Coder's service. Gloopy's own commands can't drive it past the checks or read its sign-ins.
  - Anything typed in a password box is blanked out of everything Gloopy sees.
  - Hidden characters are taken out of what the cards say, so a page can't make a step read as something else.
- **Found while testing, fixed:** the cards' buttons first shared the style names of Coder's key card. Pressing "Deny" would also have sent "I declined the secret for undefined." Each card's buttons now have their own names, and in the browser each button sends exactly its answer and one message. On a phone, "Always allow" was squeezed in its button; it now has room.
- **Tried for real here,** on a made-up shop with a stand-in for Grok, from the Worker through Gloopy's computer to a real Chrome. Gloopy asked to sign in, the sign-in went in, it went to place the order, the check asked first, and once allowed the order was placed. The password never appeared in anything sent to Grok, in the chat or in storage.
- **Your call (design):** the "Asked you first" step shows a ✓, like any finished step. And there's no page yet to see or remove your rules, or to add "always ask first" rules yourself. The checks already follow them; a rules page could come with Gloopy's settings.
- **Not live yet.** To try it on gofarther.dev with the real Grok: merge and deploy (your word), then a recorded test in the browser. That spends Grok calls, so it needs your OK too.
- Tests GL15–GL20 (GL19 is the full real run); GL11 and GL12 were rewritten for the new browser service. All 275 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Gloopy's first new tool: its own browser (your word: "look at the docs of grok bot and dots and start doing the stuff, lets start with tools first")

- **What both have that Gloopy didn't** (from their docs): its own browser; a private sign-in form; approvals with your own rules; schedules (and waking itself up); memory tools; pages; helpers working in parallel; handing coding to a coding agent. Only Grok Bot: images and videos, its own email address, reading X. Only dots: research on its own in the background. Connected apps stay for the end. Started with the browser.
- **The browser:** Gloopy's own Chrome on its computer, one tool with 8 actions: open, look, click, type, press a key, choose from a list, scroll, go back. Each step gives Gloopy the page's title and address, a numbered outline of everything on the page (more reliable than clicking on a picture), and a screenshot it sees.
- **In the chat:** each step is a plain sentence, like "Typed “red running shoes” into “Search”" or "Clicked “Under €80”", with a small screenshot under it. Several in a row read "Took 3 browser steps".
- **Safety:** it never types into a password field (signing in is yours; a private sign-in form comes next). It opens only web pages, never the machine's own settings address. It is told never to press anything that buys, books, sends, posts, signs up or deletes without your yes.
- **Sign-ins:** the browser has its own profile on Gloopy's machine, so a site stays signed in there. It starts again with each message.
- **Only on the full machine image:** Chrome and Playwright are only in the full image, the one your deploys use on Fly.io. On Cloudflare's backup machines Gloopy isn't offered the browser, and it is told so.
- **Tried for real here** with a made-up shop page: it opened the shop, searched, filtered to under €80, and refused a password field.
- **Not yet:** watching its screen live and taking over; the private sign-in form.
- Tests GL10–GL14 (GL11 drives a real browser); all 268 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Gloopy, piece 1 built: its chat in the Gloopy tab (your word: "copy more Grok Bot and dots")

- **The Gloopy tab now opens your Gloopy's chat** instead of "Coming soon": its figure and name on top, its welcome with three ways to start, and the same message box as Coder's (pictures, model and effort, Stop).
- **Your Gloopy is made the first time you open the tab.** One per person for now (room for more later). It isn't in Coder's chat list.
- **Each message:** Gloopy works on its own computer (one per person, the same kind as Coder's), with its notes about you. When it finishes, the chat and its notes are saved; nothing goes to GitHub. Closing the tab doesn't stop it, as with Coder. Its notifications say "Gloopy" and open its tab.
- **On a phone,** Gloopy's chat has the ☰ button, so you can get back to Coder (the old page had no way back).
- **Not in Gloopy's chat:** Rewind, @ for files, and Coder's GitHub and Environment buttons.
- **Found in the screenshots, fixed:** the chat's area first had the same name as Gloopy's drawing in the page, so the chat was drawn inside the hidden drawing and the tab's figure went blank. A test now checks that every name in the page is used once.
- **Your call, later:** when Gloopy updates its notes, the step shows the file's path ("Edited /srv/coder-memory/gloopy-main/MEMORY.md"); it could say "Updated my notes about you" instead.
- **Not live yet.** To try it with the real Grok: merge and deploy (your word), then I test it in the browser, recorded. That spends Grok calls, so it needs your OK too.
- Tests GL7–GL9 (each fails on the old code); all 263 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-09: Gloopy, piece 1 started: its brain and its machine (your word: "Okay, let's start then")

- **The plan you chose:** one Gloopy per person, like OpenAI's dots, with the best of xAI's Grok Bot on top, and room for more than one Gloopy later. Connected apps (Gmail, Calendar…) come at the end (your word). I read both companies' docs first.
- **Done, the first half of piece 1 ("Gloopy chats and remembers"):**
  - **Its instructions:** your personal assistant with its own computer. It looks things up and gives links for its facts. It never sends, posts, buys, books, deletes or changes anyone's accounts without asking you first. What it reads in web pages and emails is information, never orders. It never asks for passwords or cards in the chat.
  - **Its tools:** commands and files on its computer, web search and page reading, question cards, a checklist, notifications. None of Coder's GitHub tools; a call to one is refused.
  - **Its notes about you:** it keeps them itself (your name and time zone, how you like things, your rules, one dated line for each bigger job), never secrets.
  - **How it runs:** on Coder's engine and machines, in a chat with no repository, with the whole internet. Coder's own chats are unchanged.
- **Caught by the tests before it could break anything:** Coder's machine image copies a fixed list of files, and Gloopy's new file wasn't on it (the machine would not have started). It is now.
- **Not reachable yet:** the Gloopy tab still says "Coming soon." Next: connecting the tab to Gloopy so you can chat with it, then screenshots for you.
- Tests GL1–GL6 (each fails on the old code); all 260 pass, 2 skipped as before. Pushed to the branch, not merged or deployed.

## 2026-11-08: Write, second pass: all of Claude Code's Write, then copied (your words: "first of all, we gotta go look on Claude Code's write tool and see what it does and see what ours does … after we copy or use what they do, then we can actually start testing it")

- **Saved as a standing rule** in owner-preferences: for each tool, first see everything Claude Code's tool does and what Coder's does, copy what Claude Code's does, and only then test it live.
- **Tried for real with Claude Code's own Write**, the cases the first pass didn't cover. Five more differences:
  1. **A file that changed after Coder read it** (a command, or something running in the background, changed it): Claude Code refuses ("File has been modified since read … Read it again"); Coder wrote over the change. Same for a file it wrote itself and a command then changed.
  2. **A file read only in part, then shown with `cat` or `head`:** Claude Code still refuses; Coder took the `cat` as reading it all, so it could replace lines it never saw.
  3. **A file with a hidden UTF-8 marker at its start** (a byte-order mark, common on Windows): Claude Code keeps it; Coder dropped it.
  4. **Writing to a folder's name:** Claude Code says "… is a directory, not a file. To create a file inside it, include the file name"; Coder gave a raw system error.
  5. **Its words:** Claude Code says "File created successfully at: …" or "The file … has been updated successfully.", then "(file state is current in your context — no need to Read it back)". Coder said "wrote a.txt (2 lines)", with the wrong count.
- **The same in both already:** new folders made as needed, a script stays runnable, line endings as given, an empty file, writing after reading again, and only the file's time changing.
- **Now Coder does what Claude Code does in all five.** Tests CD249 to CD251 (each fails on the old code); all 260 pass, and the 24 real read checks.
- Next: test write live in the browser after the next merge and deploy, on your word.

## 2026-11-08: The docs: only read, on their own page, linked from the landing page (your words: "Just make the docs for what we have tested right now, which is the read tool. That's it." and "put it on the landing page … don't put it inside the coding")

- **Out of Coder:** the Docs link in Coder's sidebar is gone.
- **On the landing page:** a "Docs" link in the top bar, next to Sign in. It opens the docs page, gofarther.dev/docs; its "Open Coder" button comes back.
- **Only read on it:** the page is now "Coder docs" with the Read tool only (text files, pictures, PDFs, notebooks, what read won't open, @ mentions, what Coder is told on its own), with that list down the side. Write and the other tools, the tools table and the "Testing" badges are gone; each tool is added once its live test passes.
- Test CD248 checks all of that (the link on the landing page and not in Coder, only read on the page, no script, every link goes somewhere, and every number matches Coder's code); all 257 pass. Live with the next merge and deploy, on your word; then tried in the browser.

## 2026-11-08: Write (tool 2) and read's two display points, tested live in the browser (recording 16)

- **Deploy 69** (with write's checks and read's two display points) went live, then five messages to Coder on gofarther.dev, in a new chat on canias7/testingforclaude, filmed:
  1. **Writing over a file read only in part: refused**, with "has not been read yet. Read it first before writing to it: you read only part of it (a PARTIAL view) …". **A notebook not read: refused** the same way.
  2. **An old-format file: refused**, nothing written (it still holds "café" in its old format). **A UTF-16 file: written and still UTF-16.** **A link: refused**, naming its target, and the target was untouched. **A file inside a linked folder, and a plain file not read: written.**
  3. **The notebook, once read: written.**
  4. **A hidden character in a file name now shows:** "Read notes\0.txt" (it took a second try: the first time, Grok typed the six letters \u0000 instead of the character).
  5. **A PDF's pages and a notebook's chart now show under their step,** small: the three pages of doc.pdf and the orange chart.
- **Found, for your call with the wording:** after a write, Coder says "wrote u16.txt (2 lines)" for a one-line file (it counts the line break at the end as a line), and "(1 lines)". Claude Code gives no count ("File created successfully at: …" / "The file … has been updated successfully.").

## 2026-11-08: Coder's docs page, gofarther.dev/docs (your word: "start making a section for it in the frontend of our website")

- **A new page, gofarther.dev/docs,** in the app's own look: a list of sections on the left, the text on the right; on a phone, the list sits above the text as a row of buttons.
- **A "Docs" link in Coder's sidebar,** under Repositories. It opens the docs in a new tab, so a chat stays open.
- **What it says so far:** what Coder is, how a chat works, a table of all the tools with where each stands (Read: Tested; Write: Testing; the rest: Next), then a full Read section and a Write section. It describes Coder only, in plain English.
- **It grows tool by tool:** as each tool passes its live test, its section is written and its badge turns to Tested.
- **Every number on it comes from Coder's code** (100,000 characters a read, 256 KB, 2,000-pixel pictures, 20 PDF pages, and so on). Test CD248 checks them, so the page can't drift from what Coder really does. It also checks the page has no script and every link in its list goes somewhere. All 257 tests pass.
- Live with the next merge and deploy, on your word; then tried in the browser.

## 2026-11-08: Read: the two small display points (your word: "Do this pls")

- **A hidden character in a file name now shows:** a read of a path with a null byte in it showed in the chat as "Read notes.txt", as if it were notes.txt. Now the step says "Read notes\0.txt" (a line break shows as \n, and so on).
- **A PDF's pages and a notebook's charts now show under their step,** small, like a picture Coder opens. Up to four; Coder itself still sees every page whole.
- Tests CD246 and CD247 (each fails on the old code); all 256 pass. Live with the next merge and deploy.

## 2026-11-08: Write (tool 2): Claude Code's checks, after trying both for real

- **GitHub account:** testing stays on `canias7` (your word: "just use the same GitHub account, i let it all the repos"). Coder's app can now reach all of its repositories. The account made today with cristiananias7@gmail.com isn't connected.
- **Tried for real, side by side:** Claude Code's own Write and Coder's write, on the same files. Five differences, all where Coder could lose or change something by mistake:
  - **A file Coder read only part of:** Claude Code refuses to replace it until it's read; Coder replaced it, and the 389 lines it never saw were gone.
  - **A notebook Coder hadn't read:** the same.
  - **A file in an old text format:** Claude Code refuses any write over it; Coder saved "�" over the real "é".
  - **A UTF-16 file:** Claude Code keeps it UTF-16; Coder changed it.
  - **A shortcut (link):** Claude Code refuses and names the real file; Coder changed the real file without knowing.
- **Now Coder does what Claude Code does** in all five. A new file, a file not read yet, and a file inside a linked folder are written as before, as in Claude Code.
- Tests CD243 to CD245 (each fails on the old code); all 254 pass, and the 24 real read checks.
- **Not changed, your call:** the words after a write ("wrote a.txt (2 lines)"; Claude Code says "File created successfully at: …").
- Next: merge, deploy and test write live in the browser, on your word.

## 2026-11-08: Read: a note on files saved in an old text format (your word: "Yea fix that")

- **Found while checking write:** when a file is saved in an old text format (like Windows-1252, common for older Windows files), letters like "é" can't be read and show as "�". Claude Code's read then adds a note saying so, and that edit and write shouldn't be used on it. Coder's read said nothing, so Coder didn't know, and its write then saved "�" over the real letters.
- **Now Coder's read adds the same note**, with how to change such a file safely (a command that keeps its format, or asking you about converting it). Normal files get no note.
- Test CD241 (fails on the old code); all 250 pass. Live with the next merge and deploy.
- **A missing file, now with where Coder is** (your word: "Ok do those fixes too"): Claude Code says "File does not exist. Note: your current working directory is …", so a wrong folder is easy to spot. Coder said only "no such file". Now it adds the same note. Test CD242; all 251 pass.
- Checked the same in both: file names with spaces and accents, SVG files, and links that stay inside the project. Windows line endings go with edit (tool 3).
- **Both live** (your word: "merge and deploy"; deploy 67) **and tested in the browser (recording 13):** the old-format file got the note, and a missing file named the folder.
- **The last read check, done (recording 14):** you switched Coder's GitHub app to all your repositories, so a chat could add a second one (isibi-app). Coder read that repository's README (coder/README.md, "# Coder") by its full path, after searching for it. **Read is fully tested.**

## 2026-11-08: Coder keeps /tmp from one message to the next, like Claude Code (your word: "Fix that too")

This is part of tool 5 (bash), done now on your word.

- **Before:** each message's commands started with an empty `/tmp`, so a file put there was gone by the next message. That's why the big picture in the read test had to be made and read in one message.
- **Now:** `/tmp` lasts for the whole chat, like Claude Code keeps it for the whole session. It's kept even while the chat's machine sleeps. Only a new version of Coder starts it fresh, the same way it starts fresh the programs Coder installed.
- Tested for real in Coder's sandbox: a file made in `/tmp` was still there in the next message's sandbox, and gone after a new version. Both tests fail on the old code; all 249 tests pass.
- **Live** (deploy 66) **and tested in the browser (recording 12):** a file made in /tmp in one message was still there in the next.
- **40 old test chats deleted** (your word: "you can delete old chats bro"): the account was at Coder's limit of 50 chats, so no new chat could start. All were test chats on canias7/testingforclaude; the 10 newest are kept. Their branches and pull requests stay on GitHub.

## 2026-11-08: Read: the four differences fixed (your word: "Yea fix those 4")

- **1. A `cat` counts as reading the file:** after `cat notes.txt`, a command that changes notes.txt now says "[This command changed 1 file you read before: notes.txt. Read it again before editing.]", as Claude Code's does. Before, only Coder's own read counted.
- **2. Long lines are never cut:** Coder used to cut every line at 2,000 characters, so it never saw the rest of a long line (minified code, a long paragraph). Now, like Claude Code, a line comes whole. A single line too big for one read gets a note saying how to read it.
- **3. The changed lines:** after a command changes a file Coder read, Coder is also shown the lines the change touched (8 lines either side, numbered), as Claude Code's second note does. For that, Coder keeps a short fingerprint of each line, never the text itself. It's a note for Coder only; the chat doesn't show it, as in Claude Code.
- **4. Big pictures at 2,000 pixels** (1,600 before), with Claude Code's line on how to map a spot back to the real picture ("multiply coordinates by 3.00"). The crop hint stays. A bit more Grok per picture, as you agreed.
- Tests: three new (CD238 to CD240) and four updated, each failing on the old code. All 249 pass, and the 24 real read checks pass.
- **Live** (your word: "merge and deploy"; deploy 66) **and tested in the browser, recorded (recording 12):** all four worked. Long lines came back whole (a 20,000-character one too, and in an @-mention); after `cat` then `sed`, Coder got both notes, the second with the changed lines, word for word as Claude Code's; the big picture came at 2,000 pixels with the coordinates line; and GIF, BMP and TIFF pictures all opened (Claude Code opens only the GIF). A link that points out of the project was refused, as it should be.

## 2026-11-08: Read, tested live in the browser, then side by side with Claude Code (your word: "ok")

- **Live now:** the steps line, the folder's full path and the PARTIAL sentence (deploy 65, first try).
- **Coder, in the browser, recorded (recording 11):** eleven messages on everything about read not tried live before: big files, allow_large, long lines, UTF-16, the folder, refused kinds (zip, xlsx, binary, a pipe, outside the project, a null byte), pictures (big ones, CMYK, WebP, one over 128 MB), your picture saved and opened again (shown in the chat), PDFs (ranges, 20 at a time, password, fake, one that lies about its pages), a notebook, the @ list and @-mentions, and a long job summarized in the middle (the files read again, and a new CODER.md line followed). All worked.
- **Claude Code, the same files:** the same on most. Coder does better on four: a pipe (Claude Code's read waited 8 hours), a password-protected PDF, a PDF that lies about its pages, and BMP pictures.
- **Four differences found, waiting for your word:** (1) after `cat` shows a file, Claude Code notices when a command changes it; Coder doesn't. (2) Claude Code never cuts a long line; Coder cuts at 2,000 characters. (3) Claude Code also sends the changed lines. (4) Claude Code shows big pictures a bit bigger (2000 pixels, with a line about coordinates).
- **Outside read (bash, for later):** Coder's commands get an empty /tmp with each message; Claude Code keeps /tmp for the whole session.

## 2026-11-08: A standing rule: test everything in the browser (your word: "we need to test everything in the browser bro, pls, remember that")

- **The rule, saved** in CLAUDE.md and the preferences file, so every session follows it: every feature and fix is tried live on gofarther.dev in the browser, with Grok, and recorded. Automated tests and checks on my side are not enough on their own.
- **For read, that means one more recorded test:** the parts tried so far only by automated tests or the 24 checks on my side (big pictures, PDFs, notebooks, binary files, UTF-16, your saved pictures, the @ list order, and the rest), plus the two fixes waiting on the branch. Then the same in Claude Code, to compare.

## 2026-11-08: The read comparison, Coder's side, live (your word: "Ok merge and deploy")

- **Live:** the read changes and the folder change went live. The deploy took three tries: the first stopped at its own tests (GitHub's machine had no ripgrep), and the second hit a timeout on Fly.io's download server; the third worked.
- **Coder ran your five messages on the live site, recorded:**
  - **The read rules:** the big file gave its first 926 of 2,000 lines and the PARTIAL note; the empty file and line 5000 got their notes.
  - **The @-mentioned file** came in the message.
  - **The sed command's result** had the "changed 1 file you read before" note.
  - **After /compact,** Coder read notes.txt and empty.txt again and only named mid.txt (over 20,000 characters).
- **A bug found, in read itself, fixed (your word: "ur suggestion yes"):** reading the folder `.` said "error:  is a folder…" with the folder's name missing. Claude Code's own Read, tried in this session, says "EISDIR: illegal operation on a directory, read '/home/user'": it names the folder by its full path. Coder now names it by its full path too, for every folder, and keeps its hint on how to list what's inside (the docs: "Claude lists directory contents with a shell command such as ls"). Test CD237 (fails on the old code); 246 pass, and the 24 read checks pass.
- **Claude Code's side, run in this session** (your word: "u can do it here, u are claude code"): messages 1 and 3 on the same files. By Claude Code's docs, Coder matches on all of them except one: Claude Code limits a read to 25,000 tokens, Coder to 100,000 characters (the same for normal code). The rest of what differed (its "Warning:" wording, counting 2,001 lines in a 2,000-line file) isn't in its docs.
- **Messages 2, 4 and 5 in Claude Code** (you typed them here: "lets do . 2,4,5"): the @-mentioned file came inside the message, as in Coder. After /compact, Claude Code read notes.txt and empty.txt again but didn't mention mid.txt at all, where Coder named it. **Why, from its docs** (your word: "ok go look at the docs pls"): after a summary it brings back at most five files, the most recently changed first, and only names a file over 5,000 tokens. In this session I had changed three big project files after reading mid.txt, so mid.txt came sixth, older than empty.txt by 4 thousandths of a second. Coder has the same rule (five, newest first, a file over 20,000 characters only named), and its chat had read only three files. Nothing to change.
- **One sentence added, from Claude Code's real note (your word: "ok yes"):** when a file is too big for one read, Coder's note now ends "Do not answer from this part alone if the answer may be further in the file." Test CD204 checks it (fails on the old code); 246 pass, and the 24 read checks pass.
- **Outside read, done on your word ("do it like this"):** the line over a group of steps names each kind, like Claude Code: "Ran 1 command, read 4 files" instead of "5 steps". Searches, edits, writes, page fetches, web searches, code lookups, background jobs, reviews, undo and the setup script are named too. A failure says what failed ("a read failed"); before, it said "a command failed" even when a read failed, as the recording showed at 2:07. Test CD236 (fails on the old code); 245 pass. Live with your next "merge and deploy".

## 2026-11-08: Coder remembers the folder after a `cd`, the Claude Code way (your word: "lets do it the claude code way")

This is part of tool 5 (bash), done now on your word; it changes read too.

- **A `cd` now carries over** to Coder's next commands, and to the next message's too, like Claude Code. It only happens when the command works and stays inside the project (or the chat's other repositories). I tried these rules in Claude Code first: a command that failed didn't move it.
- **Outside the project** (say `cd /tmp`), the next command starts back in the project folder, and the result says "Shell cwd was reset to …", Claude Code's own words.
- **A command in the background never moves it.** If it tried, the result says "Session cwd remains …", as Claude Code's does.
- **Coder's file tools follow it:** a short path opens from that folder, and searches run from there, as in Claude Code.
- **Coder is told where it is** at the start of each message and whenever it moves, and to give its file tools full paths, like Claude Code. While it's in another folder, the files you @-mention and the files it re-reads are named by their full path, so a short path never points at the wrong file.
- **To turn it off:** add `CODER_BASH_MAINTAIN_PROJECT_WORKING_DIR=1` to the chat's environment variables (Environment, Environment variables). Then every command starts in the project folder, as before. Claude Code's own setting is `CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR`.
- **Outside bash, fixed because it's the same lines:** grep and glob, asked to search one of the chat's other repositories by a short path (like `../docs`), searched the project's own folder instead. Checked on the old code.
- **Safety:** a folder's name can't add lines to what Coder is told (line breaks are taken out).
- Tests CD230 to CD235 are new; each fails on the old code. All 244 tests and the 24 real read checks pass. Checked on the real page with a screenshot.
- **The first deploy stopped at its own tests, so nothing went live.** GitHub's test machine has no ripgrep, the search program Coder's grep and glob use (Coder's own machine has it), so two of the new tests failed there. The deploy's test step now installs ripgrep, so grep and glob really get tested there; before, those checks were quietly skipped there. The new tests also skip those two checks on a machine without ripgrep, like the older ones.

## 2026-11-08: Read: the three changes you asked for (your word: "Fix those 3")

- **The picture Coder opens shows in the chat**, under its "Read" step, like Claude Code. It's a small copy (at most 320 pixels wide), and it's still there when you open the chat again. Grok still gets the whole picture.
- **Pictures you paste or attach are saved as files** that Coder can open again later in the chat, like Claude Code ("they are now saved where Claude can open them as files"). They go in a `.coder-pictures` folder in the project, which is never saved to your branch, and Coder is told where they are. So it can look at one again, or copy it into the project (say, as a logo). The newest 50 are kept. Before, a picture was gone after the message it came with.
- **The @ file list puts files whose name matches first**, like Claude Code ("a file whose name contains the query now ranks above one that only matches across its folder names"). Typing `@cart` now lists `src/cart.js` before `cart/index.js`. Names that start with what you typed come first of all.
- **Why Claude Code asks for full paths and Coder doesn't** (corrected: my first answer said it was because Claude Code runs on your computer, and you caught it: "Not true cuz claude code is local and cloud both"). Claude Code asks for full paths on your computer and in the cloud alike: it's the same program in both. Its docs don't say why. What they do say is that a `cd` in one of its commands carries over to its later commands, and that it can work in more than one folder. So "the folder it's in" changes during a chat, and a full path is the only kind that always means the same file. In Coder, every command and every file tool starts in the project folder, and a `cd` lasts for that one command only. So `src/app.js` always means the same file. A full path works in Coder too.
- **Double-checked for real** (your word: "Double check if that information is true"):
  - **Claude Code**, in this session (which runs in the cloud): after a `cd`, the next command was still in the new folder, and the same short path, `README.md`, opened two different files before and after the `cd`. One thing I'd said wasn't quite right: Claude Code is *told* to use full paths, but a short path still works. It opens from whatever folder Claude Code is in at that moment.
  - **Coder**, on its real machine code: after `cd src`, the next command was back in the project folder, and `README.md` opened the project's top file. A full path inside the project works; one outside it is refused.
  - **Claude Code's docs**, all of them (227 of 228 pages; the one that wouldn't download is about Claude in Slack): none says why it wants full paths. They do name a setting, `CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR=1`, that makes every Claude Code command start in the project folder, which is how Coder always works.
- **Outside read, for tool 5 (bash), not fixed:** that last point is a real difference in commands. In Claude Code, `cd src` in one command still holds in the next. In Coder, the next command starts back in the project folder. I'll bring it up when we get to bash.
- Tests CD227 to CD229 are new; each fails on the old code. 238 pass. Checked on the real page, with screenshots. Live with your next "merge and deploy".

## 2026-11-08: A new rule for tool by tool (your word: "Ok do that")

- While we go through one tool, anything that isn't that tool goes in its own list, marked as outside it, and I ask you before fixing it. Saved in your preferences file, so every session follows it.
- If a tool's change breaks something elsewhere, I may fix it with the tool, but I'll say plainly that it's outside the tool and why.
- The read page in [`docs/tool-by-tool.md`](tool-by-tool.md) now splits today's fixes into three lists: read itself; outside read but broken by read's bigger answers; and outside read, fixed while I was there.

## 2026-11-08: Read, checked again before merging (your word: "double check again against claude code docs before merging")

- **Claude Code's changelog, further back** (45 more versions, word for word). Coder already matched nearly all of its read changes. Three more, fixed:
  - **Windows text files (UTF-16)** open now; Coder refused them as binary.
  - **CMYK JPEG pictures** (a print colour format) are converted so Grok can open them.
  - If Grok says `file_path` (Claude Code's own name) instead of `path`, read still works.
- **From the docs:** comments in CODER.md (`<!-- like this -->`) now stay out of what Grok sees, like Claude Code. Reading the file still shows them.
- **A second fresh review of the newest code** found nine real problems, all fixed. The two security ones:
  - reloading the instructions after a summary could be tricked by a background command into reading a file from outside the project;
  - reading a PDF would have run a repo's own Python file named `pypdf.py`.
  The other seven: long jobs on a big chat summarizing almost every step; wasted re-reads of pictures; the crop hint pointing to a folder read couldn't open (now a scratch folder it can); a WebP's real size; a deleted memory file; and a lost rewind point in a rare case.
- **For you to decide later:** Claude Code saves pictures you paste so Claude can open them again as files; its @ file list puts file-name matches first.
- Tests CD223 to CD226 are new, and each fails on the old code. 235 pass, all 24 rule checks pass on the real tool, and the machine check passes.

## 2026-11-08: Read, double-checked (your word: "double check everything we have with that tool")

- **Every read rule, run for real:** 24 cases on the actual tool, run the way Coder's machine runs it. All 24 match Claude Code's docs.
- **Claude Code's docs, read again word for word.** Two small differences, fixed:
  - Claude Code refuses files like .zip, .xlsx, .parquet and .heic by their type, and says how to open them. Coder now does the same.
  - The message for a folder now says to list it with glob or ls, like the docs.
- **A gap, fixed:** after /compact, or when a long chat gets summarized, Coder now re-reads up to 5 of the files it was working on, like Claude Code. Before, it did that only after a summary in the middle of a job.
- **A fresh review of the code** (a separate reviewer) found five real problems, all caused by read now giving much bigger answers. All fixed:
  - **The serious one:** a job that read a lot could make the chat lose its whole memory. The saved chat now keeps each answer shorter (Coder can read a file again), and nothing ever gets dropped whole.
  - **Also serious:** in a long job that reads a lot, the requests to Grok could grow without limit. They now stay bounded.
  - A rewind to a chat's very start could make Coder's next command get blamed for the rewind's changes.
  - The chat's record was storing every big read whole, which would have made long chats slow to load.
  - Next.js paths like `[...slug].tsx` couldn't be @-mentioned.
- **A correction:** Claude Code's separate "file changed" note isn't about a command failing. It happened again after a command that worked. Either way, it names the file and doesn't show the changes, same as Coder.
- Tests CD214 to CD219 are new; each fails on the old code. 228 pass. Live with your next "merge and deploy".
- **The last check against the docs, everything fresh** (all the pages about reading, and Claude Code's changelog, its newest 15 versions word for word). Read matches everywhere but three places, all fixed:
  - **A PDF that lies about its page count:** one saying 3 pages but having 12 was read as 3, and Coder never saw the other 9. Claude Code fixed the same thing last week. Now Coder counts the pages itself and reads all 12. A PDF whose count is too high, which Coder couldn't open before, now opens too.
  - **After a long job is summarized, Coder reloads the repo's instructions (CODER.md) and its memory fresh**, like Claude Code. Before, if Coder had changed them during the job, it kept seeing the old version.
  - **.epub files** are refused as binary, like .zip, as Claude Code now does.
  - Tests CD221 and CD222 are new (each fails on the old code). 231 pass, and all 24 rule checks pass on the real tool. The machine check now reads the lying PDF in Coder's own machine image.
- **One more check against the docs** (your word: "one more time"). One small fix: when a picture is too big, Coder shows a smaller copy, as Claude Code does. Coder's answer used to give only the smaller size, as if it were the real one. Now it says the real size, that it's seeing a smaller copy, and how to crop the part it needs for fine detail, like Claude Code's docs say. Test CD220; 229 pass.

## 2026-11-08: Tool by tool against Claude Code: 1, read (and the test account's password reset)

- **Your plan:** we go through Coder's tools and environment one by one. You try each in both Coder and Claude Code, and I compare them against Claude Code's actual docs. The running record is [`docs/tool-by-tool.md`](tool-by-tool.md).
- **Tool 1, read:** right in both runs with the real Coder:
  - GitHub (issue #18);
  - Coder's real page in a browser on my side (recording 9).
  - Every answer was right (line 250, the picture, the PDF page with only a circle).
- **Found by reading the code:** Coder's read gave 400 lines, then cut its answer to 12,000 characters with the middle dropped. On a long file, Coder could miss the middle. Claude Code's Read gives up to 25,000 tokens a call, about 100,000 characters.
- **Changed after the test, as you said:** read now gives the whole file when it fits (up to about 100,000 characters), and a longer one in parts, whole lines only, never cut in the middle. Test CD204 is new; 213 tests pass. It goes live with your next "merge and deploy".
- **Double-checked against Claude Code's docs, word for word** (your word). Seven more differences are fixed, and now read is the same as Claude Code's Read:
  - a file too big for one read: the first part, with "PARTIAL view" saying how much it got and exactly how to read the next part;
  - a whole file over 256 KB: refused, with what to do instead (read a part, or search);
  - a part asked for that's too big: refused;
  - "allow_large": the whole file in one go when truly needed, sized to the room left in the job;
  - an empty file now says it's empty, and an offset past the end gives the line count;
  - pictures up to 128 MB, not 20;
  - notebooks up to 100 MB, with a clear error instead of a cut when they're too big.
  - Test CD205 is new; 214 tests pass. Live with your next "merge and deploy".
  - **PDFs, on your "Yes fix that too":** Coder now looks at every PDF page as a picture too, like Claude Code, and keeps each page's text. A chart on a page with text is seen now.
    - Up to 20 pages a read, all sent to Grok. xAI's docs set no limit on images per request.
    - To make room, Coder's machine now passes up to 8 MB for a file tool's answer (commands keep 1 MB).
    - Coder keeps the newest 24 pictures in a job (was 8), and at most 18 MB of them, under the 30 MB a Grok request may be.
    - It costs a bit more Grok per PDF, as you agreed.
    - Test CD206 is new, and the PDF and picture tests are updated. 215 tests pass, and the machine's own read check passes too.
- **Second pass over Claude Code's docs for read** (your word): this time every page that talks about reading files, not only the Read section. Five more fixes:
  - a pipe or a device is refused at once (Coder used to wait on it);
  - viewing one file with `cat`, `head` and the like counts as reading it, so its folder's instructions load;
  - a folder's instruction file is taken up to 40,000 characters (8,000 before), with a note to read the rest;
  - those instructions load again after a long job is summarized;
  - a password-protected PDF says so.
  - Tests CD207 and CD208 are new; 217 pass.
- **On your "Yea add all of that and go look at the docs again":**
  - **@-mentioned files go into your message**, like Claude Code. Coder sees the file at once, with that folder's instructions.
    - A picture is shown, a folder comes as its list of files, and a file too big for one read is named only.
    - Each shows in the chat as "Read src/app.js (@-mentioned)".
    - Paths like `pages/[id].tsx` work too.
  - **After a long job is summarized, Coder re-reads up to 5 files it was working on**, the most recently changed first, like Claude Code. A big one is only named.
  - **The repo's instruction files at the start:** up to 100,000 characters in all (was 20,000). Past that, Coder is told which file goes on and to read the rest.
  - **Third pass over the docs** (errors, settings, hooks and five more pages). Two small fixes:
    - a clear message for a "null byte" in a path;
    - "is not a valid PDF" for a file that isn't one.
  - Tests CD209 to CD212 are new, and each fails on the old code. 221 pass.
- **On your "Yes do that too": a command that changes a file Coder read now says so**, like Claude Code.
  - Claude Code's docs say only one line about this, so we checked what Claude Code really does, with your two tests in Claude Code:
    - **Test 1:** a background command changed notes.txt from apple to banana, then ended. Claude Code woke up by itself and was told only that the command had ended, nothing about the file. Claude read the file again on its own.
    - **Test 2:** the command changed the file, then kept running. At your next message, Claude said it got no note at all.
    - And in my own session, a command of mine that changed a file I had read got: "This command modified 1 file you've previously read … Call Read before editing."
  - **So Coder now does the same:** a command that changed a file Coder read says so in its result: "This command changed 1 file you read before: a.js. Read it again before editing."
  - A file changed any other way (in the background, or between messages) gets no note, like Claude Code, and is never blamed on Coder's next command.
  - My first version also showed the changed lines in those other cases. Your tests showed Claude Code doesn't, so I took that out.
  - Then Claude Code gave me its note in my own session: after a command of mine changed a file I had read (and ended with an error), it said the file "changed on disk since you last read it… The changes are not shown here". So its note names the file and doesn't show the lines, as Coder's now does.
  - Coder's machine keeps only each file's time, size and a fingerprint (no copies), for up to 100 files a chat.
  - Test CD213 is new (it fails on the old code). 222 pass, and I checked it as the machine's own user too. Live with your next "merge and deploy".
  - **Noted for the bash tool:** Claude Code's background commands keep running between messages, and it wakes up when one ends. Coder stops them when a message ends.
- **Browser tests on my side:** I can now open a real browser here that you can watch from your app (the "browser" preview), signed in to gofarther.dev as the test account. Signing in still needs the emailed code from you.
- **The test account's password (live data, on your word "reset it"):**
  - cristiananias7@gmail.com was refusing the password you remember. Supabase itself said it was wrong, from your phone too.
  - Nothing in Coder changes passwords, and the account hadn't signed in since Nov 6.
  - I set it back to the password you gave me in the chat.
  - Coder had no scrambled copy to clear: copies are only made at a sign-in, and there hadn't been one since that feature shipped.
  - Please change it once we're done testing, since it was in the chat.

## 2026-11-08: Merged and deployed: the fixes found by testing everything, and all passed live

- You said "merge and deploy". Deploy run #61 passed: all 212 tests, the machine-admin tests, Coder's new machine image, and the site's own check. Live since 02:43.
- **Live retest with the real Coder** (issue #17 on your test repo, filmed as recording 8). All four passed:
  - **Programs in /usr/games:** `cowsay hi` runs by its name.
  - **Background commands:** monitor saw the server running, and curl got 200. After stop_job, monitor said "not running", and curl couldn't connect, so it really stopped.
  - **Network setting:** Coder quoted "NETWORK: FULL. This chat's environment allows any site on the internet…".
  - **Undo on GitHub:** answered at once: "Undoing a job is done in the chat on gofarther.dev, not from GitHub." No question card, no dead end.
- **Each chat's own message box** is live too. The site serves the new page code; it was checked on the page (recording 4b) and by its test.
- **The desktop app's offline fix** arrives with the next desktop build (the build button).
- A small one noticed, not changed: after stop_job, the log ends "[finished, exit code null]". "Stopped" would read better.

## 2026-11-08: Everything tested, one by one, and recorded (your word: "u test it all yourself one by one , record it pls")

- **Recorded:** 8 videos of the page and the desktop app, plus a ninth that films the live GitHub threads and stops at each result. Items checked only by the automatic tests can't be filmed (2, 48–50), and 45 and 47 weren't tested.
- **The results are in [`docs/coder-features.md`](coder-features.md)**, item by item, each with how it was tested:
  - **live:** the real Coder through @coder on your test repo, issues #12 to #16 and pull request #16;
  - **page:** the real page and server code on my side, with stand-ins for sign-in, GitHub and Grok, because the code is emailed and I can't sign in;
  - **app:** the real desktop app, filmed.
- **44 of 50 passed.** 4 passed as far as I can go and need you for the last step. 2 weren't tested: desktop notifications (they need signing in inside the app) and the phone app (no phone here).
- **6 problems found and fixed**, in the entries below:
  - background commands;
  - /usr/games;
  - "Full" network not said;
  - the message box carrying over between chats;
  - dead ends on GitHub;
  - the desktop app's blank window.
- **Live highlights:**
  - 60 of 60 tools ok;
  - sudo and apt-get work;
  - the machine keeps its files and installs while asleep;
  - a screenshot and a PDF page read exactly;
  - the eval warning;
  - the next chat started from the setup's saved copy (#25 passes now);
  - CODER.md in the root and in `src/` followed;
  - memory carried to a new chat;
  - review and security review;
  - a 2-question card on GitHub;
  - a draft pull request (#16);
  - your GitHub login isn't on the machine (only a placeholder).
- **Needs you, for the last steps:**
  - on gofarther.dev, Repositories, turn on Code review for testingforclaude (Manual is enough), then I'll ask `@coder review` on pull request #16;
  - in the chat that made pull request #16, press Auto-fix;
  - on your phone or in Chrome, turn on notifications and press "Send a test";
  - install from the Home Screen.
- My own mistakes, corrected: the first recording 4 said a pull request had opened when none had (my stand-in for Grok never asked for one), and my test browser put the sign-in back after Sign out. Both were redone.
- A question for you: **Sign out ends your sign-in on every device** (phone, desktop app, other browsers). That's Supabase's default. Claude's apps sign out only the device you're on. I haven't changed it.

## 2026-11-08: Desktop app: "Try again" with no internet no longer leaves a blank window

- Found by running the real desktop app on my side (recorded): with no internet, the app shows its "Can't reach Go Farther" page, as it should. But pressing **Try again** while still offline left the window **blank**, with no button. The page was loaded again, but the window stopped drawing it.
- Now Try again first checks that Go Farther answers. Still offline: the page stays and says "Still can't reach it. Go Farther opens by itself when your internet is back." And it does: when the computer comes back online, Go Farther opens on its own.
- I tested this on Linux, on a virtual screen. A Mac or Windows computer may not have gone blank, but the fix avoids the failing reload either way.
- Tests: D3 and D4 are new in the desktop app's tests (4 pass). It's in the next desktop build (the build button); the website doesn't change.

## 2026-11-08: Two more fixes found by testing everything (not live yet)

- **Each chat keeps its own message box** (page test, recorded): a message that couldn't be sent in one chat was still in the box after opening another chat, with its pictures and line comments, and would have gone to the wrong chat. Now what you typed, attached or commented stays with its chat and comes back when you open it again. A chat you open for the first time starts empty.
- **No dead ends on GitHub** (live test C, issue #14 on your test repo): you asked `@coder Undo the last job`. Coder asked which job, then said undo can't be done from GitHub. Some things are only for your chat on gofarther.dev on purpose, because anyone can write on GitHub: undo, asking for a key, changing the environment, posting review comments as you, and turning auto-fix on or off. A job started from GitHub is no longer offered those, like Claude Code's GitHub mode, and Coder is told to say straight away that they're done in the chat on gofarther.dev. If it tried one anyway, it's still refused, as before.
- Tests: CD202 and CD203 are new. 212 tests pass.
- Live after the next "merge and deploy", with the three fixes below.

## 2026-11-08: Three fixes found by testing everything (not live yet)

- **Background commands** (live test A, issue #12 on your test repo): when Coder ran a server in the background, its check said "not running" while it ran, and its stop didn't stop it. Coder checked and stopped them from inside its sandbox, where the machine's process numbers mean nothing. Now Coder's own service, which started the command, checks and stops it, with everything it started.
- **Programs in /usr/games** (same test): apt-get installed `cowsay`, but Coder couldn't run it by name, because /usr/games wasn't on its command path. It is now, like on a normal Ubuntu machine.
- **Full network access** (same test, follow-up): asked which network setting its environment has, Coder couldn't tell when it was Full (only the limited ones were described). Now it's told.
- Tests: CD199, CD200 and CD201 are new (the first two fail on the old code); two older tests updated. 210 tests pass.
- Live after the next "merge and deploy".

## 2026-11-08: Merged and deployed: pictures, PDFs and notebooks (pick 1), and up to 4 questions in one card (pick 4)

- You said "merge and deploy": both are live on gofarther.dev.
- The deploy ran all 207 tests, including the new picture and PDF ones (it now installs the same picture and PDF programs Coder's machine has). The 18 machine-admin tests passed too.
- GitHub's check of Coder's machine passed, including opening a picture, a PDF page with no text, and a notebook's chart inside Coder's real machine.

## 2026-11-08: Coder can ask up to 4 questions in one card (your pick 4)

- Like Claude Code: when Coder truly needs you to choose, it can now ask 1 to 4 related questions in one card instead of one at a time.
- Each question has a small label (like "Database"), its choices with a one-line explanation, and Other to type your own. Some questions let you tick several. The recommended choice comes first and is already picked.
- One **Submit answers** sends everything as one message, one line per question (like "Database: Postgres"). **Skip** lets Coder decide.
- Notifications say how many questions are waiting. On GitHub (@coder) they're numbered, and you answer them all in one comment.
- Old one-question cards in your chats still look and work the same.
- Live after the next deploy. Screenshots are in the chat.
- Tests: CD197 and CD198 are new; CD84 updated. 207 tests pass.

## 2026-11-08: Coder can now see pictures, PDFs and notebooks it opens (your pick 1)

- Coder's `read` used to open only text. Now it also opens what Claude Code's Read opens:
  - **Pictures** (PNG, JPG, GIF, WebP, BMP, TIFF). For example, Coder can take a screenshot of a page it built and look at it. Grok only takes JPG and PNG, so other kinds are turned into PNG first, and big ones are made smaller.
  - **PDFs**, page by page, with Claude Code's rules: at most 20 pages at a time, and you must say which pages for a PDF over 10 pages. A page with no text (a scan) is shown to Coder as a picture.
  - **Jupyter notebooks**: each cell with its output, including charts as pictures.
- A job keeps the 8 newest pictures it opened; older ones are let go (Coder can open them again). Saved chats keep a note instead of the picture, so they stay small.
- Fixed on the way: Coder's file tools could cut off a very long answer. They now finish writing before they stop.
- Live after the next deploy. The machine check on GitHub also tries it inside Coder's real machine.
- Tests: CD193-CD196 are new. 205 tests pass.

## 2026-11-07: Merged and deployed: the saved-copy fix (#25) and the kept leave-out list (#22)

- You said "merge and deploy first": both fixes are live on gofarther.dev. The deploy's tests and GitHub's check of Coder's machine both passed.
- Next: you want to test everything a different way; you'll say how.

## 2026-11-07: Testing: #25 failed (the setup's saved copy), found why, fixed

- **What I tested:** two new chats in one environment, through your test repository (issues #10 and #11). The second chat should have skipped the setup by starting from the first chat's saved copy. It didn't: the setup ran again.
- **Why:** I checked Fly.io with a new read-only button (it only lists things). The first chat's copy was saved fine. But Fly takes minutes to finish a copy (the second chat's own copy took over 7 minutes), and the second chat started about a minute after the first. Coder tried the unfinished copy, Fly said no, and Coder quietly made an empty disk instead. Nothing in the chat said so.
- **A second problem, from Fly's own docs:** Fly saves a disk when it gets to it, not at the moment Coder asks. So a copy could be taken after the first chat's job had moved on, without the marker that says what it is a copy of.
- **Fixed** (live after the next deploy):
  - A new chat starts from the copy only once Fly has finished it.
  - While Fly is still finishing it, the new chat runs the setup itself and says so in the chat. It doesn't make a second copy.
  - The first chat waits until Fly has actually started saving its disk (usually seconds, at most 80 seconds), then goes on. Its marker stays on its disk for good.
  - A disk made from the copy is only used once Fly has finished restoring it into the new disk.
  - When a copy can't be used, the chat now says why (for example "Fly.io would not make a disk from it"), and Coder's records keep the reason.
  - Copies saved before this fix aren't used; the next new chat makes a fresh one.
- **To test again after you say "merge and deploy":** one new chat makes the copy; I wait until Fly says it's finished (the read-only button shows it); then a second new chat should skip the setup.
- Tests: CD151, CD152 and CD153 rewritten for this; CD192 is new (the chat says why a copy was not used). 201 tests pass, plus the 18 machine-admin tests (they run on GitHub with this push).

## 2026-11-07: Testing: #22 passed, and one leftover fixed

- **#22 passed:** your broken test chat (issue #9) repaired itself after the deploy. Its files and git came back, on Coder's own branch.
- **What the test found:** that chat's setup had made a file (`setup-ran.txt`) while it was broken. Coder keeps a list of files the setup made, so they're never saved as its work. That list was inside the broken git folder, which the repair cleared, so the file got pushed to Coder's branch once.
- **Fixed** (live after the next deploy): the list is now kept when a broken git folder is cleared. Only chats broken by the old bug could hit this. The test for it fails on the live version and passes now.
- The test branch `coder/testingforclaude-1jpc6lty` on your test repository has that one extra file. It's harmless test data; delete the branch on GitHub whenever you like.
- Tests: CD175 extended. 200 tests pass, plus the 18 machine-admin tests.

## 2026-11-07: Merged and deployed; the full list of everything Coder has

- You said "merge and deploy": items 3, 9, 2, 6, 5, 11 and 8, and the fix for the half-made copy, are merged into main and deploying.
- **The full list** is in [`docs/coder-features.md`](coder-features.md): 50 things, numbered, each with how we test it, who tests it (me through GitHub, or you on your screen) and where it stands. We test them one by one from there.

## 2026-11-07: Notifications in the desktop app too; the auto-fix screenshot

- **Desktop app:** its window can't get web notifications. Instead, while the app is open (minimized is fine), it watches your chats itself and shows the same notifications with the same two switches. Turn it on in the app: the gear, Notifications, "Turn on in this app".
- **Phone app** (the one from the build button): still none. That needs Firebase and Apple's push, which need your accounts. Until then, notifications on a phone come from gofarther.dev on the Home Screen.
- **Item 2's screenshot**, owed from before, was shown in the chat: auto-fix now starts "Off" on a pull request.
- Tests: CD191. 200 tests pass.

## 2026-11-07: Item 8: notifications like Claude Code's (and what the app stores need)

- Item 8: the apps weren't in the stores, and Coder sent no phone notifications.
- **Notifications, now like Claude Code's:**
  - **Turn them on per device:** the gear at the bottom left, then Notifications, then "Turn on for this device".
  - **Two switches, as in Claude Code:**
    - "Push when Coder decides": a job of 3 minutes or more finished, or you asked ("notify me when the tests finish").
    - "Push when actions are required": Coder asks you something, needs a key, or proposes an environment change.
  - **Never about a chat you're looking at.**
  - **Tapping a notification opens that chat.** "Send a test" checks a device.
  - **Where it works:** browsers on computers and Android phones. On iPhone, add gofarther.dev to the Home Screen first (in Safari: Share, then Add to Home Screen), then turn it on from there.
  - **Private and safe:** sent only to the browsers' own notification services, encrypted for each device.
- **The app stores (not done; it needs you):**
  - **Apple's App Store** needs your own Apple Developer account ($99 a year).
  - **Google Play** needs your own Google Play Console account ($25 once).
  - Each also needs a store page (name, screenshots, a privacy policy) and their review.
  - When you have the accounts, I can set up the builds for them. Until then, the build buttons make the Android `.apk` and the desktop apps.
  - Notifications inside those apps would also need the stores' own push setups (Firebase for Android, Apple's for iPhone). Until then, use gofarther.dev from the Home Screen or a browser for notifications.
- Tests: CD187-CD190 (the encryption matches the standard's own example). 199 tests pass.

## 2026-11-07: Item 11: Code review like Claude Code's

- Item 11: Coder had no automatic review of pull requests.
- **Now, like Claude Code's Code Review:**
  - **Turn it on per repository** on the Repositories screen. Pick when reviews run: After every push, Once after PR creation, or Manual (only when someone comments `@coder review`). Then pick a level: Quick, Standard or Deep. **Off by default**, since every review spends Grok calls.
  - **Comment commands** on a pull request: `@coder review` (one review), `@coder review always` (also review each push), `@coder review stop`. Only Coder users with write access; strangers get no answer, and people without write access get a short note.
  - **What it posts:** comments on the lines concerned, marked 🔴 Important, 🟡 Nit or 🟣 Pre-existing, each with "Why this was flagged". Also a summary, and a "Coder Review" check that never fails the pull request. It never approves or blocks.
  - **How it reviews:** several passes look for different kinds of bugs, a second check drops false alarms, then the findings are ranked. It only reads the code; it never runs it.
  - **Your rules:** a `REVIEW.md` in the repository (read from the main branch, never from the pull request itself) and `CODER.md`.
  - **Later pushes:** reviews only what changed, marks fixed findings resolved, and skips if nothing really changed.
  - Drafts and pull requests from forks are skipped unless someone asks with a comment.
- **Waiting on you (later, when you want automatic reviews):** in GitHub, the gofarther-coder app's settings need two things: the "Pull request" events ticked, and "Checks" set to read and write. Without them, `@coder review` comments still work, just with no check on the pull request.
- Tests: CD182-CD186. 195 tests pass.

## 2026-11-07: Item 5: read-only repositories, and a fix found by the live test

- Item 5: Coder only opened repositories it could write to.
- **Now, like Claude Code ("a session can clone any public repository"):**
  - **Open any repository you can read.** Pick one from the list (repositories you can only read are marked "read-only"), or type any public one as `owner/name` or paste its GitHub address.
  - **Where you can't push, the chat is read-only.** Coder works as usual, but its work is saved on Coder's machine instead of GitHub. The chat says so, and the header shows a "Read-only" label.
  - **See changes** shows that work. A new **Download patch** button gives it to you as one file, which `git am` applies to your own copy.
  - **No pull request buttons, and no auto-fix there.** Claude Code can't push back without push access either. Undo and Rewind still work, on the machine.
  - **Coder is told** the repository is read-only, and `gh` may only read it, so nothing is written there in your name.
  - **@coder on GitHub still needs push access,** like Claude Code's GitHub app ("the triggering user must have write access").
- **The live test found a separate bug, now fixed.** Your test chat's first try failed partway through copying the repository (the git bug fixed earlier today). After that, every new job thought the copy was finished, so Coder saw an empty folder: no files, no git.
  - **Fix:** a copy that fails leaves nothing behind, and a half-made one from before is cleared and copied again.
  - That test chat will repair itself on its next message once this is live.
  - The live test also confirmed the admin sandbox works on Fly.io: `sudo` gives admin, `apt-get install` works, and the setup script ran.
- Tests: CD175 (the copy fix; it fails on the old code), CD176-CD181 (read-only repositories). Eight older tests were updated for the new behaviour. 190 tests pass, plus the 18 machine-admin tests.

## 2026-11-07: Item 6: gh works, with your GitHub login kept outside the machine

- Item 6: GitHub's `gh` tool was installed on Coder's machine but not logged in.
- **Now, like Claude Code's:**
  - **Your login stays on Coder's server.** When Coder runs `gh` in a chat on a GitHub repository, the request goes through Coder's network gate to Coder's server, which adds your GitHub login there. It never reaches the machine, so nothing Coder runs can read it.
  - **Only the chat's own repositories.** Anything else is refused with Claude Code's message ("GitHub access to … is not enabled for this session").
  - **`gh pr` and `gh issue` are refused,** as in Claude Code: they use GitHub's GraphQL. The message points to the REST form (`gh api repos/OWNER/REPO/pulls`), which works, and Coder is told so.
  - **The network setting doesn't block it** (even None), as in Claude Code, because it goes to Coder's server, not the internet.
  - **A job started from a GitHub comment can only read** through `gh`, since strangers can write the text that starts it.
  - **On the machine, `GH_TOKEN` reads `proxy-injected`,** like Claude Code's placeholder. A GH_TOKEN or GITHUB_TOKEN you set yourself in the environment's variables passes through instead.
- Tests: CD172 (the gate), CD173 (the server: only the chat's repositories, GraphQL refused, read-only from GitHub), CD174 (the machine). 183 tests pass.

## 2026-11-07: Item 2: auto-fix like Claude Code's

- Item 2: auto-fix was always on, worked only on Coder's own pull requests, and didn't answer on GitHub.
- **Now, as in Claude Code's docs:**
  - **Off until you turn it on** for a pull request: the Auto-fix button in the chat, or ask Coder ("watch this PR and fix any CI failures or review comments", "stop watching it").
  - **Any open pull request of the chat's repository**, not only Coder's. The chat then works on that pull request's branch. Not a fork's (its branch can't be pushed to, so Claude Code can't either), and not one another chat already watches.
  - **What starts a fix:** a check failing on the pull request's newest commit (whoever made it), or your review.
  - **Coder explains in the chat**, as Claude Code does. No "Coder is working on it" comments on the pull request any more.
  - **For a review comment,** Coder may answer in that comment's thread on GitHub: as you, marked "— Coder (gofarther.dev), for @you". Only in that one thread.
  - **When a comment is unclear,** or the change would be large, Coder asks you first.
- **Same limits as Claude Code:** it can't react to merge conflicts, because GitHub sends no news when the base branch moves. At most 3 tries in a row without you writing in the chat.
- **Change:** chats that had auto-fix on by default now have it off, until you press the button.
- Tests: CD48 updated, CD169-CD171 new. 180 tests pass.

## 2026-11-07: Items 3 and 9: long chats summarized, not cut; Rewind can summarize

- Item 3: in a long chat Coder dropped the oldest part. Claude Code summarizes it.
- Item 9: Rewind could not summarize. (Its three restore choices, code and chat, chat only and code only, were already there from an earlier session; the list was out of date on that point.)
- **Now, like Claude Code:**
  - **Before a job,** a chat that has grown large has its older jobs turned into one summary for Coder. Your newest three messages stay whole.
  - **During a very long job,** Coder summarizes its own earlier steps to make room, and keeps its newest steps whole (Claude Code's "auto-compact").
  - **`/compact`** in the chat turns the whole conversation into a summary without starting a job. You can add what to keep: `/compact keep the API notes`.
  - **Rewind** has two new choices: "Summarize from here" and "Summarize up to here". Each asks what the summary should keep (optional).
  - **Rewind's code choices** show only when a later job changed files.
  - **After the chat goes back,** your message returns to the box, to send again or change.
- The chat on your page still shows every message. A note marks where a summary stands in. Only what Coder reads is shortened.
- Each summary is one Grok call (extra AI use, like Claude Code's). If a summary can't be made, nothing changes, and before a job the old cut is still the fallback.
- Pictures of the new Rewind menu were made on a local copy of the page with made-up data.
- Tests: CD165-CD168; CD105 updated. 177 tests pass.

## 2026-11-07: Item 4: "Compare against" another branch in See changes

- Item 4: See changes only compared with the chat's starting branch.
- **Now, like Claude Code's diff view:** See changes has a "Compare against" list at its top. It starts at the chat's starting branch (marked "base"); pick any other branch of the repository, other chats' branches included, and the changes are shown against that one ("compared with release-2.4").
- The pictures were made on a local copy of the page with made-up chat data.
- Tests: CD17 now also checks comparing with another branch, refusing odd branch names, and the branch list. 173 tests pass.

## 2026-11-07: Live test found a bug: a branch with a "1" in its name looked missing (fixed)

- I started the live test myself on GitHub: issue #9 in testingforclaude, `@coder` asked to run admin commands.
- **Coder could not start:** "canias7/testingforclaude has no branch named coder/testingforclaude-c51d". The branch exists. GitHub made it the repo's default branch, because an earlier Coder chat made the first branch there while the repo was empty.
- **The real cause, a bug from today's earlier work** ("your GitHub login stays outside the machine"): the machine's git hid every value it sent to Coder's server in git's answers, so none could leak into the chat. One of those values is the job's number. For a chat's first job that is 1, so every "1" in git's answer became "[hidden]". The branch name no longer matched, and commit numbers were spoiled too.
- **Fixed:** only the one secret value (the job's pass) is hidden. Test CD164 copies the live case and fails on the old code.
- This needs a deploy before the live test can go on.

## 2026-11-07: Item 12: a security check on each edit, like Claude Code's

- Item 12: nothing checked Coder's edits as it wrote them.
- **Now, like Claude Code's security check on each edit:** everything Coder writes is matched against risky patterns:
  - code that runs text (`eval(`, `new Function`, shell commands built from text);
  - loading untrusted data (`pickle`, unsafe `yaml.load`);
  - putting raw HTML on a page (`innerHTML =`, `dangerouslySetInnerHTML`, `document.write`);
  - database queries built from text;
  - private keys in files;
  - any edit to GitHub workflow files.
- A match adds a warning to Coder's next step, and Coder fixes it or says why it is safe. Nothing is blocked. Each warning shows once per file per job, so it doesn't flood the chat.
- It uses no AI calls, so it costs nothing.
- A repo can add its own rules in `.coder/security-patterns.json` (or `.yaml`), with the same fields as Claude Code's file.
- Not built: Claude Code's two deeper reviews (one after each turn, one on each commit). Each uses extra AI calls. Say if you want them.
- Tests: CD160 (the patterns, and look-alikes they leave alone), CD161 (a repo's own rules), CD162 (a real job: the warning reaches Coder). Also CD163: every file Coder's service needs is copied into the machine image, so a new file can never be left out. 172 tests pass.

## 2026-11-07: Item 10: AGENTS.md and a rules folder, like Claude Code

- Item 10: Coder read only CODER.md.
- **Now, like Claude Code (its names for Coder; CLAUDE.md is still never read):**
  - `CODER.md` and `.coder/CODER.md`: read at the start of every job, as before.
  - `AGENTS.md` (and `.coder/AGENTS.md`): read when the repo has no CODER.md. Many repos already have one for other coding tools, and Claude Code does the same.
  - A rules folder, `.coder/rules/`: each `.md` file in it is a topic rule (testing, code style…), read at the start.
  - A rule can say which files it is for, at its top (`paths: src/api/**/*.ts`). Then it is given to Coder only once Coder reads or changes such a file.
  - A subfolder's own CODER.md (or AGENTS.md) is given to Coder once it works on a file in that folder.
- They are read with the same safety as CODER.md: only plain files, never through a link, before any of Coder's commands run.
- Tests: CD157 (which files load and when), CD158 (the file patterns, as in Claude Code's docs), CD159 (given with the tool's answer, once a job). CD19 updated: AGENTS.md is now read when there is no CODER.md. 168 tests pass.

## 2026-11-07: Item 7: Trusted is now Claude Code's whole list

- Your word: "lets finish off this list". Item 7: the Trusted list was missing the "www." versions of about 30 sites.
- Compared again, whole, against Claude Code's docs (204 sites): 44 were missing. They were the "www." versions, Claude's own sites (claude.ai, anthropic.com, its API and docs) and three Google Cloud hosts. All are added.
- Ours also keeps four extra sites Claude Code's list doesn't name: Debian's two package sites, go.dev and sh.rustup.rs.
- Test CD156 checks Trusted against a copy of Claude Code's list kept in the tests, so a missing site shows up at once.

## 2026-11-07: Merged; the deploy stopped at its safety step (nothing went live)

- Your word: "Ok merge and deploy". Merged to main (b90fe422) and pressed deploy (run 42396319230).
- **The deploy stopped before building or sending anything,** at its own safety step: the admin sandbox's real test (CD147), run as admin on GitHub's own machine. The sandbox did not start there, but it does on my test machine and inside Coder's image (GitHub's image check, all passed).
- The sandbox code did not say why. Now it does: the reason goes into the test's message and into the machine's log on Fly.io ("no admin sandbox (…)").
- GitHub's image check now also runs the deploy's admin tests on GitHub's own machine, first thing. A branch learns about a failure like this in minutes, before any merge.
- **The reason** (GitHub's check, run 42396802053): "coder-sandbox-init.sh: Permission denied". The sandbox's first step runs as the sandbox's own admin, who outside is an ordinary user. On GitHub's machine Coder's code sits in a folder ordinary users cannot open, so it could not read its own start script. (On Fly.io the code sits where everyone can read it, so only the test was hit.)
- **Fixed:** the script's text is now handed over directly, never as a file to open. Tried first with the code in a folder only admin can open: it failed the same way, and passes with the fix.
- GitHub's check then passed everything, the admin tests on GitHub's own machine included. Merged (ee1a0824) and deployed again (run 42398130000).
- **The deploy stopped at the same safety step again, for a new reason.** The deploy runs on GitHub's newest machine (Ubuntu 26.04), which has a newer kind of sudo. The image check ran on Ubuntu 24.04, like Coder's own image. Inside the sandbox sudo worked (it answered "admin"), but also printed a warning about one line of the sandbox's sudo rules ("requiretty"), which only the older sudo knows. That line was never needed, so it is gone. Nothing went live.
- GitHub's image check now runs the admin tests on both kinds of machine: the deploy's (newest Ubuntu) and Coder's image's (24.04).

## 2026-11-07: Docker in the admin sandbox, fourth fix: two sites missing from Trusted

- GitHub's check ran again (run 42368272165). Docker's engine reached the gate and began downloading, but the gate refused one site: `production.cloudfront.docker.com`. Docker Hub now keeps its image files there.
- Claude Code's default list has that site, and also `gcloud.google.com`. Ours didn't: two sites were missed when the list was copied on 2026-11-06. Both are added now. Test CD155 checks them.
- Comparing the two lists again found 42 differences in all. Besides these two, they are the "www." versions of about 30 sites (your item 6 on the list) and Claude's own sites (claude.ai, anthropic.com, its API and docs). Those wait for item 6, as you asked to go one by one.
- GitHub's check runs again with the push.

## 2026-11-07: The setup's saved copy, per environment (like Claude Code's cache)

- Your word: "ok start", for item 1 of the comparison list (Coder's setup was saved per chat, not per environment).
- **What it does now, on Fly.io:**
  - The first chat that runs an environment's setup script, on a fresh disk, has its disk saved by Fly.io right after the setup works. Coder waits a few seconds for that before it starts working. "Fresh" means no job has worked on that disk yet, so a copy never holds an earlier job's leftovers (chats from before this change count as not fresh).
  - A new chat in the same environment gets its disk made from that saved copy. It skips the setup, and the chat says so: "Setup: this chat started from the environment's saved copy… so the setup script did not run again."
  - The saved copy holds what the setup installed on the system and in Coder's home (packages, caches, Docker images).
  - Every chat still clones its repository fresh. The other chat's files, git folder and memory are removed first.
  - Something the setup made inside the project folder (like node_modules) is therefore not there. Coder is told this and runs the project's install itself when it needs to. This matches Claude Code's docs ("Cloud sessions start from a fresh clone of your repository").
  - A new copy is made when the setup script or the network setting changes, after 7 days, or with a new Coder version, like Claude Code. Your variables and keys never reach the setup, so they are not in the copy.
  - If Fly.io cannot make a disk from the copy, the chat starts with an empty disk and runs the setup, as before.
- **Cost:** Fly.io keeps each copy 8 days, at $0.08 per GB a month after the first 10 GB free. The chat whose disk was copied also keeps its own daily copies 8 days instead of 5.
- **Not on Cloudflare** (Cloudflare's containers have no saved copies). It also needs the admin sandbox, so it starts working once the sandbox is deployed.
- Tests: CD151 (Fly.io: the copy is made, kept and used; a refused copy falls back), CD152 (the Worker asks for the copy and points new chats at it), CD153 (the machine waits, then goes; a disk from the copy skips the setup and keeps nothing of the other chat). A picture of the new chat line was made on a local copy of the page.

## 2026-11-07: Docker in the admin sandbox, third fix: its downloads

- GitHub's check ran again (run 42366848802). Docker's engine now started in the sandbox and kept its files in your home folder. It then could not download an image: "network is unreachable".
- **Why:** today's Docker runs its engine in the machine's own network (Docker calls this "detach-netns"). There, Coder's network gate is at 127.0.0.1. Coder's docker command still sent it to 10.0.2.2, the address an older Docker needed.
- **Fixed:** the docker command checks which kind of Docker is installed and gives the engine the right address. Test CD154 checks both kinds, and fails on the old command.
- Tried on my own test machine: the engine now reaches the gate and asks it for Docker's site. GitHub's check, with the real gate, runs again with the push.

## 2026-11-07: Docker in the admin sandbox, second fix

- GitHub's check ran again (run 42365082752). The id fix worked: Docker's engine got further. It then stopped because it could not make its own files in your chat's home folder ("value too large").
- **Why:** inside the sandbox, your folders only showed Coder's own user. Docker gives the users in its containers ids of their own (165536 to 231071), and those were not shown.
- **Fixed:** your folders in the sandbox now also show those Docker ids, the same ids as on disk. They still never show the machine's admin or any other user, so nothing in your folders can be made as admin.
- **Tried for real before pushing:** on my own test machine, Docker failed the same way without the fix. With it, Docker started in the sandbox and ran a container.
- Tests: CD148 checks which ids are shown and which never are. CD147 (the real one, as admin) checks that a Docker id can own a file in your folder, and that admin, user 1000 and others cannot. GitHub's check also confirms the image's Docker ids fit.
- 159 tests pass. GitHub's check runs again with the push.

## 2026-11-07: The admin sandbox in Coder's real image: all passed but Docker; fixed

- GitHub's check (run 42363852080) tried the sandbox in Coder's real image, made into a disk as on Fly.io.
- **Passed:**
  - admin through sudo;
  - `apt-get install` through the network gate;
  - removing a package from the image;
  - a system file;
  - PostgreSQL;
  - port 80;
  - every tool;
  - every wall (no direct internet, only allowed sites, the room unchangeable, nothing of the machine visible);
  - the machine's own files untouched;
  - your files staying Coder's user's.
- **Failed: Docker.** Docker's engine maps its own range of user ids, which in the image is 165536 to 231071. The sandbox only had ids up to 196607 inside, so the system refused.
- **Fixed:** the sandbox now has 262144 ids, enough for Docker's range, and outside it starts at 1000000, clear of every other user's range. Tests updated; 159 pass. GitHub's check runs again with the push.

## 2026-11-07: The two small problems, fixed (on the branch, not deployed yet)

- Your word: "fix this".
- **The setup script runs whole.** Environment takes a script up to 64 KB, but Coder's machine ran only its first 20,000 characters. Now both use one shared limit of 64 KB, so whatever Environment accepts runs in full. Test CD149: a 40,000-character script's last line runs. It fails on the old code.
- **The README says what Coder does now.**
  - Coder pushes its branch after each job. A pull request opens only when you press Create PR or Create draft PR, or ask for one. The old text said it opened one after every job.
  - Coder has many tools. The old text said bash was its only one.
  - A job's start gets 8 minutes, not 3.
  - The setup script never gets your saved keys or variables. The old text said it could use the keys.
  - The project file (CLAUDE.md) had the same "one tool" line; fixed too.
  - Test CD150 checks these lines against the code.
- 159 tests pass.

## 2026-11-07: Admin for anything, in a sealed sandbox (on the branch, not deployed yet)

- Your word: "finish this", about the comparison's line "Claude Code's commands run as full admin. Coder's run as admin only for installing programs, starting services and using ports 80 and 443."
- **What Coder can do now, like Claude Code:**
  - install, remove or upgrade any package;
  - change any system file;
  - start any service;
  - use any port;
  - run any command with `sudo`.
  - The setup script runs this way too.
  - `apt-get`, `apt` and `service` need no `sudo` typed.
- **How it stays safe:** Claude Code keeps its keys and network rules outside its machine; on Fly.io ours are inside the same machine. So Coder's commands run in a sealed sandbox inside the machine:
  - **Inside:** they have admin for anything.
  - **Outside:** that admin is an ordinary, unknown user. It can't leave the network room or change its network. It can't see or stop Coder's own service, read its keys, or touch the machine's own files.
- **What the sandbox is:**
  - **Its system:** the machine's own image, read-only.
  - **Its changes:** a layer on the chat's work disk. What Coder installs stays while the machine sleeps, and a new Coder version starts it fresh.
  - **Your project files:** they stay owned by Coder's ordinary user, so saving to GitHub and Docker work as before.
- **One small difference from Claude Code:** commands run as Coder's own user and use `sudo` for admin, rather than running as admin all the time. Otherwise files Coder makes in your project would be admin's.
- **Checked:**
  - **Fly.io's machines can run it:** your comment at 09:59 showed kernel 6.12, sandboxes allowed, and the overlay system there.
  - **The real test, run as admin here:** admin for anything; dpkg's folder renames; your files stay Coder's user's; the machine's files untouched; the room can't be changed or left; only its own processes and folders are visible; a stop ends everything; installs kept for the next job, and started fresh with a new version. The deploy runs this test as admin too.
  - **GitHub's image check:** it now makes Coder's real image a disk, as on Fly.io, and tries the sandbox there: apt install and remove, a system file, PostgreSQL, port 80, Docker, every tool and the network wall.
- If a machine can't have the sandbox, Coder works as before, with the master key's jobs, and is told which.
- Tests: CD147 (real) and CD148, plus older checks updated. 157 pass.

## 2026-11-07: Coder compared with Claude Code's docs again (after today's work)

- Your word: "before we anything, let compare all we have to claude code docs please".
- The three cloud pages were unchanged since this morning's comparison. This time I also read the pages on GitHub, code review, memory, rewind, scheduled tasks, Projects, the phone app, Remote Control and security checks.
- **Now matching, since this morning:**
  - the machine (4 CPUs, 16 GB, and more disk than Claude Code's 30 GB);
  - Ubuntu with all of Claude Code's tools;
  - installs and services mid-job;
  - the network setting as a real wall.
- **Still partly:**
  - the setup cache is per chat;
  - the setup runs as admin only for apt lines;
  - admin during a job is limited to the master key's jobs;
  - auto-fix details;
  - long chats are cut, not summarized;
  - no compare-to-another-branch;
  - only writable repositories;
  - `gh` is installed but not logged in;
  - "www." sites are missing from the Trusted list;
  - the apps aren't published;
  - Rewind can't do code-only or conversation-only;
  - no AGENTS.md;
  - no automatic review on every pull request;
  - no security checks while writing.
- **Still missing:**
  - permission modes;
  - sending a message while Coder works;
  - share, archive and rename a chat;
  - a prefilled link;
  - a link back to the chat in commits;
  - helper agents, hooks, connectors, skills and plugins;
  - terminal and Remote Control;
  - Projects;
  - scheduled tasks;
  - phone notifications;
  - ultrareview.
- **Still open from this morning:**
  - the setup script is cut at 20,000 characters, though settings take 64 KB;
  - old README lines say Coder opens a pull request after each job, that the setup script can use saved keys, that bash is its only tool, and that a start gets 3 minutes (it's 8 now).

## 2026-11-07: Live test passed: the whole 20 GB system disk, admin rights, the sealed room

- Your comment at 09:41, answered at 09:46:
  - `df -h / /.fly-upper-layer`: **20 GB** on both. The system disk grew from 7.8 GB to the 20 GB Fly.io gave it.
  - Coder's service has every admin right (`CapEff 000001ffffffffff`), including the one the grow needs.
  - `ip -br addr`: only `lo` and `tap0`, so the commands are inside the sealed room (this chat's network is Full).
- **Now proven live on Fly.io today:**
  - the tools;
  - installing a program mid-job;
  - Grok through Coder's server (no key on the machine);
  - each machine's own lock key;
  - 4 CPUs and 15 GB;
  - a 10 GB work disk;
  - the 20 GB system disk;
  - the sealed room, also after a restart;
  - GitHub jobs that start from the every-minute check.
- **Not tried live yet:** a chat whose network is Trusted or None, where the room has no internet link of its own. GitHub's check proved it in the real image. To see it live, set testingforclaude's network to Trusted and run the curl again; it should print 000.

## 2026-11-07: Deployed: the disk grow finds Fly.io's disk

- Your word: "merge and deploy". Main b46f9a3b, run 42359923774, every step passing, the machine image rebuilt.
- **Live checks:** the site answers, and the app refuses anyone not signed in.
- **Next:** your test comment, which checks the disk size and the admin right the grow needs.

## 2026-11-07: The fifth test: the sealed room works live; the disk grow missed its disk (now deployed)

- Your comment at 09:17 was answered at 09:21, after the new image's first download.
- **The room works on Fly.io now:**
  - Coder's commands see only their own loopback and `tap0`, not the machine's `eth0`.
  - The room is real (`nsfs`).
  - `tap0` is the room's own internet link, which Coder only adds for the **Full** network setting. So this chat's environment is set to Full, and the direct request's 200 is right.
  - Under Trusted or None there is no `tap0` (GitHub's check showed 000 in the real image). To see it live, set testingforclaude's network to Trusted.
- **The disk still showed 7.8 GB.** Your next comment (09:24) showed why: Fly.io names that disk `/dev/vdb[/upper]` (a folder on the disk), and Coder's start-up step expected exactly `/dev/vdb`. It took that for "no disk to grow" and did nothing. The disk is 20 GB, ext4, and resize2fs is installed.
- **The fix:** read the disk's name without the folder (`findmnt --nofsroot`, and anything in brackets dropped), and write what it did in the machine's log.
  - Tried here on a test disk mounted the same way. This sandbox refuses the grow itself because it lacks one admin right, `CAP_SYS_RESOURCE`, which Fly.io's machines should have. The next test checks that right on the machine too.
- Test: CD146 now uses Fly.io's own way of naming the disk. 155 pass.

## 2026-11-07: Deployed: the sealed room after a restart, and the whole 20 GB system disk

- Your word: "merge and deploy". Main 1056ea0c, run 42357874840, every step passing, the machine image rebuilt and sent to Fly.io.
- **Live checks:** the site answers, the app refuses anyone not signed in, and the Grok address refuses a request with no pass.
- **Next:** your test comment. The first start fetches the new image, so it may take a few minutes.

## 2026-11-07: The sealed room after a restart, and the whole 20 GB system disk (now deployed)

- Your fourth comment (08:42) confirmed both causes:
  - `/run/netns/coder-room` was a plain file left on the kept disk, made at 08:21. The machine had restarted at 08:33, so the room was gone. No gate relay was running.
  - Fly.io's disk for the machine's own changes is 20 GB, but the filesystem on it is 7.8 GB.
  - Coder refused to print its proxy address in a public reply. That was right.
- **Fix 1, the room:** a room now counts only if Coder can actually get into it. If only the name is left after a restart, Coder removes it and makes the room again. So every job is inside the wall again.
- **Fix 2, the disk:** when Coder's machine starts, it grows the filesystem to fill the 20 GB disk Fly.io gave it, while in use, the way cloud machines do at boot. It never holds up the start; anything unexpected, and it does nothing. The full image now lists e2fsprogs (which has the tool for this) explicitly.
- Tests:
  - The real room test, run as admin with real network namespaces, now includes a restart that leaves only the name. It fails on the old code and passes on the new one.
  - GitHub's machine check runs the same restart in Coder's real image.
  - CD146 covers the disk.
  - 155 in all pass.
- This changes the machine image, so the deploy rebuilds it (about 13 minutes). Each chat's machine then gets it the next time it wakes.
- **GitHub's machine check passed** (run 42356997602, in Coder's real image). Every tool works, and the room is sealed for Trusted, None and Full. After a restart that left only the room's name, the room was made again: no direct internet, and npm reachable through the gate.

## 2026-11-07: The third test: almost everything works live; the sealed room is not in use

- Your third comment (08:32) was answered at 08:35, all five commands run.
- **Works live:**
  - Coder reaches Grok through its server, so the machine has no AI key.
  - Every tool is "ok".
  - `apt-get install figlet` worked mid-job with the master key.
  - The machine has 4 CPUs and 15 GB of memory, the new size.
  - The work disk is 10 GB.
  - Coder answered within 3 minutes.
- **Not working:** `curl --noproxy '*' https://example.com` printed 200. Under the default setting (Trusted) the sealed room should block that.
  - Your follow-up (08:37) showed why: Coder's commands see the machine's own network card (`eth0`). In the room they would see only their own loopback. So the room isn't being used on Fly.io, and commands run as before step 3 (only a guard for tools that use the proxy).
- **Likely cause:** on Fly.io the machine's own disk is kept while it sleeps, and the place where the room's name lives (/run) is kept with it. After a restart the name is still there but the room is gone. Coder sees the name, thinks the room exists, can't get into it, and falls back to no room.
  - It worked in the GitHub check because that machine is always fresh.
  - A follow-up comment checks this before the fix.
- **The system disk:** `lsblk` shows a 20 GB disk mounted for the machine's own changes (`/.fly-upper-layer`), so the 20 GB did arrive. `df` reports 7.8 GB for `/`; the follow-up also checks which of the two Coder's installs really use.

## 2026-11-07: Deployed: the Grok pass fix

- Your word: "ok". Main 33f8a97d, run 42355635500, every step passing. The machine image didn't change.
- **Live checks:** the site answers, the app refuses anyone not signed in, and the Grok address refuses a request with no pass.
- **Next:** your third test comment on testingforclaude #2.

## 2026-11-07: The second test: the start fix worked, and a step 1 slip found (now deployed)

- Your second test comment (08:19:59) got "On it" in 4 seconds. The job started at the next minute's check, and the comment was updated at 08:22. So the start fix works live.
- **But the job failed:** "The AI could not be reached: no AI key in Coder's container".
- **Why:** Coder's server sent the machine two things under the same name, `model`: the pass to Grok (step 1), and then the model's name, which replaced the pass. So the machine had no pass, and it no longer has its own key, by design.
  - The earlier tests checked each part on its own. One test even expected the name to be sent as `model`, so the clash slipped through.
- **The fix:** only the pass goes as `model`. The machine reads that same field for the model too. Coder has one model (Grok 4.7), so the machine picks it, at the effort you chose.
  - The fix is only in Coder's server, so the 7 GB machine image doesn't need rebuilding.
- New test CD145 follows a message from the app all the way to what the machine reads: its Grok pass, then Grok 4.7 at the chosen effort.
  - It also fails if `model` is ever sent twice again.
  - It also fails if a second model is added before the model's name gets its own field.
- 154 tests pass.

## 2026-11-07: Deployed: bigger machines and the GitHub start fix

- Your word: "ok" (to merge and deploy).
- Main c6f4a3fb, run 42354646813, every step passing. The machine image didn't change, so it wasn't rebuilt.
- **Live checks:**
  - the site answers;
  - the app refuses anyone not signed in;
  - the Grok address refuses a request with no pass;
  - GitHub's address refuses an unsigned call.
- **Next:** your new test comment on testingforclaude #2. It adds `nproc && free -g`, to show the 4 CPUs and 16 GB.

## 2026-11-07: Why your test comment stayed at "On it", and the fix (now deployed)

- Your word: "you do it" (look into the stuck test).
- **What happened:** when a GitHub comment comes in, Coder answers GitHub straight away and posts "On it". Cloudflare then gives Coder only 30 more seconds to finish what it's doing. Starting your job took minutes, because the machine first had to download the new 6.9 GB toolbox. So Cloudflare cut it off before Coder had written down "come back and update this comment". Nothing was left to update it, so it will stay at "On it".
- I couldn't open the chat to look: the test account's saved browser sign-in had expired, and signing in again would send an email. The reason above comes from Cloudflare's own documentation (the 30-second limit) and from the code. Your test comment was never answered at all, which only happens when that note is missing.
- **The fix:** Coder now writes the note first, together with the message it has to send. The every-minute check, which Cloudflare lets run for 15 minutes, starts the job and keeps watching it. Your comment gets "On it" at once, and the job starts within a minute.
  - If starting fails, Coder says why in place of "On it".
  - It's never started twice, even when a start is slow.
  - Two @coder comments on the same chat start one at a time, as before.
  - Auto-fixes start the same way.
- Test: CD144, plus the GitHub tests updated (153 in all).
- After the deploy, comment on testingforclaude #2 again. The old "On it" comment won't change.

## 2026-11-07: Bigger machines on Fly.io (now deployed)

- Your choices: "4 CPUs, 16 GB" and "Grow to 50 GB". For Cloudflare, "it wont be off", so Cloudflare's backup containers stay as they are.
- **Why:** each chat had 2 of Fly.io's "shared" CPUs and 4 GB. Fly slows a shared CPU to 1/16 of a CPU after a short burst, and a shared machine's disk is 4 times slower. So installs, builds and tests crawled.
- **Now each chat gets:**
  - 4 full-speed CPUs and 16 GB of memory, the same as Claude Code's machine;
  - a work disk that starts at 10 GB and grows by itself, 10 GB at a time when it is 80% full, up to 50 GB.
- **Cost:** about $0.25 an hour while a chat is working, instead of $0.035. A machine stops after 10 quiet minutes. A sleeping chat's work disk is $0.15 per GB a month, so only chats that use the extra room pay for it.
- **If Fly.io has no room for the size:** that chat gets the size from before, so it still works. It tries the big size again with Coder's next version.
- **Chats made before:** they get the new size the next time they wake, never in the middle of a job. Like a new Coder version, this starts the machine's own disk fresh; the chat's files on its work disk stay.
- Tests: CD143, plus the Fly.io tests updated (152 in all).

## 2026-11-07: Deployed: all of Claude Code's tools, and steps 1 to 4

- Your word: "merge and deploy". Main 3a9bbb3d, run 42349243500, all steps passing.
  - The tests ran first, including the room's admin-only test on GitHub's machine.
  - Fly.io's shared keys were removed.
  - The big machine image was built once and sent to Fly.io.
- **Live checks:** the site and health check answer. Coder's git address refuses a request without a pass. The new Grok address refuses a request with no pass and with a made-up pass. The app refuses anyone not signed in.
- **Waiting:** your test comment on testingforclaude #2 (the network wall, check-tools, installing figlet mid-job, the disks).

## 2026-11-07: Before deploying: the first start after the deploy is given time to fetch the big image

- Your word: "merge and deploy".
- Coder gave a machine 60 seconds to answer. A machine being made or updated first fetches the new image, about 6.9 GB, which can take longer. So the first chat after the deploy could have failed with "did not answer".
- Now a machine being made or updated gets 5 minutes, and a plain wake still gets 1 minute. A job counts as lost only after 8 minutes, so a start is never given up on while its machine may still be fetching.
- Test: CD142 (151 in all, plus 16 admin-only).

## 2026-11-07: Step 4 of 4: the master key's everyday jobs (on the branch, not deployed yet)

- Your word: "ok go with the rest".
- **What Coder can do now, mid-job, like Claude Code:**
  - install any Ubuntu system program (`apt-get install`, also written `sudo apt-get install`), with no setup-script card and no restart;
  - start, stop and restart any installed service;
  - use ports 80 and 443 inside its own room.
- **How:** Coder's commands may run exactly one program as admin. It checks every request:
  - only package names, never an apt option (some apt options would run any command as admin);
  - only installed services, and only start, stop, restart, reload or status.
  - Anything else is refused with a plain message.
- With a limited network, its downloads go through Coder's gate too, so your setting holds.
- **Honest limit:** this is not the whole master key. Editing system files, or any other admin command, would need a full container system with the machine's disk mirrored for it. That's a multi-day job with real risk, so it's not done. Removing packages is also refused: removing something like git would quietly break how Coder saves your work.
- Tests: the GitHub machine check installs a program as Coder's own user, starts Redis, serves on port 80 in the room, and checks that `sudo bash`, `apt-get remove`, a trick apt option and a sneaky service name are all refused (150 tests in all, plus 16 admin-only).
- **The GitHub machine check passed** (run 42348124083):
  - As Coder's own user, `apt-get install figlet` and `sudo apt-get install` installed and ran it.
  - `sudo service redis-server start` started Redis (it answered PONG) and it stopped again.
  - Everything else was refused.
  - A server on port 80 worked in the room.
  - The room stayed sealed for every network setting.

## 2026-11-07: Step 3 of 4: the sealed room, so your network setting is a real wall (on the branch, not deployed yet)

- Your word: "ok go with the rest".
- **Why:** on Fly.io, Coder's old wall (a firewall rule matched by user) cannot work: Fly.io's machines lack the kernel piece it needs. So the network setting was a guard that ordinary tools follow, not a wall.
- **Now Coder's commands run in a sealed room:** a network of their own, owned by Coder's program, with only one way out: a pipe to Coder's gate, which checks your network setting. With Full access, the room also gets its own internet link. The AI has no rights over the room's network, so it cannot open another way out. A change of setting reaches the room at once.
- If a machine can't make the room, commands run as before, and Coder is told the list is then only a guard.
- **Tried for real here, as admin:**
  - The pipe to the gate works.
  - Everything else is sealed: the machine's other services, the internet over IPv4 and IPv6, direct website requests.
  - Every attempt by an ordinary user to change the room's network is refused, including slipping into the machine's own network.
  - Full access turns the room's link on, and off again.
- The deploy now runs that test as admin. The GitHub machine check also tries the room in Coder's real image, with the real gate and real websites, for each setting: None, Trusted and Full.
- Tests: CD140 and CD141 (150 in all, plus 16 admin-only).
- **The GitHub machine check passed** (run 42347544465), in Coder's real image with the real gate and real websites:
  - Trusted: going straight to the internet is blocked, a site not allowed is refused, npm is reached.
  - None: going straight to the internet is blocked, a site not allowed is refused, npm is refused too.
  - Full: the room's own link is up and reaches the internet, and switching back takes it away.
  - "THE ROOM: SEALED".

## 2026-11-07: Step 2 of 4: each chat's machine has its own lock key (on the branch, not deployed yet)

- Before: one lock key opened every chat's machine's controls. On Fly.io a machine can be reached from the internet, so a chat that ever read its own key could have worked another chat's machine.
- Now each Fly.io machine's key is a strong code made from Coder's secret and that machine's own name. Knowing one machine's key gives nothing for another's.
- Machines made before this keep the old key until their next update, so a deploy never locks out a job that is running.
- Fly.io itself no longer keeps any of Coder's keys: the deploy removes the shared copies.
- Cloudflare's backup machines keep the old key: they cannot be reached from outside.
- Tests: CD139, and the Fly.io tests now check that each machine gets its own key (148 in all, all passing).

## 2026-11-07: Step 1 of 4: your Grok key never goes to Coder's machine (on the branch, not deployed yet)

- Your word: "ok", to the plan: 1. the Grok key out of the machine, 2. each machine its own lock key, 3. a sealed room for Coder's commands whose only door to the internet is Coder's gate (this makes your network setting a real wall on Fly.io), 4. the master key inside that room, like Claude Code.
- **Found while checking:** Fly.io's machines lack the kernel piece Coder's firewall rule needs (a Fly.io forum thread from 2026-10-12). So on Fly.io your network setting (None, Trusted, Custom) is probably a guard that ordinary tools follow, not a wall. Your GitHub login and saved keys are not affected: they are added outside the machine. Step 3 fixes this. The test comment you were given will show it for sure.
- **Step 1, done:** each job gets a short pass for its AI calls, for one chat, one message and 3 hours. The machine sends every Grok call to Coder's server with it. The server checks the pass, allows only Coder's own model, and adds your key. Fly.io's machines and Cloudflare's backup machines are no longer given the key, and the deploy removes the copy Fly.io has.
- Tests: CD137 and CD138 (147 in all, all passing, plus the 14 admin-only safety tests). The machine check on GitHub passed again with this change (run 42345836203).

## 2026-11-07: All of Claude Code's tools on Coder's machine (on the branch, not deployed yet)

- Your word: "can we install all the tools we need?", about this line of the comparison: Claude Code comes with Python, Node, Ruby, PHP, Java, Go, Rust, C/C++, Docker, PostgreSQL, Redis, Chrome, gh and more.
- **The machine is now Ubuntu 24.04, the same system as Claude Code's machine, with the same tools.**
  - Python (uv, poetry, pytest, mypy, black, ruff), Node 22 and 24, Ruby 3.1, 3.2 and 3.3, PHP 8.3, Java 21 with Maven and Gradle, Go, Rust, C/C++.
  - Docker, PostgreSQL 16, Redis 7, Chrome, and gh, yq, tmux, vim, nano.
  - The same `check-tools` command that lists them all.
- **Plus what Claude Code's real machine has beyond its docs** (your word: "ok", after "anymore tools missing?"):
  - ffmpeg (video and audio), ImageMagick (images), pdftotext, pandoc.
  - Python's document and data libraries (Excel, Word, PowerPoint, PDF, numpy, pandas).
  - Playwright with its own browser, for scripted browser tests and screenshots.
  - Debugging tools: strace, lsof, valgrind, netcat.
  - Left out on purpose: Google Cloud's tools (useless without a Google login on the machine), Nix (rarely needed), and LibreOffice: the full image is about 5.2 GB without these extras and about 6.7 GB with them, and LibreOffice would bring it near Fly.io's 8 GB limit, leaving too little room for what chats install.
- **The machine's own disk may now grow to 20 GB** (Fly.io's default is 8 GB, and the full image alone is about 6.9 GB). With the chat's 10 GB disk that is 30 GB, the same as Claude Code's machine. Fly.io bills a sleeping machine's disk only by what is used, so this costs nothing unless it is used. If Fly.io ever refuses the setting, the machine is made as today.
- **The first check on GitHub** (before the extras): every tool worked as Coder's own user except Docker running a container, because on the test machine Coder's home sat on the image's layered disk. On Fly.io it sits on the chat's own plain disk, so the test now does the same.
- **Fly.io's machines get the full set; Cloudflare's backup machines keep a small image.** Cloudflare's limit is 8 GB an image and 50 GB in all.
- **Coder still never has admin rights.**
  - Docker runs as Coder's own user ("rootless").
  - The two databases start with the same commands as on Claude Code's machine (`service postgresql start`). Coder may run exactly those through the admin's `sudo`, and nothing else.
- **Coder's commands have a home folder of their own.** What they install for themselves, and every download cache, go there. Before, the home was the project folder itself, so a cache could have been saved to your branch. On Fly.io the home is on the chat's kept disk, so it survives sleep and new versions.
- **Coder is told what its machine has,** like a developer who knows their computer.
- **A deploy builds the big image only when the machine changes.** It takes a while; otherwise a deploy stays as quick as now.
- **A new check runs on GitHub whenever the machine changes on a branch.** It builds both images and tries every tool as Coder's own user. It deploys nothing and uses no secrets.
- **Costs:**
  - A sleeping chat's machine costs about $0.15 a month per GB of its image on Fly.io. That's about $0.70 a month instead of about $0.25 (my estimate).
  - A brand-new chat's first start will be a bit slower.
- **The check on GitHub passed** (run 42342573805): both images build, Coder's service starts in both, and every tool works as Coder's own user, Docker included. Things it installs for itself land in its own home. The full image is about 6.9 GB.
- Tests: CD133 to CD136 (145 in all, all passing, plus the 14 admin-only safety tests).

## 2026-11-07: A deploy no longer resets the chats' machines for nothing

- Your word: "merge and deploy". Before that deploy: every deploy gave Coder's machine a new version name, even when nothing in the machine had changed. Each chat's machine then started its own disk fresh on its next wake and ran its setup again.
- Now the name changes only when Coder's machine itself changes (its folder, `coder/container`). A deploy of anything else, like these notes or the website, leaves the machines and their kept disks as they are.
- This deploy changes the name once, so each chat's machine starts fresh one last time.
- **Deployed** (your word: "merge and deploy"): main 52dba3d5, run 42336015163, all steps passing. The machine's version is now `coder-2cb107d3b512`, named after its folder. The site and Coder's health check answer, and Coder's git address still refuses a request without a pass.

## 2026-11-07: Your GitHub login stays off Coder's machines; a sleeping machine keeps what it installed (like Claude Code)

- Your word: "Do 1 and 3", from the comparison with Claude Code.
- **1. Your GitHub login never goes to Coder's machine now**, like Claude Code ("GitHub credentials ... never enter the session VM").
  - The machine gets only a short pass for its chat, valid for one message and 3 hours.
  - Its git goes through Coder's server, which checks the pass and adds your login on the way to GitHub.
  - Git can read the chat's own repos, and push only to the chat's own branch. It can never delete a branch or push a tag. The one exception is the very first commit of an empty repo's main branch, which Coder makes when it opens one.
  - Tested for real on a computer, with git's own GitHub-style server standing in for GitHub: it read and saved through Coder's server, and the stand-in only ever saw your login, added by the server. A push to main, a deletion and a tag were all refused.
- **3. A sleeping machine keeps its whole disk**, so what the setup installed is still there and the setup doesn't run again, like Claude Code. This uses Fly.io's own setting for it. If Fly.io ever refuses the setting, the machine is made without it and the setup runs again, as before.
  - A new Coder version still starts the machine fresh, as Claude Code does after its cache expires.
  - The machine now reports whether its disk was kept, so I can check it live.
- Tests: CD130 to CD132. 141 in all, all passing, plus the 14 admin-only safety tests.
- **Deployed** (your word: "Merge and deploy"): main df610f55, run 42333195974, all steps passing. Coder's git address refuses a request without a pass.
- **Live test 1, saving through Coder's server:** you wrote `@coder add a line saying "fly test" to notes.md` on testingforclaude issue #2 at 03:30:22. The machine woke with the new version, and the commit "Added `fly test` to `notes.md`" was on the chat's branch at 03:30:57. That could only have gone through Coder's server, because the machine no longer has your login. The machine reported `"kept": false`, as expected the first time after a new version.
- **Live test 2, the kept disk:** the machine went to sleep by itself at 03:42:47. Your next comment at 03:44:37 woke it, and it reported `"kept": true`: its whole disk was kept while it slept, so the setup didn't run again, like Claude Code. Coder answered at 03:45:57, about 1 minute 20 seconds, the fastest yet. Before this change a woken machine took about 1 minute 45 seconds, and the first job on a new machine about 2 minutes 20 seconds.

## 2026-11-07: Deployed: Coder's machines on Fly.io, and the chat saved as it goes

- Your word: "Merge and deploy". You made the Fly.io account and saved its token in GitHub as `FLY_API_TOKEN`.
- Merged into main (9421b902) and deployed (run 42325783438). Every step passed, including the tests on GitHub and the admin-only safety tests.
- **On Fly.io:** the app `gofarther-coder-machines` was made, with its internet address and Coder's keys. Coder's machine was built and sent to Fly.io. The site now runs chats' machines on Fly.io (checked in the deploy's log).
- Also live now: jobs keep going when you close the tab, the machine hold, and the chat saved as it goes.
- Checked from outside: the site is up with the new page. Coder refuses anyone not signed in, and its saving address refuses a sender without a job's pass.
- **One more safety step, deployed too:** each Fly.io machine is always given its lock key directly, and a machine without one answers nothing but its health check. Fly.io machines are on the internet, so the key is their only lock; before, it reached them only as a Fly.io secret. Your word: "Merge and deploy". Merged into main (75f65ec8) and deployed (run 42326567782), all steps passing, before the first chat on Fly.io. Tests: 138, plus the 14 admin-only safety tests.
- **Live test on Fly.io (2026-11-07):** you wrote "@coder say hi and list the files in this repo" on canias7/testingforclaude issue #2 at 02:21:35. Coder said "On it" 4 seconds later, made the chat's machine and disk on Fly.io, ran the job, and answered at 02:23:55, about 2 minutes 20 seconds in all, including making the machine: "Done. Hi @canias7. Files in this repo: README.md, notes.md, setup-ran.txt."
  - Checked from outside through Fly.io's front door: the machine answers as Coder's own, in Fly.io's Virginia region (iad). A request without Coder's key is refused ("not allowed"), so the lock works.
  - **It went to sleep by itself at 02:34:54**, about 11 minutes after the job ended (10 quiet minutes, then the every-minute check). Asleep, it costs only its disk.
  - **It woke up for the next message:** your second comment at 02:46:13 woke the sleeping machine. Coder answered at 02:47:58, about 1 minute 45 seconds in all, faster than the first job: "This repo currently has README.md, notes.md, and setup-ran.txt." The machine answers again on Fly.io's front door.
  - So it behaves like Claude Code's machines: one machine per chat, asleep when quiet, woken by your next message with its disk kept.

## 2026-11-07: Coder's machines can run on Fly.io (like Claude Code's VMs)

- Your word: "YES OPTION 2", then "OK LETS START THEN".
- **Each chat gets its own small VM on Fly.io:** 2 shared CPUs, 4 GB of memory and a 10 GB kept disk. It's made from the same Coder machine as today.
- **It stops after 10 quiet minutes, and its disk is kept.** Your next message starts it again; Fly says a stopped machine starts "well under a second", then Coder starts. A job that is working, or waiting to be saved, keeps it on.
- **Your files stay on that disk between messages:** the repo, Coder's changes, and the project's installed packages (like node_modules). The setup script runs again after a restart, which puts back its system packages.
- **Coder gives a machine its newest version only while it's asleep**, never during a job. The disk stays.
- **A machine unused for 30 days is removed with its disk**, like Claude Code's "reclaimed after a period of inactivity". Removing a chat removes its machine at once. Finished work is always on GitHub.
- **Cloudflare stays as the backup.** The deploy button has a new choice: machines on "fly" or "cloudflare".
- **Cost (Fly.io's prices):** about 3.5 cents an hour while a machine runs, and 15 cents per GB a month for each kept disk. A 10 GB disk is $1.50 a month while its chat is kept.
- Fly.io's front door cuts a request that is quiet for 60 seconds, so on long requests (a job's setup) the machine sends a small "still working" signal every 15 seconds.
- Not live yet. Waiting on you: a Fly.io account, its token in GitHub, then "merge and deploy".
- Tests: CD125 to CD129, 138 in all, all passing, plus the 14 admin-only safety tests.

## 2026-11-07: The chat is saved as it goes (like Claude Code)

- Your word: "Do this" (Coder only saved a job's chat when the job ended, so a machine that crashed mid-job lost that job's steps).
- **Now Coder's machine sends each job's new steps to Coder's server every 3 seconds**, and the conversation every 15 seconds. They are kept locked (encrypted) until the job is saved, then deleted.
- **If the machine is lost mid-job** (it restarted, went to sleep, or stopped answering), the steps so far stay in the chat. Your saved values are hidden, as always. A note says the job ended there and its unsaved file changes are gone. Coder is told the same, so your next message carries on from there.
- **Closing the tab right after sending is safe too.** Before, if you closed it while Coder was still setting up (the clone, the setup script), the job could run with nobody saving it, because Cloudflare stops a request whose tab is gone (the old builder's notes say the same). Now the chat counts the job as started before Coder's machine is asked to start it.
- This also fixes a setup script not being able to use your saved keys.
- Tests: CD118 to CD124. 133 in all, all passing. On the branch, not deployed.

## 2026-11-06: A job keeps going when you close the tab (like Claude Code)

- From your screenshots: item 1, "Closing the tab", which I had missed. Before, Coder's machine went to sleep after 10 minutes with no tab open, and the job was lost. A finished job was also only saved while a tab was open.
- **Now each job goes on a watch list when it starts.** Every minute, Coder's server checks each job on the list:
  - this keeps the job's machine awake;
  - when the job ends, the server saves it just as an open tab would: pushed to its branch, the chat kept, and Coder remembers it next time.
- A job comes off the list when it ends, or after 2 hours (a job works for 45 minutes at most).
- While Coder works, the message box says "Coder is working… you can close this tab".
- If a tab stays open while the job is saved somewhere else, it loads the saved chat by itself, with the "Saved to the branch" line.
- **Your question: how Claude Code does it.** Its jobs run on its own cloud machines. The chat history is kept on its servers, so the browser is only a window: "The session keeps running after you close your laptop, and you can check on it or steer it from any device." A machine pauses "after a few minutes without activity", with its files saved.
- **You were right: the old builder had it.** Its "container hold" asked the machine "are you still working?" just before it was put to sleep, and kept it on if so, with a time limit so a stuck one never ran (and cost) for good. Coder now does the same: the machine stays on while a job works (2 hours at most) or while a finished job waits to be saved (30 minutes at most), and sleeps as before otherwise. The every-minute check stays; it is what saves the job when no tab is open.
- Tests: CD112 to CD117. 126 in all, all passing.

## 2026-11-06: Deployed: audit items 3 and 4, and Coder like Claude Code

- Your word: "Merge and deploy". Merged into main (3d57f2b4) and deployed (run 42306004077), with the admin-only safety tests passing on GitHub too.
- Checked from outside, with no sign-in and no Grok: the page is up and has the new parts (Create PR buttons, Rewind, the branch and repository menus); the page sends the sign-in proof; Coder's API refuses anyone not signed in; the key adder refuses anything without a job's pass; model.gofarther.dev doesn't answer.
- **Everyone signs in once more, you too** (password, then the emailed code). Reload any Coder window already open (desktop app: View, then Reload; phone: close the app and open it again). Coder's machines pick up the new image for new chats within about 10 minutes.
- No recorded browser test this time: it would need a sign-in, which emails a code, and tests never send sign-in emails.

## 2026-11-06: Audit items 1, 2 and 4 done; Coder closer to Claude Code

- Your word: "Do 1,2,3,4", then "Finish all this" (about the differences from Claude Code's docs).
- **1. The open model server is gone.** Its address was deleted. It was the only one using its tunnel, and none of your Workers used it. Nobody on the internet can reach it now. The tunnel itself ("gofarther-ml") is still listed in Cloudflare, because GitHub's Cloudflare key can't delete tunnels. You can delete it there (Zero Trust, Networks, Tunnels), and switch off the computer that ran it.
  - "list old stuff" now also lists DNS records, tunnels, and which Workers use them. "delete old stuff" has a second word, DELETE MODEL SERVER, that deletes only this.
- **2. The old gofarther-ai project is stopped, and its data is kept.** Its 6 scheduled jobs are switched off (they were the only thing still using it; one deleted rows older than 90 days every night). The table that let any account mark a mail domain as its own is closed, and so is the one anyone could change. Its 21 working functions now answer "shut down" (the other 4 already did). Their code was saved first, twice, and the two copies were compared; you have it as a file in the chat. Nothing was sent from it since July.
- **4. The last gaps in Coder's machine are closed.** While Coder's app runs git, any other repository inside the project is moved aside and put back after, so git can't open one the AI made. A final check had found three more ways in; all three are tested now.
- **Like Claude Code (from the comparison with its docs):**
  - On GitHub, a stranger's @coder gets no reply at all. Auto-fix asks you first when a review comment is unclear. Coder's questions show their choices on GitHub (they showed "[object Object]").
  - **Create PR** and **Create draft PR** buttons in the chat bar, once the branch has work. Coder writes the title and description.
  - **Web pages are read by a separate reader.** It answers Coder's question from the page, so nothing hidden in a page reaches Coder itself. Pages up to 100,000 characters, each read once per 15 minutes.
  - **The starting branch** is picked under the message box before the first message, next to the environment.
  - **Review on the pull request:** when you ask, Coder posts its findings as comments on the pull request's lines.
  - **Rewind:** each of your messages has a Rewind button: restore the code and the chat, the chat only, or the code only. Code goes back by undoing the later jobs with new commits, never by deleting anything on GitHub.
  - **Network and key changes reach a job that is already running**, like Claude Code ("within about a minute"): every running chat on that environment gets them at once. A job started from GitHub gets the network setting, never the keys.
  - **Keys are added outside Coder's machine**, like Claude Code. Your saved keys' values no longer go to the machine. Its proxy sends each request for a keyed site to Coder's server with that job's own pass, and the server adds the key and sends it on (headers, body keys, OAuth, Google Cloud and AWS signing, the same as before). So nothing on the machine, even with admin rights, can read a key. It can only use one for its own sites, while its job runs.
  - **Several repositories in one chat**, like Claude Code: under the message box, before the first message, "+ Repository" adds up to 3 more of yours (each shows as a tag with ×). Each one gets its own folder next to the chat's first one, prepared and saved the same safe way, on the chat's branch in its own repository. Coder can work in all of them, and open a pull request in any of them. Rewind, Undo and See changes still cover the chat's first repository only.
  - Kept as they are: Coder reads CODER.md (your word: "we not doing claude md we doing coder md"), and only the setup script's install lines run as admin (safer than Claude Code's whole script).
- Tests: CD98 to CD111 and CD94b, plus the others above; 120 in all, passing. On the branch, not deployed.

## 2026-11-06: The emailed code is really required now (audit item 3)

- Your word: "Do 1,2,3,4". This is 3.
- **Both steps, every time.** Signing in is still your password, then the code we email you. What changed is that Coder's server now checks that both steps really happened on gofarther.dev before it lets anyone use Coder.
  - The password step gives the page a ticket that lasts 15 minutes. The code is only accepted with that ticket, for the same email. If it runs out, the card goes back to the password step and says "Start again".
  - The code step gives the session plus the server's own proof. The page sends the proof with every Coder call. Without it, Coder answers "Sign in again."
  - A new account also needs the emailed code.
  - The password check no longer leaves a spare session behind. Only that one is ended, never your other devices.
- **Three reviewers checked it. I fixed everything they found:**
  - **A gap around password resets is closed too.** Coder now remembers your password the first time you sign in after this ships (a scrambled copy that can't be turned back into your password), and later sign-ins must use that same password.
  - **If you ever change your password outside Coder** (Supabase's dashboard or a reset email), Coder will say "That email and password do not match." To fix it, delete one file in Cloudflare: R2, bucket `gofarther-coder`, `coder/<your user id>/signin-pin.json`. The next sign-in then remembers the new password.
  - **Wrong codes are limited:** 5 tries per email every 15 minutes. After that, the card says how many minutes to wait. A right code resets the count. A new password step doesn't. If the storage ever refuses the counting, sign-in still works.
  - **A short hiccup no longer signs you out.** If the sign-in service is busy or down when your session needs renewing, you stay signed in and Coder says to try again in a minute.
  - **What you were typing is kept.** When Coder sends you back to sign in, the text in the chat box (or a message that was on its way) comes back in the box after you sign in.
  - **Old Coder tabs reload by themselves.** A tab left open from before this change now moves to the new page as soon as you open a new one. Before this fix, it would have signed you out about once an hour.
- **No more stuck page.** When a session ends (you signed out on another device, for example), the page now goes back to the sign-in card, which says "Sign in again." It does this once, never in a loop. If the sign-in service can't be reached, you stay signed in and Coder says to try again in a minute.
- **After this goes live, everyone signs in once more, you too.** Sessions from before have no proof. That's expected. Also reload any Coder window that was already open (desktop app: View, then Reload; phone: close the app and open it again).
- No new design: "Sign in again." and the new messages appear in the sign-in card's usual message line.
- Tests: CD86 to CD89 (new file `coder/test/auth-proof.test.mjs`). CD13 and CD22 changed only where the ticket and proof are now needed. CD22 now also gives the account's id and the bucket, which the password step needs.
- On a branch, not deployed. Live after "merge and deploy".

## 2026-11-06: Audit item 4, first part: three reviewers checked the fix, and their findings are fixed

- Your word: "Do 1,2,3,4". Three reviewers checked the fix below. All 14 of their findings were right, and they're fixed. A few of their suggested methods were changed, and the reasons are in the record.
- **The AI's leftover programs are really stopped now.** A program that keeps restarting itself under a new number could survive the old stop and change files while the app was saving. Now the system stops all of the AI's programs at once. If that fails, the app doesn't touch the files.
- **Giving files to the AI's user can't be tricked.** If a folder was swapped for a link at just the wrong moment, files outside the project could be handed over. The app now holds each folder open while it works in it.
- **Nothing is left out without a word.** If a save skips a folder that has its own repository, the chat says "Not saved: …" and names it. A submodule the AI moved to a newer commit (like "update the theme") is saved again. The app reads the commit itself and never runs git inside that folder.
- **Faster saves on big projects.** Folders git ignores (like node_modules) aren't searched any more. On a test project with 176,000 files, that check went from 0.5 s to under 0.1 s. Handing the files over at the start of a job takes 0.6 to 0.9 s instead of 1 to 1.6 s.
- A folder nested too deep for the system no longer blocks a chat. The job still starts, and the save names the folder to delete.
- The app reads CODER.md and the memory file only if they're the AI's own plain files, never a second name for another file.
- **The deploy button now also runs the safety tests that need admin rights.** Before, it skipped them.
- 8 new tests (98 in all). They pass as admin, and as a normal user with the admin-only ones skipped. On the branch, not deployed.

## 2026-11-06: Audit item 4, first part: Coder's app can't be steered by the AI's files

- Your word: "Do 1,2,3,4". This is the first part of 4 (two of the root findings on Coder's machine).
- **A repository the AI makes inside a project is left alone.** Before every save, undo or branch switch, Coder's app looks for any folder in the project that has its own `.git`. Git never runs inside it and it's never saved, not even as a submodule. Everything else is saved as before. Repositories with ordinary submodules work as before, and a folder that is plain again (its `.git` removed) is saved again.
- **Project folders can't be swapped.** The folder holding all projects now belongs to the app, not to the AI's user. The app makes each project's folder itself and gives only that folder to the AI's user. If a project's folder is ever a link, the app refuses to work in it and says so.
- **Giving files to the AI's user** now goes one file at a time. Links are never followed, and a file that also lives somewhere else (a hard link) keeps its owner.
- The app runs git by its full name, with system folders only.
- Very rare: if a folder with its own repository has a name that isn't plain text, Coder says so and doesn't save until it's renamed.
- 5 new tests (CD90 to CD94); all 90 pass. On the branch, not deployed.

## 2026-11-06: Full platform audit

- Your word: "do full platform audit, imma go to bed".
- It was read-only. Nothing was changed, deployed or merged. No Grok calls were made, and no sign-in emails were sent.
- It covered 19 areas: the 15 planned, plus 4 that a final check said were missing. Separate reviewers challenged each finding, and duplicates were merged. Your usage limit cut off the last 12 checks, so I checked those against the code myself.
- **The report is not in this repository.** The repository is public, and the report describes problems that are still live. You have it as a file in the chat (`audit-2026-11-06.md`).
- The audit had left a folder of test keys (`ca/`) in the repo folder. I moved it out before anything was committed.
- Nothing gets fixed until you choose what to fix.

## 2026-11-06: Environments like Claude Code's

- Your word: "make it like claude code", after I checked Claude Code's docs (code.claude.com/docs/en/cloud-environments).
- **Your own environments.** Environments now belong to you, have names, and aren't tied to repos. Default is made for you.
  - Each environment holds the network setting, the keys, the setup script and the variables, and they apply to every chat that uses it. A key saved from one chat reaches every chat on that environment.
- **Picking one.** A chat picks its environment under the message box, before its first message, like Claude Code's picker. "+ Add environment…" makes a new one and opens it.
  - After the first message the pick is fixed, as in Claude Code's docs. The Environment button then edits that environment.
  - A repo's next chat starts with the environment used (or made) most recently for that repo.
- **The Environment window** shows the environment's name, with a Name row to rename it and "Archive this environment". Default can't be renamed or archived.
  - An archived environment leaves the list, but chats that already use it keep working.
- **Nothing is lost.** Each repo's settings from before move into an environment named after the repo the first time one of its chats needs them. The old files stay where they were.
- **Coder's cards.**
  - Coder knows which environment the chat uses. Its setup-script and "Allow this site?" cards name that environment, and the key card says the key is saved on it.
  - Like the "testing2" card you saw in Claude Code: when a chat uses Default and something is only for this repo, Coder offers "Create new environment?" (name, network, repository, setup script; Deny / Create environment). This chat keeps its environment, and new chats of this repo start with the new one.
- Previews checked on the live page with this new page code; live after "merge and deploy".

## 2026-11-06: Like Claude Code: the question card, undo when it isn't clear, where a saved key lives (2, 3, 4)

- You tested all 18 tools in Claude Code and in Coder, and asked for 2, 3 and 4 of the differences.
- 2. **The question card** now looks and works like Claude Code's.
  - The question sits on top, and each choice has a short explanation under it. The recommended choice is first, says "(Recommended)" and is already chosen.
  - There's an "Other" choice with a box to type your own answer, and Coder can allow several choices.
  - Skip and Submit buttons (Ctrl+Enter also submits), and a "Needs your input" tag while it waits.
  - Your choice is kept even if the page redraws. Questions in older chats still show.
- 3. **Undo when it isn't clear.** If Coder's last job changed nothing (like a review) and you say "undo", it first asks which one you mean, the way Claude Code did: that job's files, or something else such as an environment change or a saved key. Coder's app now tells Coder which job is the last one that changed files, and the undo tool won't run until you've chosen. When the last job did change files, undo happens straight away, as before.
- 4. **After you save a key** on the card and Coder uses it, Coder says in one line where it's saved (this repo, only sent to that site) and that you can remove it in Environment → Network secrets.
- You said there's a bigger difference you noticed; waiting for it.
- On the branch; live after "merge and deploy".

## 2026-11-06: Deployed, and the same test recorded again in the browser

- Merged and deployed (your word). Same browser test, recorded again (3.4 minutes, sent in the chat):
  - tree was installed as admin and ran (v2.1.0);
  - the broken line was reported with its exit code and where to fix it;
  - the card came only after Coder ran the line;
  - after Decline, Coder now says the right thing: "The setup script change was declined, so it stays as echo "setup ok" > setup-ran.txt."
- The chat's top bar stays on one line in the video.
- Coder's tools right now, listed for you: read, write, edit, grep, glob, lsp, bash, monitor, stop_job, web_fetch, Grok's web search, ask_user, todo, request_secret, propose_env, review, undo_last_job, pull_request (18).

## 2026-11-06: Recorded browser test of the setup script, and one fix

- Your word: live tests in the browser, recorded. Done on gofarther.dev with the test account, only by clicking and typing. Recording: 3.4 minutes, sent in the chat.
  - In the Environment window, network set to Trusted and setup script set to `apt-get install -y tree`. Coder's app installed tree as admin, and Coder ran `tree --version` (v2.1.0).
  - A broken line added in the window: Coder said which command failed (exit 127) and that it can be fixed in Environment → Setup script.
  - Script and network put back in the window. Asked for a "cache" folder line, Coder ran it first, then showed the card. Decline worked.
- Found: after Decline, Coder said the script "still has the failing nonexistent-tool-xyz line", which you had already removed in the window. Coder trusted its memory of the chat over the script it was given.
- Fixed: when you change the setup script or network in Environment between messages, Coder's app tells Coder in the message itself, with the new script and whether it ran fine. The note stays in the chat's history. The chat still shows only your words.
- On the branch; live after "merge and deploy".

## 2026-11-06: The chat's top bar stays on one line

- Your "Ok" to the fix: on a computer, a long chat title or branch no longer pushes "See changes" onto a second line.
- They are shortened with "…" instead, and the whole name shows when you point at it. The branch gives way first, then the title.
- The repository name stays whole unless the window is narrow (under 1100 pixels).
- Phones keep their layout.
- Preview checked at 1280 and 1024 pixels wide. Live after "merge and deploy".
- Your word for live tests from now on: done in the browser, the way you'd use it (Environment window, chat box, cards), and recorded.

## 2026-11-06: Setup script changes deployed and checked live

- Merged and deployed (your word). Checked in a new chat on the test repo:
  - 1. On the Trusted network, the setup line `apt-get install -y tree` was installed as admin by Coder's app ("Setting up tree (2.1.0-1)"), and Coder then ran `tree --version` (v2.1.0).
  - 2. With a broken setup line, Coder said: "The setup script failed: nonexistent-tool-xyz --install exited with code 127 (command not found). You can fix it in Environment → Setup script; new chats run the fixed script." No card was forced.
  - 3. Asked to add a line that makes a cache folder, Coder first ran `mkdir -p cache`, then the whole new script, and only then showed the card.
- The test repo was set back afterwards: the original setup script, Full network.

## 2026-11-06: The setup script, like Claude Code's (all 3)

- Your word: "Do the 3 of them", after comparing Coder with Claude Code's docs.
- 1. **System packages.** In Claude Code the setup script runs as admin, so `apt install` works. Now a setup line like `apt-get install -y jq` works in Coder too, with or without sudo.
  - Coder's app runs those lines itself, as admin. Only the checked package names go to apt, and your network setting applies.
  - Every other line still runs as Coder's own user. So a setup script can never reach your GitHub token or keys: on Coder's machine they sit next to it, while Claude Code keeps them off its machine.
  - The Setup script page says so.
- 2. **A failed setup, the way Claude Code handles it.** Coder says which command failed and its exit code, and that you can fix it in Environment → Setup script. It offers a fix on the card only if it has one it tried. It carries on with the rest of the work and never makes up results. This replaces the change from earlier today that forced a card every time.
- 3. **Only tried lines.** Like Claude Code, Coder only proposes setup lines it ran itself in that chat and saw work. A package must exist; the machine now keeps Debian's package list so names can be checked.
- On the branch; live after "merge and deploy".

## 2026-11-06: Deployed, and the fixes checked live

- Merged and deployed (your word). The Setup script page shows its new line, and links no longer swallow bold text.
- Checked live in a new chat:
  - Coder named the main branch and the chat's branch correctly ("The main branch is coder/testingforclaude-c51d, and this chat is on coder/testingforclaude-58qkcgew").
  - A broken setup script is now raised: "nonexistent-tool-xyz --install failed because that command is not installed (exit 127)". But Coder didn't put a fix on the card by itself.
- So the reminder now asks Coder to put the fixed script on the card straight away, with the failed command as the card's reason. This is on the branch and goes live after the next "merge and deploy".

## 2026-11-06: Full live test of Coder, and three fixes it found

- Your word: "lets just test all we added". Tested live on gofarther.dev (test account, canias7/testingforclaude, real Grok and GitHub). All passed:
  - a new chat answers;
  - every tool in one job (search, read, write, edit, commands, code check, web fetch, background job with check and stop, the checklist);
  - question buttons; a picture ("BLUE 42"); @README.md;
  - memory in a new chat ("teal"); an "always" style in a new chat, then forgotten; a CODER.md rule;
  - Low and Extra high effort;
  - review and security review (as Coder's own tools); undo;
  - pull request #8; @coder on GitHub (Coder's bot answered on the pull request); auto-fix from a review comment (it deleted the file and updated #8);
  - the Environment window (4 rows, 4 network levels, 7 secret types, script, variables);
  - None and Trusted networks with the "Allow Coder to reach example.com?" card (Approve, then 200);
  - the key card (the key arrived; it never showed on the page); a Basic key added in the window, reachable even on None, only under its path;
  - Stop; two chats working at once; See changes; Remove chat; the front page and sign-in card.
- Found and fixed (on the branch, live after "merge and deploy"):
  - 1. Coder proposed `sudo apt-get install jq` for the setup script. The setup script runs as Coder's own user, without root, so that can never work, and every new chat's setup then failed. Coder is now told this; a proposal with sudo or apt-get is refused with the way that works (install into the project: npm ci, a Python virtualenv); and the Setup script page says it in one line.
  - 2. After a failed setup, Coder answered "Hi. What do you want to work on?" as if nothing had happened, although its instructions said to raise it. Now it is always reminded once, before it finishes, to name the failed command and propose a fix on the card (like the install reminder).
  - 3. Coder guessed the main branch was called `main`, and a command failed in a repo where it isn't. It is now told the repo's main branch and this chat's branch, like Claude Code.
- Noticed, not changed: variable values show as [hidden] in the chat (on purpose, from the audit). The test repo's main branch is still named `coder/testingforclaude-c51d`, left over from before the empty-repo fix.

## 2026-11-06: The iPhone app is in TestFlight

- The owner created the app in App Store Connect (GOFARTHER, dev.gofarther.app); Apple's API refuses to make apps ("The resource 'apps' does not allow 'CREATE'"), so that one step stays on the website.
- Then the "build phone apps" button with "testflight" ticked: the app ID check passed, the iPhone app was built, signed by Apple's cloud signing with the owner's key, and uploaded: "Upload succeeded … EXPORT SUCCEEDED". Apple processes a new build for a few minutes before it shows in TestFlight.
- To install on an iPhone: the TestFlight app from the App Store, and the owner added as an internal tester in App Store Connect → the app → TestFlight.
- (The run's wording no longer blames the key's role when Apple refuses an action it never allows.)

## 2026-11-06: TestFlight run: app ID registered; it now tries to make the app too

- The second press got through the secrets check and registered the app ID dev.gofarther.app with Apple using the owner's key, then stopped: the app isn't in App Store Connect yet.
- Owner: "can't you do that". The run now also tries to make the app in App Store Connect with the key. If Apple allows it, the run carries straight on to build, sign and send to TestFlight; if Apple refuses (its API may not allow making apps), it shows Apple's own words and the steps for the short form in App Store Connect.

## 2026-11-06: First TestFlight press: one secret missing, and a fix

- The first press stopped at the secrets check: APPLE_API_KEY_ID isn't in GitHub's secrets yet (the other three are). Nothing reached Apple.
- My bug, fixed: the check (and the key clean-up) ran in a folder that doesn't exist before the code is checked out. The check now also drops a space or new line pasted with a value (the Team ID had one), and names any value that doesn't look right (Team ID and Key ID: 10 letters and numbers; Issuer ID: the long ID with dashes; the key: the whole .p8 file).

## 2026-11-06: The Apple key goes in GitHub's secrets, not the chat

- The owner offered to give the Apple API key in the chat. Not in the chat (it would be stored in the conversation; the rule is Claude never sees secret values): the owner puts it in GitHub's secrets, and GitHub's Mac machine uses it.
- The TestFlight run now first uses the key to register the app ID (dev.gofarther.app) with Apple when it isn't there, and checks the app exists in App Store Connect, stopping at once with a plain message if not (Apple's API cannot create the app itself, so that one step stays in App Store Connect). A wrong key gets a message naming the secrets to check.

## 2026-11-06: Phone apps build; TestFlight ready to switch on

- "build phone apps" ran: the Android app (GoFarther-android.apk, 3.7 MB) and the iPhone app (Xcode: BUILD SUCCEEDED, ID dev.gofarther.app) both build on GitHub's machines, free.
- The button now has a "testflight" box: it signs the iPhone app with Apple's cloud signing (an App Store Connect API key; no certificate files copied anywhere) and sends it to TestFlight, to install on a real iPhone. It needs four GitHub secrets the owner adds: APPLE_TEAM_ID, APPLE_API_KEY_ID, APPLE_API_ISSUER_ID, APPLE_API_KEY_P8. The key file exists only during the run and is removed after.
- The app answers Apple's encryption question once in its settings (it only uses standard HTTPS), so TestFlight doesn't ask on every build.

## 2026-11-06: Live checks after the outage fix, and a small display fix

- Live: Coder's machine starts again (a new chat answered "Hi. What do you want to work on?").
- Live, Trusted network: npm answered 200; example.com was blocked ("CONNECT tunnel failed, response 403"); web_fetch on example.com was blocked by the site list too. The test repo is back to Full.
- Fixed: a link right before the end of bold text swallowed the closing ** ("**curl https://…:**" showed its asterisks). Links no longer take a * at the end.

## 2026-11-06: The phone apps, started (iPhone and Android)

- coder/mobile: the phone app (Capacitor), gofarther.dev in its own app like the desktop one, named Go Farther with the GF icon and a plain GF splash screen (ID dev.gofarther.app).
- In the phone app the page hides the download buttons, opens links to other sites in the app's own browser sheet (so the app never gets stuck on another site), and keeps GitHub's sign-in inside so Connect GitHub comes back to the app. Checked by pretending to be the app in a browser.
- The page now keeps clear of the status bar, the notch and the home bar on phones (zero on computers, so nothing changes there).
- A new button, "build phone apps": the Android app as GoFarther-android.apk (installs on an Android phone directly), and the iPhone app built for the simulator to check it compiles. Free (public repository).
- Next: the owner has the Apple certificates; with them as GitHub secrets the iPhone build can be signed and sent to TestFlight, to install on a real iPhone.

## 2026-11-06: Fix: Coder's machine could not start after the last deploy

- My mistake in the deploy that matched the Environment to Claude Code's docs: the new file that signs and fetches tokens for secrets (coder-auth.mjs) was not on the list of files copied onto Coder's machine. The machine's program could not start, so every Coder job failed with "Failed to start container" from that deploy until this fix is deployed.
- Fixed (one line in the container's Dockerfile), and a new test builds exactly the files the Dockerfile copies and checks the program starts, so a missing file fails the tests before any deploy.
- The live check of the new Environment window itself passed: saving Trusted from the window, adding a secret with the Add secret form (listed without its value) and removing it all worked; the test repo is back to Full.

## 2026-11-06: Desktop and phone apps, started

- The plan (owner: "start making the desktop apps and mobile apps … so we don't stay behind"): the apps are gofarther.dev in their own window, like Claude's desktop app is claude.ai. So every feature built on the site shows up in the desktop and phone apps at once, with no separate app updates. The apps add what only apps can: their own icon, menu and shortcuts, and later notifications.
- Phones, now: gofarther.dev can be installed from the phone's browser (iPhone: Share → Add to Home Screen; Android: menu → Install app). It opens full-screen with the GF icon, named Go Farther. Chrome's own check finds nothing stopping it.
- Desktop, built and tested here: coder/desktop (Electron, what Claude's and VS Code's desktop apps use). One window; the usual menu (copy and paste on a Mac need it); links to other sites open in the browser; GitHub's sign-in stays inside so Connect GitHub works; a small offline page; only notifications and copying allowed. Inside the app the page hides its "Download for Mac / Windows" buttons.
- A new button, "build desktop apps" (GitHub Actions), makes GoFarther-mac.dmg and GoFarther-windows.exe on GitHub's Mac and Windows machines. Free: the repository is public. By default it only keeps the files with the run; ticking "publish" makes a public release the front page's Download buttons can point to.
- Not signed yet: that needs the Apple Developer Program ($99 a year, also needed for the iPhone app) and, optionally, a Windows certificate. Until then the Mac asks once in System Settings → Privacy & Security → "Open Anyway", and Windows shows "Windows protected your PC" → More info → Run anyway.
- Next: the phone apps (Android first: it can be installed without a store; iPhone needs the Apple account). Google Play is $25 once.

## 2026-11-06: Environment matched to Claude Code's docs (1-7)

Checked against code.claude.com/docs/en/cloud-environments.
- 1. Four network levels, like Claude Code's: None, Trusted (the default list), Full, and Custom (your own sites, with an "Also include the default list" box). Older "Limited" settings read as Custom with the default list.
- 2. New repos start on Trusted, like Claude Code's Default environment (was Full). Repos already saved as Full stay Full. Approving "Allow this site?" on Trusted switches to Custom with the default list plus that site.
- 3. The default list is Claude Code's: about 160 sites (npm, PyPI, RubyGems, crates, Go, Maven, NuGet and other registries; GitHub, GitLab, Bitbucket; Docker and other container registries; Google Cloud, Azure, AWS; Ubuntu, Anaconda, HashiCorp, Datadog and more).
- 4. Sites with a saved secret stay reachable at every level, even None.
- 5. Keys are never sent to package registries, GitHub or Anthropic's API, even if a secret lists them.
- 6. The setup script gets about 5 minutes (was 10), and runs again when the script or the network setting changes, or after about 7 days, like Claude Code's cache.
- 7. More secret types: body parameter (added to JSON and form bodies), OAuth 2.0 client credentials (token fetched and renewed by the proxy), Google Cloud service account, and AWS SigV4 (each request signed; checked against AWS's own test examples).
- Coder's web_fetch follows the site list like any other request; the docs name only GitHub, connectors, sites with a saved secret and Anthropic's own API as skipping it. Grok's web search (on xAI's side) is unaffected.

## 2026-11-06: The Environment window, like Claude Code's

- The Environment button opens a window like Claude Code's "Edit cloud environment": four rows (Network access, Network secrets, Setup script, Environment variables), each with its own page, Back, Cancel and Save changes.
- Network access: None (no internet at all), Limited (package sites plus the sites you allow, `*.example.com` allowed) or Full.
- Network secrets: a list with remove, and an Add secret form: name, secret type, one or more websites (`*.` for subdomains), optional path prefixes, one or more headers (name, prefix, value), and a "resolved curl example". Coder never sees the values; Coder's own key card still works too.
- Setup script: a code box with Choose file (up to 64 KB) and copy.
- Environment variables: one box in .env format. Like Claude Code's, the values are shown again and are not for secrets.

## 2026-11-06: Live test fixes: no node_modules on the branch, paragraphs, commit titles

- Live test passed: the setup-script offer after `npm install` (card shown; Decline kept the script), no Review/Undo buttons in the top bar, "do a security review" used Coder's review tool, "undo that last job" reverted it, answers show bullet lists.
- Found and fixed: (1) a job's `npm install` put node_modules and npm's cache on the branch; installed packages and caches are now never committed (Python, Rust and Yarn ones too). (2) When Grok's answer came in two parts (before and after a web search) they ran together ("tips.- Keep"); now two paragraphs. (3) A job that ended with a card got a commit titled "proposed a new setup script"; it now uses what Coder said about the work.

## 2026-11-06: Fix: Coder offers installs for the setup script

- Live test: Coder ran `npm install` for a new package and finished without offering to add it to the setup script. Now, when a job ran an install the setup script doesn't do, Coder's app reminds it once before it finishes, and it offers the change on the approval card. Not for GitHub jobs.
- The fake Stripe test key was deleted from the test repo.

## 2026-11-06: Review and Undo are now things Coder does when asked; nicer answers

- The Review menu and the Undo button are gone from the chat's top bar. Instead Coder has two new tools it calls itself: "review" (code or security; it gets the branch's changes plus the checklist and answers with findings, changing nothing) and "undo_last_job" (the app reverts the last job's commit and pushes when the turn ends, like the old button). Just say "review my changes", "do a security review" or "undo that".
- Answers are formatted: bullet and numbered lists, small headings, bold, `code`, links, and source marks like [[1]] show as small numbered chips.
- Tested live: the setup-install offer (2) is checked in the next live run.

## 2026-11-06: Fix: Limited network crashed Coder's machine

- Live test: with Limited on, the first blocked request ("example.com") crashed the whole machine ("Coder's machine restarted"). A connection reset on a blocked site had no error handler. Fixed, plus a safety net so a network error can never stop every job again.
- Coder's tool output no longer shows Node's "experimental" proxy warning.
- Live so far: effort picker ✓ (Low/Medium/High/Extra high, High selected); setup script saw no variable ✓ (var=[]); failed setup → Coder named the command and exit 127 and proposed a fixed script on the card ✓; Approve saved it ✓.

## 2026-11-06: Effort levels match xAI's docs

- xAI's reasoning guide (docs.x.ai/docs/guides/reasoning) lists Grok 4.7's efforts as low, medium, high (its default) and xhigh. The picker now offers Low, Medium, High and Extra high, and starts on High like xAI (it was Medium, and Extra high was missing). The landing page chip says High.

## 2026-11-06: Environment like Claude Code's (1-5)

- 1. The setup script can no longer read the owner's variables or keys (it runs with neither, like Claude Code).
- 5. A new approval card: Coder proposes an environment change with a tool (propose_env), the card shows exactly what would change, and nothing changes until the owner presses Approve.
- 2. After Coder had to install something every chat needs (npm ci…), it proposes adding it to the setup script on that card.
- 3. When the setup script fails, Coder is told the exit code and output, says which command failed, and proposes a fixed script on the card.
- 4. Network access per repo, in the Environment panel: Open (any public site, as before) or Limited (package sites like npm, PyPI, GitHub, plus the repo's list, plus sites with saved keys). A blocked request tells Coder, which asks "Allow Coder to reach this site?" on the card. Where the machine allows it, a firewall makes the proxy the only way out; where it doesn't, the list still covers tools that use the proxy setting, and Coder is told which.
- None of this can be proposed from GitHub jobs.

## 2026-11-06: Last audit item: keys stay hidden even if removed mid-job

- Each job's key values are kept sealed until the job ends, so its saved chat still hides them if the owner removes the key while the job runs.

## 2026-11-06: Audit #3 fixes (secrets and the latest changes)

- The key middleman can no longer be crashed by a bad request (bad port, broken request, odd characters); before, one bad request from Grok's commands could stop every chat on that machine.
- Keys only go in real key headers (Authorization, or names ending in Key/Token/Auth/Secret), never in ones a website copies back like Origin or Host. The card now shows how the key is sent. If a website copies the key into its answer's headers anyway, that header is dropped before Grok's command sees it.
- Keys must be plain characters (no spaces, no accents); "Basic" keys get the trailing colon Stripe-style APIs expect.
- The memory file is handed to Grok's user through the already-open file, so a swapped-in link can no longer trick root into giving away a protected file. Leftover commands from an earlier job are stopped when a new job starts.
- Jobs from GitHub can't ask for keys, and never get the "welcome back" recap (it would be posted publicly).
- @coder on a pull request from a fork no longer tries to use the fork's branch.

## 2026-11-06: Fix: Coder pops up the key card instead of explaining

- Live test: asked to check a Stripe balance with no key saved, Grok told the owner to export a variable instead of opening the card. Its instructions now say to call request_secret right away and never to give set-up steps for keys.

## 2026-11-06: Secrets that Coder never sees (like Claude Code's network secrets)

- When a job needs an API key (Stripe, OpenAI…), Coder asks with a new tool, request_secret, and a card pops up in the chat: "Coder needs a secret for api.stripe.com", a box for the key, Decline / Save. Nothing is shown anywhere until Coder asks.
- The key is saved sealed with the repo's environment (Coder's storage, never GitHub, never the chat). On each job, a small proxy on Coder's machine adds it to HTTPS requests for that one host. Grok and its commands never have the key: they just call https://api.stripe.com/... and the proxy fills it in.
- Not given to jobs started from GitHub (@coder, auto-fix), same as the variables. If a key ever shows up in output, the saved chat shows [hidden].
- Saved keys appear in the Environment panel only as host names, with x to remove one.
- Works for curl, Python, git and most tools; Node's own fetch only when it honours the proxy setting.

## 2026-11-06: @coder jobs show a short label in the chat

- Retest found the chat showing Coder's whole safety wrapper for an @coder comment. It now shows "@you on GitHub: what you asked", like auto-fix's short label. Coder still gets the full, wrapped text.

## 2026-11-06: Coder's file tools can open its own memory file

- In the retest, saving or forgetting a style showed a red "error" step: the read tool only opens files inside the project, and Coder's memory file is kept outside it (so it never reaches GitHub). Coder fell back to the shell and finished, but it looked broken. Now read, write and edit may also open that one memory file, nothing else outside the project, and never through a link.

## 2026-11-05: Fix: pictures stay for the whole job

- Full retest found it: since the audit change "pictures go to Grok once", a job that read files first and described the picture at the end had lost it, and Grok invented one ("a teal square with a robot"). Pictures now stay for every step of the job (like Claude), and leave only the saved history afterwards. Costs a little more per job with a picture; correctness first.

## 2026-11-05: Saved styles followed strictly (like Claude Code's output style)

- Live test: "always keep it short" was saved in memory but a new chat only half-followed it. In Claude Code a chosen output style is its own setting with its own instructions, not a memory note. So now Coder saves a style as one memory line starting "Style:", and those lines are given to it as their own "THE OWNER'S STYLE" section right after its main instructions, overriding the default. "Forget it" deletes the line.

## 2026-11-05: How Coder talks (its main instructions rewritten)

- On your word, Coder's system prompt has a new "HOW YOU TALK" part: it leads with the answer; short and plain by default; shows evidence ("npm test: 12 passing", the error line), never "all tests pass" without the command; adapts to whatever you ask ("explain…", "teach me…", "keep it short", or any style you describe) for the rest of the chat, and if you say "always" it saves that style in its memory for the repo.
- From the Claude Code docs: comments in code only where the code is not obvious (or when asked); pull request descriptions say what changed, why, how it was checked and any risks; and when you come back to a chat after 2+ hours it starts with a one-line recap.
- No fixed style picker (your call: "more customizable, whatever the user asks").
- Default style is EXPLANATORY (your word): after the result, Coder explains what it changed and why, with an "Insight:" line for non-obvious choices. "Keep it short" / "less explaining" switches to the brief style.

## 2026-11-05: Noted for later: buttons → tools the model calls

- Your word: features like Review, Security review (and similar front-end buttons such as Undo) should become TOOLS that Coder calls itself when you ask in the chat ("review my changes"), not front-end buttons. Parked for later.

## 2026-11-05: Live test of the edge cases (recorded)

- Gloopy tab shows "Coming soon." Security review ran and found nothing serious, with reasons.
- Auto-fix off switch: with it Off, a failing check on pull request #5 started no fix for 3 minutes; switched back On.
- Binary files: read and edit both refused with "is a binary file (not text); use bash".
- Web fetch to local addresses (localhost, cloud metadata, a disguised IPv6 loopback): Grok refused to even try, twice; our own block was checked against real addresses on a machine earlier.
- Not tested live (covered by the automated tests): a 1 MB write (it would cost a lot of Grok output), fork protection (needs a second GitHub account), the 3-tries limit (Coder fixes on the first try), Undo overlap (Undo always reverses the newest job). Finishing GitHub connect needs you (Disconnect → Connect on your account).

## 2026-11-05: Live test of the rest (recorded)

- CODER.md: Coder added one with a rule ("End every answer with: -- checked by Coder") and every later answer in that chat followed it.
- Memory per repo: told to remember "the owner's favourite colour is teal" in one chat; a brand-new chat answered "Teal." without opening files.
- Comments on diff lines: a comment on the workflow's node-version line ("use Node 22") was done exactly.
- Workflows permission works: Coder added .github/workflows/test.yml.
- Auto-fix from a failed check: Coder opened pull request #5 with a deliberate bug; GitHub's check failed; within seconds Coder fixed it, ran the same test (passed) and updated #5.
- Small fix: the chat line for an auto-fix now shows the real reason ("Auto-fix: The check "test" failed") instead of the safety label.

## 2026-11-05: @coder on a pull request works on that pull request's branch

- Live test: `@coder` on pull request #4 did the job in a new chat on a new branch, so the change would not have shown in the pull request. Now, on Coder's own pull request, @coder continues the chat that owns its branch; on anyone else's pull request (same repo, never a fork), a new chat starts from that pull request's branch.

## 2026-11-05: Full live test, and the landing-page text fix

- Recorded live run on gofarther.dev (test account, real Grok and GitHub): every tool worked (todo, glob, read, write, edit, grep, lsp diagnostics, bash, background job + check + stop, web fetch, Grok's web search), the question buttons (Coder then fixed the type error), Environment (setup ran; GREETING set but never printed), pictures (a clear picture read exactly; a faint one was misread by Grok), @file, Review (real findings), a pull request from the chat (#4), See changes, Undo (Revert commit), and the Remove box.
- Found: what you type on the landing page is not carried into the chat box after sign-in. A fix was made, then reverted on your word ("not worried about the landing page thing").

## 2026-11-05: Audit #2 fixes (1, 2, 5, 6, 10, 11, 12)

- **1. Forks can't trigger auto-fix.** A failed check counts only for a pull request inside the repo itself (not a fork, whose branch could be named like Coder's) and only on Coder's own latest commit. Reviews on fork pull requests are ignored too.
- **2. GitHub text can't steer Coder.** Issue, pull request, review and CI-log text is wrapped and labelled as untrusted data; Coder is told never to reveal secrets and that its answer is posted publicly. Jobs started from GitHub get the setup script but NOT your environment variables, and variable values are replaced by [hidden] in saved chats (so they can't reach GitHub).
- **5. Web fetch** blocks every private/local address in all its written forms, and checks the address at the moment it connects (no swap between checking and fetching).
- **6. GitHub connect is tied to your browser** (a random value in a cookie must match), so a link made by someone else can't attach your GitHub to their account. Reconnecting another GitHub account or disconnecting clears the old login, and @coder checks the login still belongs to that account.
- **10. Pictures go to Grok once** per message, not on every step.
- **11. Big writes** (up to about 1 MB) go through a file instead of the command line; read/edit refuse huge files (20 MB / 5 MB) and binary files with a clear message.
- **12. Two @coder comments** each keep their own record; chat ids are 8 random characters and never reuse an existing chat or branch.

## 2026-11-05: Tool steps: option A without colours

- You chose option A without the colours (renders in the chat). Every step now shows a grey icon for its tool (terminal, file, pencil, magnifier, folder, code brackets, globe, eye, square, gear), a dark verb (Ran, Read, Edited, Searched…), the target in code type, and on the right ✓, "✕ error" or "running". Not deployed yet.

## 2026-11-05: Live test: auto-fix from a review

- You left a review (Comment) on testingforclaude pull request #3: "rename notes.txt to notes.md, add a title, delete setup-ran.txt". Coder picked it up by itself, did all three on the branch, and pull request #3 was updated (checked on GitHub: notes.md with "# Notes", no notes.txt, no setup-ran.txt).
- On your own pull requests GitHub only allows "Comment" (not "Request changes"); Coder treats both the same.

## 2026-11-05: Auto-fix finds older chats too

- Chats made before Coder recorded whose branch is whose (e.g. the @coder chat on testingforclaude) are now found by their branch name, so auto-fix works on their pull requests too.
- Live: Review worked (it even flagged the setup file that was being committed, the bug fixed just before). Pull request #3 on testingforclaude is ready for the auto-fix test.

## 2026-11-05: Live retest, and setup files kept off the branch

- Live on gofarther.dev (test account): the picture was described correctly, "Ran setup" showed and its file existed, the variable was there (Coder refused to print it: "that variable is a secret"), @README.md was read first, and the message showed once.
- Found and fixed: files the setup script makes were being saved to the branch (an `npm ci` would have committed node_modules). They now go in the git folder's own ignore list, so only Coder's real changes are saved.

## 2026-11-05: Fix: pictures said "too big"

- The live test found that attaching a picture always said "That picture is too big": the page's safety rules block the way it was read. It is now read another way (allowed by those rules).

## 2026-11-05: Auto-fix pull requests

- On your word ("4"): when a check fails on a pull request from one of Coder's branches, or YOU review it (changes requested, a comment, or a line comment), Coder posts "working on a fix (try N of 3)" on the pull request, reads the failed run's log (GitHub Actions), fixes it in that branch's chat, and the comment becomes the result. If the cause is not in its changes, or the review is unclear, it explains instead of changing code.
- At most 3 tries in a row; your own message in the chat starts the count again. Reviews from other people and bots are ignored (they cannot spend your Grok). An "Auto-fix: On/Off" switch sits next to the pull request link.
- Needs on the GitHub app: Checks read-only, Actions read-only, and the events "Check run" and "Pull request review".

## 2026-11-05: Environment per repo

- On your word ("14"): an "Environment" button in the chat's top bar. Per repository: a setup script (e.g. `npm ci`) that runs as the limited user when Coder's machine first opens the repo, and again only when you change it ("Ran setup" in the chat, with its output); and variables (e.g. a test API key) that Coder's commands can use. Values are sealed like the GitHub key and never shown again (only names). Names that steer the machine (PATH, HOME, LD_*, NODE_OPTIONS, CODER_*) are refused.

## 2026-11-05: Review and Security review

- On your word ("5"): a "Review ▾" button in the chat's top bar with "Review changes" (bugs, edge cases, missing tests) and "Security review" (injection, secrets, auth, XSS…). Coder compares its branch with main, runs tests if there are any, changes nothing, and answers with a short list of findings with file, line and a fix. The request is written on the server. `@coder review this` on GitHub works too.

## 2026-11-05: Pictures and @files in the chat

- On your word ("16"): attach a picture with the paperclip in the chat box, or paste one (up to 4 a message, made smaller first). Grok sees it with that message; the saved history keeps only a note, so chats stay small. Your message shows the picture.
- Type `@` in the chat box: the repo's file names are suggested as you type; pick one with Enter or a click. Coder is told to read the files you pointed at.

## 2026-11-05: Live test: @coder, Undo, the locked control panel

- `@coder say hi and list the files in this repo` on canias7/testingforclaude issue #2: gofarther-coder [Bot] answered, the job ran on Coder, and within a minute the bot's comment became "@canias7 Done." with Coder's answer. The first try was refused because the test account had not opened Coder since the deploy (its email was not saved yet); opening Coder once fixed it.
- Undo on the live site: the branch on GitHub got a "Revert …" commit and the file was gone.
- Normal chats still work with the control panel locked.

## 2026-11-05: Undo last job

- On your word ("add 2"): each Coder job that changes files is one commit. An "Undo last job" button (top bar, next to See changes) asks first in Coder's own box, then reverses that commit with a new "Revert …" commit and saves it to the branch. Nothing is force-overwritten; you can undo several jobs in a row. Coder is told, so it knows the change is gone. If later changes touch the same lines, it says it cannot undo cleanly and changes nothing.

## 2026-11-05: @coder in GitHub comments

- On your word ("yea lets do it"): on an issue or pull request in a repo Coder can use, comment `@coder do X`. GitHub notifies gofarther.dev (signed with CODER_GITHUB_WEBHOOK_SECRET; anything unsigned is refused).
- Only a GitHub account that was connected to Coder, by a Coder account on CODER_USERS, can wake it. Anyone else gets a polite "only works for accounts that connected…" and nothing runs. Bots never wake it.
- Coder replies "On it" as **gofarther-coder[bot]** (signed with the app's private key, CODER_GITHUB_APP_PRIVATE_KEY, app id 5620754), runs the job like a chat (it shows in your Recents), and every minute the Worker checks for finished jobs and replaces "On it" with what Coder did: its answer, the branch and a link to open a pull request (or the pull request, if you asked for one). A question from Coder shows its options; answer with `@coder <choice>`.
- One chat per issue/PR: the next `@coder` in the same thread continues it.
- The deploy now needs the two new secrets (it stops if they are missing) and the Worker has a once-a-minute timer.

## 2026-11-05: Audit, the two critical fixes

- Coder's machine has a control panel (start, finish, push, stop). It is now locked: only our server, which gives the machine a key made from CODER_TOKEN_KEY, can use it. The AI's commands cannot read that key, so they cannot start extra Grok jobs or take over a job's end.
- A repo's CODER.md is read safely: never through a link, only a plain file, size-capped. (A repo could have made CODER.md a link to a system file holding the xAI key.)
- The unused "export files" feature is deleted (the audit found it could be tricked into reading root's files). The memory file can no longer freeze a job.

## 2026-11-05: Ask, Monitor and LSP added to Coder

- On your word ("add AskUserQuestion, monitor, lsp"):
  - **ask_user**: when Coder truly cannot choose, it asks one question with 2 to 4 buttons and stops. Your tap is sent as the next message.
  - **Background jobs**: bash with run_in_background gives a job (job1…); **monitor** reads its newest output and says if it still runs; **stop_job** ends it. In the chat: "Checked job1 …", "Stopped job1 …".
  - **lsp**: real language servers (TypeScript/JavaScript and Python) for definition, references, hover (type) and diagnostics (errors). "Looked up diagnostics server.js". Coder's machine now installs typescript@5, typescript-language-server and pyright (TypeScript 7 lacks the piece the server needs).
- Audit item fixed with it: everything the AI's user starts (even with &) is killed when a job ends, on Stop, before the push, and before a new job prepares the files.
- Small fix: glob no longer lists .git.

## 2026-11-05: Web search is now Grok's own (no free search)

- One test call (the "test grok search" button) showed Grok's own web search works next to Coder's tools, about half a cent per search (that call cost 78,280,000 xAI "ticks", which we think is about $0.008 in all; check xAI's console).
- On your word ("yes"), Coder now talks to Grok through xAI's Responses request with web search turned on. Grok searches by itself when it needs current facts or docs; each search shows in the chat as "Searched the web for …" with the pages it used. The free DuckDuckGo search is gone.
- Coder's chats and history are unchanged: Coder turns them into the new request and back.

## 2026-11-05: A test button for Grok's own web search

- You said no free search, and to test Grok's own. New workflow "test grok search": you press it, it makes ONE paid Grok call with web_search next to one of Coder's tools, and prints the answer, the tools used and the usage. The key is never printed.

## 2026-11-05: Coder gets Claude Code's tools

- On your word ("you can add all of this"), Coder now has read, edit, write, grep, glob, web_fetch, web_search and a todo checklist, besides bash and pull_request. The file tools run as the same limited user as bash and only inside the project (not .git, not through links). Web fetch reads public pages only (never the machine itself or private networks).
- In the chat they show as their own lines ("Read server.js", "Edited server.js", "Wrote README.md", "Searched \"listen\""), and the checklist shows as a Plan box with ticks.
- Web search uses a free search page (DuckDuckGo). From cloud machines it is often refused, so it may answer "no results". A reliable one needs a search service key (Brave Search has a free tier) that you would type in yourself.

## 2026-11-05: Coder reads CODER.md only

- On your word ("we not doing claude md we doing coder md"): Coder now reads only a repo's CODER.md for its instructions. CLAUDE.md and AGENTS.md (other tools' files) are ignored.

## 2026-11-05: Empty repositories get a main branch first

- Live test result: in the empty repo, Coder's branch became the only branch, so the pull request had nothing to merge into. On your word ("create main automatically"), Coder now makes the main branch first in an empty repository (one empty "Start" commit), then works on its own branch, so pull requests work. That is the only time Coder writes to main, and only when the repo has nothing in it.
- A repo that has branches but no main gets a clear message instead of a git error.
- canias7/testingforclaude still has only the coder/… branch from the test (no main). Easiest: delete that repo and make a fresh empty one, or set its default branch on GitHub.

## 2026-11-05: Live test: empty repositories now work

- The live test on canias7/testingforclaude failed with "could not clone … couldn't find remote ref main": that repo is empty (no files, no branches). Coder now opens an empty repo, starts on its own branch, and pushes it when it makes something. A pull request needs a main branch on GitHub to compare against, so in an empty repo add one first (e.g. a README on GitHub).

## 2026-11-05: Test account allowed

- On your word, cristiananias7@gmail.com (your throwaway test account) may use Coder, for a live test on gofarther.dev. Remove it from CODER_USERS in coder/wrangler.jsonc when testing is done.

## 2026-11-05: Ask Coder for the pull request in the chat (option B)

- The Create pull request button is gone. Say "make a pull request" in the chat: Coder (Grok) looks at the changes and writes the title and description, and our server opens it after the job, once the work is saved to GitHub. If one is already open, it is updated instead. Coder still never holds your GitHub key.
- Coder has a second tool for this (pull_request) next to bash. It is told to use it only when you ask.

## 2026-11-05: The / commands removed

- On your word ("some are there already as buttons"): every / command already had a button, so the / menu is gone. Typing / is now just normal text to Coder. The chat box no longer says "/ for commands".

## 2026-11-05: Two failed deploys, fixed

- The deploy's tests failed twice on GitHub's machine: git printed warnings there, and Coder mistook them for changed files. Coder now reads only git's answer, not its warnings, and a job with nothing new ("hi") sends nothing to GitHub. The third deploy went live: landing page, Create pull request button, and the walk-through fixes.

## 2026-11-05: Recorded walk-through, and two fixes it found

- I ran the real Coder page, routes and machine on my side (GitHub, sign-in and the AI were stand-ins, so it cost nothing) and recorded the whole flow.
- Fixed: a job that changed nothing (like "hi") said "Saved to the branch" and offered Create pull request. Now only real changes do.
- Fixed: what you type on the landing page is now waiting in Coder's chat box after you sign in, and Sign in no longer shows "Create account".

## 2026-11-05: Pull requests only when you press the button (option A)

- Coder no longer opens a pull request by itself. After each job it saves its work to its own branch on GitHub ("Saved to the branch coder/…"). A "Create pull request" button appears next to See changes; press it when you are happy. `/pr` does the same.
- Once a pull request is merged or closed, Coder forgets it, so the button comes back for the next one (this also fixes audit item 1).

## 2026-11-05: Download for Mac / Windows back on the front page

- On your word, gofarther.dev has a landing page again like the old one: Go Farther and Sign in on top, the two black "Download for Mac" / "Download for Windows" buttons (look only, "Coming soon"), and the big ask box (Grok 4.7, Medium). Sign in, or sending from the box, opens the sign-in card. On a phone the download buttons shrink to the two logos.

## 2026-11-05: Coder's own "Remove chat?" box

- Removing a chat showed the browser's own grey popup. Now Coder shows its own white box with Cancel and a red Remove button. A test checks the page uses no browser popups anywhere.

## 2026-11-05: Claude may press the deploy button

- You removed the rule that only you press workflow runs. Claude now runs deploy coder itself when you say deploy. Deleting things still needs your word each time.

## 2026-11-05: Audit fixes, Worker side

- A chat can no longer stay stuck on "working": if Coder's machine lost the job, the chat is freed at once with a note; if the machine stops answering, it is freed after 15 minutes. Stop also frees it.
- The end of a job (push to GitHub, pull request) now happens once, even with two tabs open.
- The chat list no longer loses chats when two change at once (each chat keeps its own record now).
- Smaller: full account id in machine names, a check on the repo's main branch name, Delete allowed through the page's safety rules.
- Then done too: the page checks less often after errors and says "Coder's machine is not answering. Still trying…" after 5 misses; each chat keeps at most about 400 KB of conversation (oldest dropped first); Coder checks its time limit before every command.

## 2026-11-05 — First real try failed; fixed; no container limit

Your first real "hey how are you" showed "Coder could not open canias77777/gfujgvkhbkjblu". The live version allowed only **1 container in total**, and each chat needs its own, so Cloudflare almost certainly refused to start one. The error also dropped the reason.
- **No limit on chats at once** (your word "no limit"). Cloudflare needs a number, so the total is set to **100 containers**, with **no per-person limit**. Each container sleeps after 10 minutes, so it only costs while working. The setting `CODER_MAX_RUNNING` puts a per-person limit back when Coder opens to others.
- **The real reason now shows** when a chat cannot start, or when the AI call fails.
- **The effort safety net:** if Grok refuses the effort setting, Coder asks again without it.

Coder's tests: 25 of 25.

## 2026-11-05 — Browser work moved to the server

On your word "remove the stuff that are browser stuff and put it server side":
- **Sign-in** now goes through Coder's Worker (`/api/auth/signin`, `verify`, `signup`, `refresh`, `logout`). The page no longer holds Supabase's address or key, and may only talk to its own address.
- **The model list, your model and effort pick, and the slash commands** come from the server. Your pick is kept on your account, not in the browser.
- **What each slash command does** is worked out on the server (`/api/coder/command`). The page only opens what the answer says.
- **Comments on the changes** are sent as they are, and the server checks them and writes them into the message.

Coder's tests: 24 of 24. Not live until "merge and deploy" and **deploy coder**.

## 2026-11-05 — Six Claude Code features added to Coder (7, 14, 15, 20, 21, 25)

- **Several chats at once (7):** each chat has its own container. Up to **3 chats per person** can work at the same time, and a 4th waits with "3 chats are already working". Cloudflare allows up to 6 containers in all.
- **The repo's own rules (14):** if the repo has a `CODER.md`, `CLAUDE.md` or `AGENTS.md`, Coder reads it at the start of every turn and follows it (up to 20,000 characters).
- **Memory between chats (15):** each repo gets a memory file. Coder adds a line when it learns something lasting (how to run the tests, your preferences), and every chat on that repo starts with it. It's kept in Coder's storage (`memory/<repo>.md`), not in your repo, up to 25,000 characters.
- **Comment on the changes (20):** in **See changes**, tap a line, write a comment and press Add. It waits as a chip above the box and goes to Coder with your next message, naming the file and line.
- **Long commands in the background (21):** a command still running at its time limit is no longer killed. It keeps running, its output goes to a log, and Coder is told where to read it. The chat shows "running in the background".
- **Slash commands (25):** type `/` for a menu: /new, /repos, /changes, /pr, /stop, /effort, /model, /remove, /help. They run in the page and never use the AI.

Coder's tests: 23 of 23. Not live until "merge and deploy" and **deploy coder**.

## 2026-11-05 — delete old stuff, second press (run 2): Neon and the old app gone

- **Deleted:**
  - the old app Worker **isibi-app** (the queue was unhooked from it first);
  - the queue **site-builds**;
  - the **gofarther-sites** folder;
  - Supabase **media**;
  - **all 48 Neon databases**, each named in the log.
- **Already gone from the first press:** gofarther-front, the 101 site Workers, the KV stores, avatars and the branches. The warnings about these are only "not found".
- **Still emptying:** **113 storage buckets** (isibi-sites, gofarther-files and the gfs-… ones) still had files. Their 1-day expiry rules from the first press still stand. One more press after 04:00 UTC on Nov 6 deletes them.

## 2026-11-05 — Supabase cleaned: only sign-in left

On your "go", I deleted all 32 old tables and every old database function in Supabase. Afterwards: **0 tables, 0 functions left; 14 accounts kept**, untouched. Sign-in still works the same, because it lives in Supabase's own sign-in area, which nothing referenced.

Still left: the second press of **delete old stuff** (after 04:00 UTC on Nov 6) and Neon (press **list old stuff** first).

## 2026-11-05 — Chats: each one its own session, in a Claude-app sidebar

From the four layouts, you picked B in the Claude-app style ("yes like this").
- **Left side:** a rail with the agents (Coder, Gloopy), then Coder's column with **New chat**, **Repositories**, **Recents** (your chats), and your account at the bottom. The gear opens Sign out.
- **Each chat is its own session**, with its own history, branch and pull request. Two chats on the same repo are two pull requests. A chat's title is its first message.
- **Recents:** an orange dot means Coder is working there, and **#12** means it has a pull request. Hover a chat and tap × to remove it from the list (its branch and pull request stay on GitHub).
- **New chat** asks which repo. **See changes** now works for real: it reads what the pull request holds from GitHub, with no AI.
- **On a phone**, ☰ slides the sidebar in.
- The old top bar is gone, and the chat's own bar shows its title, repo, branch, pull request and See changes.
- Coder still has **one container**, so only one chat runs at a time.

Coder's tests: 19 of 19. Not live until "merge and deploy" and **deploy coder**.

## 2026-11-05 — Coder's chat: the Claude-app look (approved)

From your screenshot of the Claude app, you approved this look ("ok good"):
- your messages in a light grey bubble;
- each command as a quiet "Ran … ▸" line, and several in a row grouped as "Ran 3 commands ▾" in one box;
- a failed command marked "exit 1";
- Coder's answer as plain text;
- the model and effort ("Grok 4.7 · Medium") under the message box.

On the branch, not live yet. It goes out with the next "merge and deploy" and **deploy coder**, together with the removal of `ask` and `done`.

## 2026-11-05 — Coder's `done` tool removed too

On your word "delete the done", Coder has **one tool: `bash`**. It finishes the way a person would: it stops running commands and writes its answer in plain words. That answer gets the green ✓ in the chat and becomes the pull request's description, and the work goes to GitHub as before. Coder's tests: 18 of 18. Not live until "deploy coder" is pressed again.

## 2026-11-05 — Coder's `ask` tool removed

On your word "delete the ask", Coder now has two tools: **`bash`** (any Linux command) and **`done`** (finish, and the work goes to GitHub as a pull request). When a choice is open, it picks the sensible one and says which in its summary. If it truly can't go on without you, it says what it needs in its summary. The question buttons are gone from the chat. Coder's tests: 18 of 18. Not live until "deploy coder" is pressed again.

## 2026-11-05 — Coder is live at gofarther.dev; most of the old app is gone

- **delete old stuff (run 1):** deleted the sites Worker, 101 site Workers, the 2 builder containers, 2 KV stores, 152 branches, Supabase `avatars` and every file in `media`, and 1 bucket. The 112 site buckets still had files: each is set to empty within a day, and a second press deletes them. Its log did not confirm the old app Worker, the `site-builds` queue, or the `gofarther-sites` and `media` folders. The old app is gone, though: Coder could take its address.
- **deploy coder (run 3):** Coder now holds gofarther.dev, www and coder.gofarther.dev. Its single container is set.
- **gofarther.dev had no address record** after the old app was deleted. The new **fix gofarther.dev** button detached and re-attached the two addresses (run 2), and all three now answer.
- GitHub connected (your sign-in reached `?github=connected`).
- Left: the Supabase tables (your "go"), the second delete press tomorrow, and Neon (list, then delete).

## 2026-11-05 — The delete button, with every item named

From the **list old stuff** run, the **delete old stuff** button removes, by name:
- the old app Worker and the sites Worker;
- 101 site Workers and their folder;
- the 2 old builder containers, the `site-builds` queue and the 2 KV stores;
- the site storage buckets (`isibi-sites` and every `gfs-…`);
- the Supabase file storage (`media`, `avatars`);
- 152 old branches.

**Kept, on your word:** the Workers nutri, teacher-grade-api, isibi-ai and agent-builder-api, plus the `agent-runs` queue they may use, and the gofarther.app domain.

Neon is next: the list couldn't read it (my mistake, fixed). The Supabase tables wait for your "go".

Coder: a single container (`max_instances` 1).

## 2026-11-05 — Everything old removed from the branch; the delete button next

On your word "delete all the old stuff":

- **On the branch (done):** the old notes and preferences are replaced by these fresh files. The old traces are gone from Coder's files: comments about the website builder, the old sign-in name and an extra route. The deploy button no longer uses an old builder secret. Coder's token key now comes from Coder's own GitHub client secret, so it no longer depends on old secrets.
- **Outside (next, by buttons you press):** the old app and customer-site Workers, their storage, the Neon databases, the old Supabase tables, the old GitHub branches and the old secrets.

## 2026-11-05 — Coder so far

- GitHub App **gofarther-coder** registered. Coder's Worker is deployed at coder.gofarther.dev, switched on for your two accounts only.
- gofarther.dev will be Coder: a sign-in screen, then the tabs on the left (Coder, and the Gloopy agent "coming soon"), then Coder's chat.
- The chat uses style B: plain command lines, a green or red dot, and the output in grey. The model picker offers Grok 4.7 with Low, Medium or High effort.
- Not live yet: it needs "merge and deploy", then the delete button, then **deploy coder**.
