/**
 * THE TOOLS PAGE (the owner, 2026-11-24, with an approved mockup: "BUILD IT"): for each of Coder's tools the owner picks
 * Ask, Always allow or Never, or leaves it at its default. Shared by the Worker (which keeps the choices per owner, in
 * coder/<uid>/tools.json) and Coder's machine (which turns them into its permission rules). No `process` here: the Worker's
 * bundle imports this file.
 *
 * HOW A CHOICE BECOMES A RULE (applyToolChoices; the owner's new design, 2026-11-28, a deliberate difference from Claude Code):
 * - Every row always has a value: the owner's saved choice, else its starting value (`def`): the Worker sends them all
 *   (toolsPageFor), or `starting: true` fills them in here.
 * - The owner's own written rules and the repository's .claude/settings.json rules come first: when any of them names one of
 *   a row's tools (in any kind, allow, ask or deny, whole or with a pattern), that row's value is set aside and those rules
 *   decide for that tool alone.
 * - Always allow: an allow rule on the tool's Claude Code name (Bash, Edit, WebFetch, ...): no card. Deny and ask rules still
 *   win, and every hard safety check still runs (protected paths, dangerous deletes, the sandbox, secrets ...).
 * - Ask: an ask rule on the tool: every call asks. For Bash and PowerShell the machine checks it itself (`toolChoices.ask`),
 *   so a command that only reads (ls) asks too.
 *   WebFetch's Ask is per site (2026-12-14, `perSite`): no rule is added, so the first fetch of each new site asks and
 *   "Always for <site>" is remembered, as Claude Code's default does.
 * - Never: a deny rule on the tool (the tool is taken out of the chat).
 * - Plan on: Coder only looks and plans; nothing that changes things runs before the owner approves the plan, whatever the
 *   row says. A looking tool set to Ask still asks, and Never still refuses.
 * Tools Claude Code has no rule name for in Coder's rule reader (Agent, CronCreate, connector tools ...) and the GitHub
 * connector's tools (push_branch ..., GITHUB_ROWS) are
 * carried in `toolChoices` and checked by name where Coder decides whether a call asks or is refused.
 */
import { parseRule, GITHUB_CONNECTOR_TOOLS, githubMcpName, setRowNames, registerRuleNames, ruleToolName, toolRuleName } from "./coder-perms.mjs";

/**
 * EACH ROW'S STARTING VALUE (the owner, 2026-11-28, a deliberate difference from Claude Code): the Tools page is Coder's only
 * ask/allow setting, and every row shows plainly what it does, with no "(default)" label. Tools that only look start at
 * Always allow; tools that change or run things start at Ask. A saved choice of the owner's stays as it is.
 */
export const DEF_WORDS = Object.freeze({ allow: "Always allow", ask: "Ask", deny: "Never" });

/**
 * THE GITHUB CONNECTOR'S TOOLS (the owner, 2026-11-24, approved mockup): Coder's GitHub tools left the Tools page and are
 * shown as a built-in connector, GitHub, on the Connectors page, one row per tool. Their choices are kept with the Tools
 * page's (ids "github:<tool>") and applied by the same code below. Defaults are what Coder did before.
 */
// (`hidden`, "Reply to a review comment", 2026-12-22: only cloud chats have that tool; shown where there are any, CLOUD_GITHUB_ROWS.)
export const GITHUB_ROWS = Object.freeze([
  {"id": "github:push_branch", "group": "GitHub", "connector": "github", "tool": "push_branch", "name": "Push branch", "line": "Push to the chat's branch", "tip": "Lets Coder send its work to the chat's own branch on GitHub in the middle of a turn. It never touches your main branch.", "rules": ["push_branch"], "def": "ask"},
  {"id": "github:pull_request", "group": "GitHub", "connector": "github", "tool": "pull_request", "name": "Create or update pull request", "line": "Open a pull request, mark it ready or draft, reply or comment", "tip": "Lets Coder open a pull request for its branch (a normal one when you ask for it in the chat, a draft when Coder works without you), or change one: mark it ready or draft, resolve a thread, reply or comment.", "rules": ["pull_request", "pr_update"], "def": "ask"},
  {"id": "github:pr_read", "group": "GitHub", "connector": "github", "tool": "pr_read", "name": "Read pull request", "line": "Read a pull request's reviews and comments", "tip": "Lets Coder read the reviews and comments on a pull request. It never changes anything.", "rules": ["pr_read"], "def": "allow"},
  {"id": "github:pr_comments", "group": "GitHub", "connector": "github", "tool": "pr_comments", "name": "Post review comments", "line": "Post review findings on a pull request's lines", "tip": "Lets Coder post its review findings as comments on the lines of its pull request, when you ask for that.", "rules": ["pr_comments"], "def": "ask"},
  {"id": "github:reply_review", "hidden": true, "group": "GitHub", "connector": "github", "tool": "reply_review", "name": "Reply to a review comment", "line": "Answer the review comment an auto-fix job was started for", "tip": "Lets Coder answer, in its thread on GitHub, the review comment that started an auto-fix job.", "rules": ["reply_review"], "def": "ask"},
  {"id": "github:auto_fix", "group": "GitHub", "connector": "github", "tool": "auto_fix", "name": "Auto-fix", "line": "Fix the chat's pull request on its own", "tip": "Lets Coder fix its pull request by itself when a check fails, or you or a teammate who can push leaves a review comment. Teammates' comments start work on your account too. At most 6 an hour and 3 in a row.", "rules": ["auto_fix"], "def": "ask"},
  {"id": "github:review", "group": "GitHub", "connector": "github", "tool": "review", "name": "Code review", "line": "Review the branch's changes (code or security)", "tip": "Lets Coder read the changes on the chat's branch, or a pull request, to review them for bugs or security problems. It changes nothing.", "rules": ["review"], "def": "allow"},
  {"id": "github:pull", "group": "GitHub", "connector": "github", "tool": "pull", "name": "Pull from GitHub", "line": "Bring GitHub's newer commits into this copy", "tip": "Lets Coder fetch from GitHub and bring a branch's newer commits into the chat's copy of the repository. It never pushes.", "rules": ["pull"], "def": "ask"},
].map((r) => Object.freeze({ ...r, defText: DEF_WORDS[r.def], rules: Object.freeze(r.rules) })));
/** The old Tools page's GitHub rows, and the connector's rows each one's choice moves to. */
const OLD_GITHUB_ROWS = Object.freeze({ "push": ["github:push_branch"], "pull-request": ["github:pull_request"], "review-comments": ["github:pr_comments", "github:pr_read", "github:reply_review"], "auto-fix": ["github:auto_fix"] });
const GH_NAMES = new Set(GITHUB_CONNECTOR_TOOLS);

export const TOOL_CHOICE_VALUES = Object.freeze(["allow", "ask", "deny"]);
// THE PAGE'S GROUPS, IN ITS ORDER (the owner, 2026-12-17: "tools on tools, commands on commands"). The Permissions page puts
// each group in its section: Files; Commands (Bash, PowerShell, then "Running and stopping", then the sandbox); Web and
// browser ("Web", "Browser"); Helpers and other chats; Scheduling; Pages and sharing ("Sharing"); Side copies; Skills,
// plugins and connectors ("Loading skills", "Plugins and connectors", "Connector files", then each connector); Other. Only
// the layout: no row's id, choices or default changed. ("Commands" was renamed "Running and stopping", "Connectors"
// "Connector files", and the browser rows left "Web" for their own "Browser".)
export const TOOL_CHOICE_GROUPS = Object.freeze(["Files", "Running and stopping", "Web", "Browser", "Helpers", "Scheduling", "Sharing", "Side copies", "Loading skills", "Plugins and connectors", "Connector files", "Plugins and skills", "Other"]);
/** Each row of the page: its id, group, name, short line, the "!" explanation, the rule names it stands for, and its default. */
export const TOOL_ROWS = Object.freeze([
  // (READ IS ALWAYS ALLOWED, the owner, 2026-12-09: its row is locked at Always allow, as reading never asks in Claude Code.
  // An old saved Ask or Never is ignored. Typed per-file rules, Read(.env), and the built-in protections still apply.)
  // (OUTSIDE THE WORKING FOLDERS A READ ASKS, the owner, 2026-12-14, as Claude Code's Manual and acceptEdits modes do:
  // "File-access tools marked No, including Read, Grep, and Glob, still prompt for paths outside the working directory and
  // additional directories". This row's allow rule is Coder's own default, so it never covers a path outside: coder-agent.mjs.
  // Whether it asks is the switch at the top of Settings, General, on unless turned off: the owner, 2026-12-14.)
  {"id": "read", "fixed": "allow", "group": "Files", "name": "Read", "line": "Read a file, picture, PDF or notebook", "tip": "Lets Coder open and look at a file in your folder, including pictures, PDFs and notebooks. It never changes anything. Always allowed inside your folders: a file you keep from Coder goes in a rule, like Read(.env), on the Permission rules page. A file outside your folders follows \"Reading files outside this chat\u2019s folders\" under Folders, below.", "rules": ["Read"], "def": "allow", "note": "A file outside your folders follows Folders, just below."},
  {"id": "write", "group": "Files", "name": "Write", "line": "Create or replace a file", "tip": "Lets Coder create a new file, or replace a whole file with new content.", "rules": ["Write"], "def": "ask"},
  {"id": "edit", "group": "Files", "name": "Edit", "line": "Change part of a file", "tip": "Lets Coder change part of a file, like fixing one line, without rewriting the rest.", "rules": ["Edit"], "def": "ask"},
  {"id": "notebookedit", "group": "Files", "name": "NotebookEdit", "line": "Change a Jupyter notebook cell", "tip": "Lets Coder change a cell in a Jupyter notebook (.ipynb file).", "rules": ["NotebookEdit"], "def": "ask"},
  // (GREP AND GLOB ARE AUTOMATIC SINCE 2026-12-15, the owner: no switch and no row. As Claude Code's tools reference, "Glob
  // tool behavior": off on a Mac or Linux computer, where Coder searches with grep and find through Bash; on on Windows, and on
  // whenever Bash is Never. When they are there they only read, so they are always allowed, as Read is.)
  {"id": "grep", "hidden": true, "fixed": "allow", "group": "Files", "name": "Grep", "line": "Search inside files", "tip": "Lets Coder search for words or code inside your files.", "rules": ["Grep"], "def": "allow"},
  {"id": "glob", "hidden": true, "fixed": "allow", "group": "Files", "name": "Glob", "line": "Find files by name", "tip": "Lets Coder find files by their name, like every file ending in .js.", "rules": ["Glob"], "def": "allow"},
  {"id": "lsp", "group": "Files", "name": "LSP", "line": "Code navigation: definitions, references", "tip": "Lets Coder jump to where code is defined and find where it is used, like an editor does.", "rules": ["LSP"], "def": "allow"},
  // (BASH AND POWERSHELL ARE COMMAND ROWS SINCE 2026-12-15, the owner: one row per command, CMD_ROWS below, so these two
  // whole-tool rows are hidden and never applied; an old saved choice of theirs moves into the command rows: migrateChoices.)
  {"id": "bash", "hidden": true, "shellRow": true, "group": "Running and stopping", "name": "Bash", "line": "Run a command", "tip": "Lets Coder run commands on your computer, like installing packages, running tests or building your app. With Ask, every command asks first, even one that only reads. If you switch on the sandbox's \"run without asking\", a command that runs inside the sandbox skips this.", "rules": ["Bash"], "def": "ask"},
  {"id": "powershell", "hidden": true, "shellRow": true, "group": "Running and stopping", "name": "PowerShell", "line": "Run a PowerShell command", "tip": "Lets Coder run PowerShell commands. On Windows it is on by itself. On a Mac or Linux computer it is off unless you turn it on.", "rules": ["PowerShell"], "def": "ask", "note": "Windows: on by itself (CODER_USE_POWERSHELL_TOOL=0 turns it off). Mac and Linux: Off unless CODER_USE_POWERSHELL_TOOL=1 is set on your computer: in its environment, or in the env block of your own settings file or the project's. Needs PowerShell 7 (pwsh) installed."},
  {"id": "monitor", "group": "Running and stopping", "name": "Monitor", "line": "Watch a command's output", "tip": "Lets Coder watch a running command and react to what it prints, like a server's log. The commands it watches follow your Bash commands above too.", "rules": ["Monitor"], "def": "ask", "note": "Its commands follow the Bash commands above too."},
  {"id": "repl", "group": "Running and stopping", "name": "REPL", "line": "Run code that makes several tool calls (Code Mode)", "tip": "Lets Coder run a piece of JavaScript that makes several tool calls in one step. Only when Code Mode is on (Settings). Each call the code makes is still checked by its own row here, so a command still asks if Bash is on Ask. With Ask, you approve each piece of code before it starts.", "rules": ["REPL"], "def": "allow", "note": "Only when Code Mode is on in Settings (or CODER_EXPERIMENTAL_CODE_MODE=1)."},
  {"id": "taskstop", "group": "Running and stopping", "name": "TaskStop", "line": "Stop a running command or helper", "tip": "Lets Coder stop a command or helper that is still running.", "rules": ["TaskStop"], "def": "allow"},
  // (WEBFETCH ASKS ABOUT EACH NEW SITE, the owner, 2026-12-14: "match Claude Code on that thing, on the whole thing, the env and
  // the sites thing". Claude Code's permissions table: "Web fetch | Yes, except a built-in set of preapproved documentation
  // domains | Permanently per repository and domain"; tools-reference: "In Manual and acceptEdits modes, Claude Code asks
  // for your permission." So the row starts at Ask, and its Ask is Claude Code's own default, not an ask rule on the whole
  // tool (`perSite`, applyToolChoices): the first fetch of a site asks, "Always for <site>" saves WebFetch(domain:<site>)
  // to the folder's rules, the built-in documentation sites and sites a rule allows do not ask. It started at Always allow
  // before (2026-11-28), so a file's contents could leave in an address with no card: the tool audit's RED-4.)
  {"id": "webfetch", "perSite": true, "group": "Web", "name": "WebFetch", "line": "Read a web page", "tip": "Lets Coder read a web page, like documentation. With Ask, Coder asks the first time it wants to open each new site: Allow opens it once, Always remembers that site for this folder (your Permission rules list the sites), Deny stops it. Well-known documentation sites and sites your rules allow open without asking. Always allow opens any site without asking. A web address can carry information out, so Ask is the safe choice.", "rules": ["WebFetch"], "def": "ask", "note": "Ask is once for each new site."},
  // (WEBSEARCH ASKS TOO, the owner, 2026-12-14: web search like web fetch and like Claude Code, whose permissions table says
  // "Web search | Yes | Permanently per repository". So the row starts at Ask, and its Ask adds no rule (`perFolder`,
  // applyToolChoices): a search with no rule asks on a card, Allow (that once), "Always in this folder" (saves WebSearch to
  // the folder's rules, searchDecision then allows it there) or Deny. Always allow: no card; Never: refused. A saved choice
  // is kept. It started at Always allow before.)
  {"id": "websearch", "perFolder": true, "group": "Web", "name": "WebSearch", "line": "Search the web", "tip": "Lets Coder search the web. Each search uses a little Grok. With Ask, Coder asks before it searches: Allow searches once, Always in this folder stops asking in this folder (your Permission rules list it), Deny stops it. Always allow searches without asking.", "rules": ["WebSearch"], "def": "ask", "note": "Always in this folder stops asking there."},
  // (THE BROWSER ASKS ABOUT EACH NEW SITE, ONCE, 2026-12-17: the live test in Manual showed two cards for every new site, this
  // row's "Coder asks navigate" and then the site's own card, both again at the next page of the same site, and this card even
  // for the project's own localhost preview. The reference app's desktop docs, "Approve Claude's actions on a site": "Outside
  // Auto and Bypass permissions modes, a permission card appears before Claude uses an external site you haven't approved",
  // "Each site needs its own approval. Your local dev servers and project files don't need approval." So the row's Ask is that
  // per-site card (`perSite`: no ask rule on the tools), as WebFetch's: coder-chrome.mjs siteGate asks before Coder uses a site
  // not allowed, with Yes (that page) and No (the owner, 2026-12-17); localhost never asks. Always allow is unchanged; Never
  // still takes the tools out.)
  {"id": "browser", "perSite": true, "group": "Browser", "name": "Browser", "line": "Open pages, click, fill forms, run page scripts", "tip": "Lets Coder use a real browser: open pages, click, fill in forms, run page scripts and upload files. With Ask, Coder asks before it uses a site you haven't allowed: Yes opens that page, No stops it. Always allow, or a Browser(domain:...) rule on your Permission rules page, stops the asking. Your local dev servers and project files never ask.", "rules": ["tabs_context_mcp", "tabs_create_mcp", "tabs_close_mcp", "navigate", "read_page", "computer", "form_input", "javascript_tool", "file_upload", "upload_image", "browser_batch", "preview_start", "preview_stop", "browser_handoff"], "def": "ask", "note": "Asks before a site you haven't allowed."},
  {"id": "browser-read", "group": "Browser", "name": "Browser reading", "line": "Read a page's text, find things on it, see its console and network, and the dev servers' logs", "tip": "Lets Coder read what is on a page in its browser: its text, the parts that match some words, its console messages and its network requests; and to list this project's dev servers and read what they print. It never clicks or types.", "rules": ["find", "get_page_text", "read_console_messages", "read_network_requests", "preview_list", "preview_logs"], "def": "allow"},
  {"id": "browser-plan", "group": "Browser", "name": "Browser plan", "line": "Tell you the sites and steps before a browser task", "tip": "Lets Coder show you the sites it will visit and the steps it plans before a browser task. You approve the plan on its card.", "rules": ["update_plan", "request_access"], "def": "allow"},
  {"id": "browser-gif", "group": "Browser", "name": "Browser recording", "line": "Record the browser as a GIF", "tip": "Lets Coder record what it does in its browser as an animated GIF and save it.", "rules": ["gif_creator"], "def": "ask"},
  {"id": "agent", "hidden": true, "fixed": "allow", "group": "Helpers", "name": "Agent", "line": "Start a helper AI", "tip": "Lets Coder start a helper AI for part of the job. Each helper uses more Grok (at most 3 at once, 10 per job).", "rules": ["Agent"], "def": "allow"},
  {"id": "workflow", "group": "Helpers", "name": "Workflow", "line": "Run several helpers from a script", "tip": "Lets Coder run several helpers from a script. Uses more Grok.", "rules": ["Workflow"], "def": "ask"},
  {"id": "sendmessage", "group": "Helpers", "name": "SendMessage", "line": "Message a helper or another of your chats", "tip": "Lets Coder send a follow-up to a helper it already started, or a message to another of your open chats on this computer. Never: your chats can't message each other.", "rules": ["SendMessage"], "def": "ask"},
  {"id": "listagents", "group": "Helpers", "name": "ListAgents", "line": "See the helpers and chats it can message", "tip": "Lets Coder list the helpers this job started and your other open chats on this computer, so it can send one a message. It never changes anything.", "rules": ["ListAgents", "list_agents"], "def": "allow"},
  // (READ, RENAME AND STOP ANOTHER CHAT, the owner, 2026-12-14: each its own row, Ask by default: a pop-up first.)
  {"id": "readchat", "group": "Helpers", "name": "Read another chat", "line": "Read another chat's recent messages", "tip": "Lets Coder read another of your open chats on this computer: its name, whether it is working, and its recent messages. It never changes anything there and doesn't wake it.", "rules": ["read_chat"], "def": "ask"},
  {"id": "renamepeerchat", "group": "Helpers", "name": "Rename another chat", "line": "Rename another of your chats", "tip": "Lets Coder change the name of another of your open chats on this computer, in the sidebar too.", "rules": ["rename_peer_chat"], "def": "ask"},
  {"id": "stopchat", "group": "Helpers", "name": "Stop another chat", "line": "Stop another chat's work", "tip": "Lets Coder stop what another of your open chats is doing, the same as pressing Stop there. That chat shows which chat stopped it.", "rules": ["stop_chat"], "def": "ask"},
  // (OPEN ANOTHER CHAT IN SPLIT VIEW, the owner 2026-12-15, as the reference app: an approval card first in Manual (Ask), none in
  // Auto (Always allow); a chat started from this one skips the card unless this chat is in Plan. coder-splitview.mjs.)
  {"id": "opensplitview", "group": "Helpers", "name": "Open in split view", "line": "Show another chat beside this one", "tip": "Lets Coder show another of your chats in split view, beside the chat you are in, when you ask it to, for example \"Open auth-fix in split view\". Only in the desktop app, on a window at least 1000 pixels wide. It changes nothing in that chat. With Ask, Coder asks first.", "rules": ["open_in_split_view"], "def": "ask"},
  {"id": "croncreate", "group": "Scheduling", "name": "CronCreate", "line": "Run a prompt on a timer", "tip": "Lets Coder run a prompt in this chat on a timer, like every hour, or once at a set time, while the app is open. Each run uses Grok.", "rules": ["CronCreate"], "def": "ask"},
  {"id": "cronlist", "group": "Scheduling", "name": "CronList", "line": "See its timers", "tip": "Lets Coder list the prompts it has on a timer in this chat. It never changes anything.", "rules": ["CronList"], "def": "allow"},
  {"id": "crondelete", "group": "Scheduling", "name": "CronDelete", "line": "Cancel a timer", "tip": "Lets Coder cancel a prompt it put on a timer in this chat.", "rules": ["CronDelete"], "def": "allow"},
  // (ON BY ITSELF SINCE 2026-12-28, with Create scheduled task below: `byItself`, the row is not on the page and starts at Always allow in both lists.
  // An Ask or a Never saved before still holds, and only its own person sees it, with the button that puts it back: earlierChoices.)
  {"id": "schedulewakeup", "hidden": true, "byItself": true, "group": "Scheduling", "name": "ScheduleWakeup", "line": "Come back later on its own", "tip": "Lets Coder come back to the chat by itself later during a /loop, for example to check on a long build, while the app is open.", "rules": ["ScheduleWakeup"], "def": "allow"},
  // (THE SCHEDULE PAGE'S TASKS FROM A CHAT, 2026-12-15: seeing them is allowed; making one is on by itself and changing one starts at Always allow since
  // 2026-12-28. Plan still asks about both, PLAN_TASK_ASKS in coder-agent.mjs, and no chat can delete one.)
  {"id": "listscheduledtasks", "group": "Scheduling", "name": "List scheduled tasks", "line": "See your Schedule page's tasks", "tip": "Lets Coder see the scheduled tasks on your Schedule page: when each runs, whether it is paused, and its folder. It never changes anything.", "rules": ["list_scheduled_tasks"], "def": "allow"},
  // (Their Auto list offers Ask too, 2026-12-21, `autoAsk`: it was where they started until 2026-12-28. On Always allow in Auto, the
  // safety checker looks at what a task would run, as at a timer's prompt.)
  {"id": "createscheduledtask", "hidden": true, "byItself": true, "group": "Scheduling", "name": "Create scheduled task", "line": "Add a task to your Schedule page", "tip": "Lets Coder add a task to your Schedule page that starts a new chat on a schedule, or once at a set time, while the app is open. Each run uses Grok.", "rules": ["create_scheduled_task"], "def": "allow", "autoAsk": true},
  {"id": "updatescheduledtask", "group": "Scheduling", "name": "Change scheduled task", "line": "Change, pause or resume a scheduled task", "tip": "Lets Coder change a task on your Schedule page (its instructions, schedule or folder), or pause and resume it. It can't delete one: only you can, on the Schedule page.", "rules": ["update_scheduled_task"], "def": "allow", "autoAsk": true},
  {"id": "remotetrigger", "hidden": true, "group": "Scheduling", "name": "RemoteTrigger", "line": "Scheduled tasks that start new chats", "tip": "Lets Coder set up scheduled tasks that start a new chat on their own.", "rules": ["RemoteTrigger"], "def": "ask"},
  {"id": "artifact", "group": "Sharing", "name": "Pages", "line": "Publish a page", "tip": "Lets Coder publish a page (HTML or Markdown) that you can open, and share with a link if you choose.", "rules": ["Artifact", "artifact"], "def": "ask"},
  // (Since 2026-12-22, FO1: a local chat has it. It asks on its own card every time, in Auto too, so its row is Ask or Never, and
  // its Ask adds no second card: `ownCard`, applyToolChoices.)
  {"id": "shareguide", "ownCard": true, "group": "Sharing", "name": "Share onboarding guide", "line": "Share your ONBOARDING.md as a link", "tip": "Lets Coder share this project's ONBOARDING.md as a link that anyone signed in to Coder can open. It asks you every time, in Auto too.", "rules": ["ShareOnboardingGuide", "share_onboarding_guide"], "def": "ask", "autoDef": "ask"},
  {"id": "senduserfile", "hidden": true, "group": "Sharing", "name": "SendUserFile", "line": "Send you a file", "tip": "Lets Coder send you a file to see or download.", "rules": ["SendUserFile"], "def": "allow"},
  {"id": "pushnotification", "group": "Sharing", "name": "PushNotification", "line": "Send you a notification", "tip": "Lets Coder send you a notification on this computer, for example when a long job finishes.", "rules": ["PushNotification"], "def": "allow"},
  {"id": "page-comments", "group": "Sharing", "name": "Page comments", "line": "Read and answer comments on a page", "tip": "Lets Coder read the comments people leave on a page it published, and answer them.", "rules": ["ArtifactComments", "page_comments"], "def": "ask"},
  {"id": "page-data", "group": "Sharing", "name": "Page data", "line": "Read and change a page's shared data", "tip": "Lets Coder read and change the shared data a published page keeps, like a sign-up list.", "rules": ["ArtifactData", "page_data"], "def": "ask"},
  {"id": "enterworktree", "group": "Side copies", "name": "EnterWorktree", "line": "Make a side copy of the code", "tip": "Lets Coder make a side copy of the code on a new branch, so it can try something without touching the main copy.", "rules": ["EnterWorktree"], "def": "ask"},
  {"id": "exitworktree", "group": "Side copies", "name": "ExitWorktree", "line": "Leave or remove a side copy", "tip": "Lets Coder leave a side copy, keeping it or removing it. Removing asks first if work would be lost.", "rules": ["ExitWorktree"], "def": "ask"},
  {"id": "connector-tools", "hidden": true, "group": "Connector files", "name": "Connector tools", "line": "Your connected apps' tools", "tip": "Lets Coder use tools from apps you connected, like Notion or Linear.", "rules": ["mcp__*"], "def": "ask", "note": "Only when you have connectors in the chat."},
  {"id": "connector-files", "group": "Connector files", "name": "Connector files", "line": "List and read a connector's files", "tip": "Lets Coder list and read files your connected apps share.", "rules": ["ListMcpResourcesTool", "ReadMcpResourceTool", "ReadMcpResourceDirTool", "list_mcp_resources", "read_mcp_resource", "read_mcp_resource_dir"], "def": "allow", "note": "Only when a connector shares files."},
  {"id": "skill", "group": "Loading skills", "name": "Skill", "line": "The tool that loads a skill", "tip": "This is the tool Coder uses to load a skill, a recipe it follows for a kind of job, when a task matches or you type / and its name. The skills themselves are on the Skills page (Plugins, then Skills).", "rules": ["Skill"], "def": "allow"},
  {"id": "listskills", "group": "Loading skills", "name": "ListSkills", "line": "List your skills", "tip": "Lets Coder see which skills it can load. It never changes anything.", "rules": ["ListSkills", "list_skills"], "def": "allow"},
  {"id": "searchskills", "group": "Loading skills", "name": "SearchSkills", "line": "Search your skills", "tip": "Lets Coder search your skills by a word, to find one that fits the job. It never changes anything.", "rules": ["SearchSkills", "search_skills"], "def": "allow"},
  {"id": "suggestskills", "group": "Loading skills", "name": "SuggestSkills", "line": "Suggest skills you could add", "tip": "Lets Coder show you a card of skills you could add. Nothing is added unless you press Add.", "rules": ["SuggestSkills", "suggest_skills"], "def": "allow"},
  {"id": "listplugins", "group": "Plugins and connectors", "name": "ListPlugins", "line": "List your plugins", "tip": "Lets Coder see which plugins you have installed. It never changes anything.", "rules": ["ListPlugins", "list_plugins"], "def": "allow"},
  {"id": "searchplugins", "group": "Plugins and connectors", "name": "SearchPlugins", "line": "Search the plugin catalog", "tip": "Lets Coder search the plugin catalog by a word. It never installs anything.", "rules": ["SearchPlugins", "search_plugins"], "def": "allow"},
  {"id": "suggestconnectors", "group": "Plugins and connectors", "name": "Suggest connectors", "line": "Suggest apps to connect", "tip": "Lets Coder show you a card of apps you could connect, like Notion or Linear. Nothing is connected unless you choose.", "rules": ["suggest_connectors"], "def": "allow"},
  // (THEIR OWN CARD AT ONCE, PS26, 2026-12-22, as Claude Code's: they started at Ask, so Manual and Plan showed a permission card
  // before the card that asks anyway. Nothing is installed or saved without its button. An Ask or Never the person set holds.)
  {"id": "install-plugin", "hidden": true, "group": "Plugins and skills", "name": "Install plugin", "line": "Suggest a plugin", "tip": "Lets Coder show you a card of plugins that fit. Nothing is installed unless you press Add.", "rules": ["suggest_plugin_install"], "def": "allow"},
  {"id": "save-skill", "hidden": true, "group": "Plugins and skills", "name": "Save skill", "line": "Propose a skill", "tip": "Lets Coder show you a card of a skill it wrote, a change to one of yours, or one to delete. Nothing is saved, changed or deleted unless you press the button.", "rules": ["propose_skills"], "def": "allow"},
  {"id": "askuserquestion", "hidden": true, "fixed": "allow", "group": "Other", "name": "AskUserQuestion", "line": "Ask you a question", "tip": "Lets Coder ask you a multiple-choice question when it needs your choice.", "rules": ["AskUserQuestion"], "def": "allow"},
  {"id": "task-list", "group": "Other", "name": "Task list", "line": "Keep a checklist", "tip": "Lets Coder keep a checklist of the steps it is working through.", "rules": ["TodoWrite", "TaskCreate", "TaskGet", "TaskList", "TaskUpdate"], "def": "allow"},
  // (PLAN APPROVAL IS HIDDEN AND FIXED, the owner 2026-12-15: "if u remove it whats the point of plan mode". The plan's Approve
  // card always shows; the row can't be changed.)
  {"id": "plan-mode", "hidden": true, "fixed": "allow", "group": "Other", "name": "Plan mode", "line": "Make a plan before changing things", "tip": "Lets Coder make a plan for you to approve before it changes anything.", "rules": ["EnterPlanMode", "ExitPlanMode"], "def": "allow"},
  {"id": "reportfindings", "group": "Other", "name": "ReportFindings", "line": "Show code review findings", "tip": "Lets Coder show code review findings as a list card.", "rules": ["ReportFindings"], "def": "allow"},
  // (RENAME CHAT NEVER ASKS, the owner 2026-12-20: "for rename, skip the approval". It only changes this chat's name in the
  // sidebar, like the task list's bookkeeping, so its row offers Always allow (the start) or Never, no Ask, in both lists: an
  // old saved Ask reads as Always allow. Never still refuses it, and hooks still apply, as for the task list.)
  {"id": "renamechat", "group": "Other", "name": "Rename chat", "line": "Rename this chat", "tip": "Lets Coder change this chat's name in the sidebar, when you ask it to. It never asks first: it only changes the name.", "rules": ["rename_chat"], "def": "allow", "choices": ["allow", "deny"]},
  {"id": "undo", "hidden": true, "group": "Other", "name": "Undo", "line": "Undo the last job's changes", "tip": "Lets Coder undo the file changes from its last job.", "rules": ["undo_last_job"], "def": "ask"},
].map((r) => Object.freeze({ ...r, defText: DEF_WORDS[r.def], rules: Object.freeze(r.rules) })));
/**
 * THE TOOLS PAGE SHOWS ONLY TOOLS (the owner, 2026-11-29): rows that are not one of the agent's tools (connectors, plugins,
 * saving a skill, projects) are `hidden`: not sent to the page, but they keep their saved or starting value
 * and are applied exactly as before. The GitHub connector's rows were never on this page (Connectors page: GitHub).
 */
// (CRONCREATE AND SCHEDULEWAKEUP ARE SHOWN AGAIN SINCE 2026-12-07: a local chat has them, session-scoped, as Claude Code's;
// CronCreate starts at Ask, as each run is a Grok call (CLAUDE.md: no paid run without the owner's word;
// Claude Code's need no permission, tools-reference.md); CronList and CronDelete at Always allow. RemoteTrigger stays hidden.)
// (HIDDEN SINCE 2026-12-04, Coder is local only: the scheduling tools (CronCreate, ScheduleWakeup, RemoteTrigger) and Undo were
// cloud chats' own; a local chat does not have them (coder-agent.mjs LOCAL_OFF_TOOLS), so the Tools page no longer offers a
// choice for them. Hidden, not removed: an old cloud chat's saved choices still read.)
// (ASKUSERQUESTION IS ALWAYS ALLOWED, the owner, 2026-12-07: its row left the Tools page and its value is fixed at Always
// allow (`fixed`): an old saved Ask or Never for it is ignored and can't be set again. Rules the owner writes in settings and
// hooks still apply to it as before.)
// (AGENT IS ALWAYS ALLOWED, the owner, 2026-12-11: its row left the Tools page and its value is fixed at Always allow, as
// AskUserQuestion's: an old saved Ask or Never for it is ignored, never deleted. Rules the owner writes (Agent(...) deny or ask)
// still apply; the tools the helpers call keep their own choices.)
// Cards name a tool the way its row does (live check, 2026-12-06: the Ask card said rename_chat, not Rename chat).
setRowNames(TOOL_ROWS.flatMap((r) => r.rules.filter((t) => (/^[A-Za-z]\w*_\w*$/.test(t) || (r.name.startsWith("Browser ") && /^\w+$/.test(t)))).map((t) => [t, r.name])));
export const SHOWN_TOOL_ROWS = Object.freeze(TOOL_ROWS.filter((r) => !r.hidden));
/**
 * WHERE A ROW COUNTS (2026-12-24): one list of choices for the chats on the person's computer and in the cloud. "local": only a
 * chat on the computer has it; "cloud": only a cloud chat; a row not named here counts in both and shows no sign. Read off
 * coder-agent.mjs (LOCAL_OFF_TOOLS, cloudGhOff, the REPL's isLocal) and server.mjs (chatTools and the sandbox are the desktop app's).
 */
const LOCAL_ROWS = new Set(["repl", "readchat", "renamepeerchat", "stopchat", "opensplitview", "listscheduledtasks", "createscheduledtask", "updatescheduledtask"]);
const CLOUD_ROWS = new Set(["undo"]);
export const rowPlace = (r) => (LOCAL_ROWS.has(r.id) || r.shell === "PowerShell" ? "local" : CLOUD_ROWS.has(r.id) || r.connector === "github" ? "cloud" : "");
/** The page's rows for an account with cloud chats: the shown ones, and those hidden while there were none, in their own order. */
export const PLACED_TOOL_ROWS = Object.freeze(TOOL_ROWS.filter((r) => !r.hidden || CLOUD_ROWS.has(r.id)));
export const SHOWN_TOOL_GROUPS = Object.freeze(TOOL_CHOICE_GROUPS.filter((g) => SHOWN_TOOL_ROWS.some((r) => r.group === g)));
/** Every row with a choice: the Tools page's and the GitHub connector's. */
export const SHOWN_GITHUB_ROWS = Object.freeze(GITHUB_ROWS.filter((r) => !r.hidden));
/** The GitHub rows of a cloud chat: all of them (Pull from GitHub too, since the tools moved there, 2026-12-24). */
export const CLOUD_GITHUB_ROWS = GITHUB_ROWS;
export const ALL_ROWS = Object.freeze([...TOOL_ROWS, ...GITHUB_ROWS]);
const BY_ID = new Map(ALL_ROWS.map((r) => [r.id, r]));
/** Shell tools whose Ask the machine checks itself, for every command (read-only ones too). */
const SHELL_ASK = new Set(["Bash", "PowerShell"]);

/**
 * THE PERMISSIONS PAGE'S TWO LISTS (the owner, 2026-12-15, "Permissions page + Manual mode"): a Manual list and an Auto list.
 * A chat in Manual uses the Manual list, a chat in Auto the Auto list; Plan has none of its own (it reads, and a chat
 * planning uses the Manual list for what it may look at). The page's Manual | Auto switch only picks which list is edited.
 * Manual: Always allow, Ask or Never. Auto: Always allow or Never; the safety checker decides what Always allow lets run.
 * Kept flat in one object: a Manual value under the row's id (so every choice saved before 2026-12-15 is the Manual list
 * unchanged), an Auto value under "auto:" + the id. Connectors (the GitHub rows) are one value in every mode.
 */
export const LISTS = Object.freeze(["manual", "auto"]);
/** The old Glob and Grep switch's key (2026-12-08 to 2026-12-15): dropped when met. */
export const SEARCH_SWITCH = "search";
/** Whether Glob and Grep are offered (automatic since 2026-12-15, as Claude Code): on Windows, or when Bash is Never. */
export const searchToolsOn = (platform, bashNever = false) => String(platform || "") === "win32" || bashNever === true;
export const AUTO_PREFIX = "auto:";
/** The version mark: a stored object without it is from before the two lists and is moved over once (migrateChoices). */
export const CHOICES_V = 2;
/** "Check every Always allow command" (Special permissions, under the safety checker): on unless turned off. */
export const GUARD_ALL = "guardAll";
/** "Ask before sending a file to a connector" (Connectors; Claude Code's "Approve files sent to a connector"): on unless turned off. 2026-12-19. */
export const CONN_FILE = "connFileAsk";
const listKey = (list, id) => (list === "auto" ? AUTO_PREFIX + id : id);

/**
 * BASH COMMANDS AND POWERSHELL COMMANDS (the owner, 2026-12-15): one row per command, two separate lists, each a set of
 * permission rules underneath (the same rule engine as the Permission rules page: Bash(git push *) and so on). Defaults
 * [Manual, Auto]: Ask / Always allow. RISKY rows are Ask or Never only, never Always allow, in both lists, defaults Ask /
 * Never; their Ask asks in Auto too (an ask rule asks in every mode, as Claude Code's do). "Just looking" and git's
 * read-only commands are locked to Always allow (the built-in read-only list). "Any other command" is the catch-all for
 * every command no row names. No gh row (the owner: "not the gh"): gh is Any other command. Monitor follows these too.
 */
const B = (x) => "Bash(" + x + ")", PS = (x) => "PowerShell(" + x + ")";
const cmdRow = (shell, key, name, line, rules, extra = {}) => Object.freeze({ id: "cmd:" + shell.toLowerCase() + ":" + key, shell, name, line, rules: Object.freeze(rules), ...(extra.risky ? { risky: true, def: { manual: "ask", auto: "deny" }, choices: ["ask", "deny"] } : extra.fixed ? { fixed: "allow", def: { manual: "allow", auto: "allow" } } : { def: { manual: "ask", auto: "allow" } }), ...extra, ...(extra.fixed ? { fixed: "allow" } : {}) });
// (The other everyday installers, added 2026-12-21 when the rows were tested command by command: `uv pip install x`, `bun add x`
// and `pipx install x` were "Any other command" before.)
const INSTALLS = ["npm install", "npm i", "npm ci", "npm add", "pnpm add", "pnpm install", "pnpm i", "yarn add", "yarn install", "pip install", "pip3 install", "python -m pip install", "python3 -m pip install", "brew install", "apt install", "apt-get install", "gem install", "cargo install", "go install", "uv pip install", "uv add", "uv tool install", "pipx install", "bun add", "bun install", "bun i", "poetry add", "conda install", "composer require"];
// (GIT PUSH STARTS AT ASK IN BOTH LISTS, the owner 2026-12-21, "B": the row decides a local chat's push now, its Always allow
// pushing with no card; before, every push asked whatever the row said, so it starts where that left it, Auto too. So its Auto
// list offers Ask as well (`autoAsk`), where other ordinary rows offer Always allow and Never only.)
const PUSH_DEF = Object.freeze({ manual: "ask", auto: "ask" });
// THROW AWAY CHANGES (the owner, 2026-12-21, "A"): the risky row that was "git reset --hard, git clean -fd", widened to every
// command that throws away work not yet committed, or deletes many files at once: the list Claude Code's own check reads
// (discardsWork: git reset --hard, git checkout -- ., git restore, git clean, git stash drop or clear), git switch and
// git checkout with --force, and find with -delete or -exec rm. Its id is kept, so a choice already saved stays.
// `git restore` throws a file's changes away, except with --staged (or -S) alone, which only takes it out of the next commit:
// a rule is a star pattern with no "but not", so the file names are met by their first letter (anything but "-"), and the
// options that touch the files themselves (--, -W, --worktree, --source, and -s in Bash) by name. `git checkout main` and `git checkout -b x`
// stay "Any other command"; only `git checkout -- …`, `git checkout .`, `git checkout <commit> -- …` and --force are here.
// PowerShell's `Get-ChildItem … | Remove-Item -Recurse` is already Remove-Item's row; find is not PowerShell's.
const RESTORE_FIRST = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789./_~\"'$:@%+=,"];
const THROW_GIT = ["git reset --hard *", "git clean *", "git checkout -- *", "git checkout . *", "git checkout ./*", "git checkout * -- *", "git checkout -f *", "git checkout --force *", "git switch -f *", "git switch --force *", "git switch --discard-changes *", "git switch * --discard-changes", "git switch * -f", "git switch * --force", "git restore -- *", "git restore -W*", "git restore --worktree*", "git restore * -W*", "git restore * --worktree*", "git restore -SW*", "git restore -WS*", "git restore --source*", ...RESTORE_FIRST.map((ch) => "git restore " + ch + "*"), "git stash drop *", "git stash clear *"];
// (Bash only: -s is --source there; PowerShell matches without minding case, where -s would be -S, --staged's short form.)
const THROW_AWAY = [...THROW_GIT, "git restore -s *", "find * -delete", "find * -delete *", "find -delete *", "find * -exec rm *", "find * -execdir rm *", "find * -exec /bin/rm *", "find * -execdir /bin/rm *"];
const THROW_LINE = "Throw away work not saved in a commit, or delete many files at once: git reset --hard, git clean, git checkout -- ., git restore, git stash drop, find -delete";
const THROW_LINE_PS = "Throw away work not saved in a commit: git reset --hard, git clean, git checkout -- ., git restore, git stash drop";
export const CMD_ROWS = Object.freeze([
  cmdRow("Bash", "look", "Just looking", "ls, cat, grep, pwd, find, head, wc … (the built-in read-only list)", [], { fixed: true }),
  cmdRow("Bash", "git-read", "git status, git log, git diff", "See the repository without changing it", [], { fixed: true }),
  cmdRow("Bash", "git-commit", "git commit, git add", "Save changes in the repository", [B("git commit *"), B("git add *")]),
  cmdRow("Bash", "git-push", "git push", "Send commits to GitHub or another remote", [B("git push *")], { def: PUSH_DEF, autoAsk: true }),
  cmdRow("Bash", "npm", "npm, pnpm, yarn", "Running scripts: npm run, npm test, npx …", [B("npm run *"), B("npm test *"), B("npm start *"), B("npx *"), B("pnpm run *"), B("pnpm test *"), B("pnpm exec *"), B("pnpm dlx *"), B("yarn run *"), B("yarn test *")]),
  cmdRow("Bash", "run", "python, node", "Run a script or a program", [B("python *"), B("python3 *"), B("node *")]),
  cmdRow("Bash", "files", "mkdir, cp, mv", "Make folders, copy and move files", [B("mkdir *"), B("cp *"), B("mv *")]),
  cmdRow("Bash", "rm", "rm", "Delete files (a normal delete)", [B("rm *")]),
  cmdRow("Bash", "docker", "docker", "Build and run containers", [B("docker *")]),
  cmdRow("Bash", "web", "curl, wget", "Download from the web", [B("curl *"), B("wget *")]),
  cmdRow("Bash", "sudo", "sudo", "Run a command as the computer's administrator", [B("sudo *"), B("doas *"), B("su *"), B("pkexec *")], { risky: true }),
  cmdRow("Bash", "pipe-run", "curl … | sh", "Download and run in one go", [B("sh"), B("bash"), B("zsh"), B("sh -"), B("bash -"), B("sh -s *"), B("bash -s *"), B("zsh -s *"), B("dash"), B("ksh"), B("sh -e"), B("sh -x"), B("bash -e"), B("bash -x"), B("bash -ex"), B("sh -ex"), B("sh /dev/stdin *"), B("bash /dev/stdin *"), B("fish")], { risky: true }),
  cmdRow("Bash", "force-push", "git push --force", "Overwrite history on the remote", [B("git push --force *"), B("git push -f *"), B("git push --force-with-lease *"), B("git push * --force"), B("git push * -f"), B("git push * --force-with-lease")], { risky: true }),
  cmdRow("Bash", "reset-hard", "Throw away changes", THROW_LINE, THROW_AWAY.map(B), { risky: true }),
  cmdRow("Bash", "disk", "Disk wiping: dd, mkfs, diskutil erase", "Erase or format a disk", [B("dd *"), B("mkfs *"), ...["ext2", "ext3", "ext4", "vfat", "fat", "msdos", "exfat", "ntfs", "xfs", "btrfs", "f2fs"].map((f) => B("mkfs." + f + " *")), B("mke2fs *"), B("wipefs *"), B("diskutil eraseDisk *"), B("diskutil eraseVolume *"), B("diskutil zeroDisk *"), B("diskutil secureErase *")], { risky: true }),
  cmdRow("Bash", "power", "shutdown, reboot, kill -9", "Turn the computer off, restart it, or force a program to stop", [B("shutdown *"), B("reboot *"), B("halt *"), B("poweroff *"), B("kill -9 *"), B("kill -KILL *"), B("pkill -9 *"), B("killall -9 *"), ...["kill", "pkill", "killall"].flatMap((k) => [B(k + " -SIGKILL *"), B(k + " -s KILL *"), B(k + " -s 9 *"), B(k + " -s SIGKILL *")]), B("pkill -KILL *"), B("killall -KILL *"), B("systemctl poweroff *"), B("systemctl reboot *"), B("systemctl halt *"), B("init 0"), B("init 6")], { risky: true }),
  cmdRow("Bash", "jobs", "Scheduled jobs: crontab, launchctl", "Make something run later or at every start", [B("crontab *"), B("launchctl *")], { risky: true }),
  cmdRow("Bash", "perms", "chmod, chown on system folders", "Change who can open files", [B("chown *"), B("chgrp *"), ...["/etc", "/usr", "/bin", "/sbin", "/var", "/opt", "/System", "/Library", "/Applications", "/private"].flatMap((d) => [B("chmod * " + d), B("chmod * " + d + "/*")]), B("chmod -R * /"), B("chmod * /")], { risky: true }),
  cmdRow("Bash", "install", "Installing packages", "npm install, pnpm add, yarn add, pip install, brew install …", INSTALLS.map((x) => B(x + " *")), { risky: true }),
  cmdRow("Bash", "other", "Any other command", "Every command no other row names", [], { other: true }),
  cmdRow("PowerShell", "look", "Just looking", "Get-ChildItem, Get-Content, Select-String … (the built-in read-only list)", [], { fixed: true }),
  cmdRow("PowerShell", "git-read", "git status, git log, git diff", "See the repository without changing it", [], { fixed: true }),
  cmdRow("PowerShell", "git-commit", "git commit, git add", "Save changes in the repository", [PS("git commit *"), PS("git add *")]),
  cmdRow("PowerShell", "git-push", "git push", "Send commits to GitHub or another remote", [PS("git push *")], { def: PUSH_DEF, autoAsk: true }),
  cmdRow("PowerShell", "npm", "npm, pnpm, yarn", "Running scripts: npm run, npm test, npx …", [PS("npm run *"), PS("npm test *"), PS("npm start *"), PS("npx *"), PS("pnpm run *"), PS("pnpm test *"), PS("pnpm exec *"), PS("pnpm dlx *"), PS("yarn run *"), PS("yarn test *")]),
  cmdRow("PowerShell", "run", "python, node", "Run a script or a program", [PS("python *"), PS("python3 *"), PS("py *"), PS("node *")]),
  cmdRow("PowerShell", "files", "New-Item, Copy-Item, Move-Item", "Make folders, copy and move files", [PS("New-Item *"), PS("Copy-Item *"), PS("Move-Item *")]),
  cmdRow("PowerShell", "rm", "Remove-Item", "Delete files (a normal delete)", [PS("Remove-Item *")]),
  cmdRow("PowerShell", "docker", "docker", "Build and run containers", [PS("docker *")]),
  cmdRow("PowerShell", "web", "Invoke-WebRequest", "Download from the web", [PS("Invoke-WebRequest *"), PS("Invoke-RestMethod *"), PS("curl.exe *"), PS("curl *"), PS("wget.exe *"), PS("wget *")]),
  cmdRow("PowerShell", "sudo", "Run as Administrator", "Start-Process -Verb RunAs", [PS("Start-Process * -Verb RunAs"), PS("Start-Process * -Verb RunAs *"), PS("sudo *"), PS("gsudo *")], { risky: true }),
  cmdRow("PowerShell", "pipe-run", "iwr … | iex", "Download and run in one go", [PS("Invoke-Expression *"), PS("Invoke-Expression"), PS("iex *"), PS("iex")], { risky: true }),
  cmdRow("PowerShell", "force-push", "git push --force", "Overwrite history on the remote", [PS("git push --force *"), PS("git push -f *"), PS("git push --force-with-lease *"), PS("git push * --force"), PS("git push * -f"), PS("git push * --force-with-lease")], { risky: true }),
  cmdRow("PowerShell", "reset-hard", "Throw away changes", THROW_LINE_PS, THROW_GIT.map(PS), { risky: true }),
  cmdRow("PowerShell", "disk", "Disk wiping: Format-Volume, Clear-Disk", "Erase or format a disk", [PS("Format-Volume *"), PS("Clear-Disk *"), PS("Initialize-Disk *")], { risky: true }),
  cmdRow("PowerShell", "power", "Stop-Computer, Restart-Computer, Stop-Process", "Turn the computer off, restart it, or force a program to stop", [PS("Stop-Computer *"), PS("Stop-Computer"), PS("Restart-Computer *"), PS("Restart-Computer"), PS("Stop-Process *")], { risky: true }),
  cmdRow("PowerShell", "jobs", "Scheduled jobs: schtasks, Register-ScheduledTask", "Make something run later or at every start", [PS("schtasks *"), PS("Register-ScheduledTask *")], { risky: true }),
  cmdRow("PowerShell", "perms", "Set-Acl", "Change who can open files", [PS("Set-Acl *"), PS("icacls *"), PS("takeown *")], { risky: true }),
  cmdRow("PowerShell", "install", "Installing packages", "npm install, pip install, winget install, Install-Module …", [...INSTALLS.map((x) => PS(x + " *")), PS("winget install *"), PS("choco install *"), PS("scoop install *"), PS("Install-Module *"), PS("Install-Package *")], { risky: true }),
  cmdRow("PowerShell", "other", "Any other command", "Every command no other row names", [], { other: true }),
]);
/**
 * SPECIAL PERMISSIONS (the owner, 2026-12-15): Ask or Never only, never Always allow, in both lists; defaults Manual Ask,
 * Auto Never. The safety checker (coder-checker.mjs) works in every mode now: it checks what would run without a person
 * saying yes; its Ask shows the person its reason, its Never refuses what it flags. Password and key folders: reading or
 * changing a file there. Deleting important folders: today's dangerous-removal check, whose Ask now waits for a person in
 * Auto too.
 */
const specialRow = (key, name, line, tip, def = { manual: "ask", auto: "deny" }) => Object.freeze({ id: "special:" + key, special: true, name, line, tip, choices: Object.freeze(["ask", "deny"]), def: Object.freeze(def) });
export const SPECIAL_ROWS = Object.freeze([
  specialRow("checker", "Safety checker", "A second look at what would run without you saying yes. Catches things like wiping many files, force-pushing, or sending secrets off this computer.", "Ask: when the checker thinks something is risky, Coder shows you its reason and waits for your answer. Never: what it flags is refused. It can never be turned off."),
  specialRow("keys", "Password and key folders", "Reading or changing files in .ssh, .aws, .config/gcloud, .azure, .okta, .vault-token, Terraform credentials or .gnupg.", "SSH keys, cloud sign-ins (AWS, Google Cloud, Azure, Okta), Vault and Terraform tokens, and GnuPG keys. Ask: Coder asks you each time. Never: refused."),
  specialRow("outsideWrite", "Changing files outside this chat's folders", "Writing or editing a file anywhere else on this computer, by its own path or through a link that leads out.", "Ask: Coder asks you each time, in Auto too, as it always has. Never: refused.", { manual: "ask", auto: "ask" }),
  specialRow("hookScripts", "Editing safety hook scripts", "Changing a script that one of your hooks runs to block or approve Coder's actions, wherever it is.", "Ask: Coder asks you each time, in every mode, even when the rest of this page would let the edit run. Never: refused.", { manual: "ask", auto: "ask" }),
  specialRow("rm", "Deleting important folders", "Removing your home folder, this chat's folder, its .git folder, a system folder, or a path that can't be worked out.", "Ask: Coder asks you each time, in Auto too. Never: refused."),
]);
/**
 * THE FOLDERS SECTION'S ROW (the owner, 2026-12-15): "Reading files outside this chat's folders", an ordinary row in each
 * list: Manual Always allow / Ask / Never, Ask to start; Auto Always allow / Ask / Never, Always allow to start (Auto read
 * outside with no card before; its Ask, the owner 2026-12-21, shows Manual's card in Auto too, as the git push row's does). It took the place of General's switch "Ask before reading files outside this chat's folders"
 * (prefs.outsideReadsAsk): that switch turned off becomes the Manual list's Always allow (withOutsideReadsPref). Changing
 * files outside is a special permission (above).
 */
export const OUTSIDE_READ = "folder:outsideRead";
export const FOLDER_ROWS = Object.freeze([
  Object.freeze({ id: OUTSIDE_READ, folder: true, name: "Reading files outside this chat's folders", line: "Read, search or list a file anywhere else on this computer, like your Desktop.", def: Object.freeze({ manual: "ask", auto: "allow" }), autoAsk: true }),
]);
/** The switch's old answer moved onto the row: off (false) is the Manual list's Always allow, unless the row was chosen. */
export function withOutsideReadsPref(choices, outsideReadsAsk) {
  const c = choices && typeof choices === "object" && !Array.isArray(choices) ? choices : {};
  if (outsideReadsAsk !== false || TOOL_CHOICE_VALUES.includes(c[OUTSIDE_READ])) return c;
  return { ...c, [OUTSIDE_READ]: "allow" };
}
/** The keys folders (Special permissions), under the home folder: the sandbox's own list of credential places. */
export const KEY_FOLDERS = Object.freeze([".ssh", ".aws", ".config/gcloud", ".azure", ".okta", ".vault-token", ".terraform.d/credentials.tfrc.json", ".terraformrc", ".gnupg"]);
/** Whether a full path is in one of the keys folders under `home` ("" or the folder it is in). */
export function keyFolderOf(full, home) {
  const h = String(home || "").replace(/[\\/]+$/, "");
  const f = String(full || "").replace(/\\/g, "/");
  if (!h || !f) return "";
  const hh = h.replace(/\\/g, "/");
  // (Any letter case, 2026-12-22: Windows and the Mac open C:\Users\Me\.SSH as .ssh, so its spelling must not change the answer.)
  const low = f.toLowerCase(), hl = hh.toLowerCase();
  for (const k of KEY_FOLDERS) { const at = hl + "/" + k; if (low === at || low.startsWith(at + "/")) return "~/" + k; }
  return "";
}
/** The first keys folder that is somewhere under a full path (a search of the whole home folder looks in ~/.ssh too), of those `there` says exist; "" or its name. */
export function keyFolderUnder(full, home, there) {
  const h = String(home || "").replace(/[\\/]+$/, "").replace(/\\/g, "/"), f = String(full || "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase() + "/";
  return h && full ? KEY_FOLDERS.filter((k) => (h + "/" + k).toLowerCase().startsWith(f) && there(h + "/" + k)).map((k) => "~/" + k)[0] || "" : "";
}
/** The home folder in a command, as a pattern: a Windows one as C:\Users\x, C:/Users/x or Git Bash's /c/Users/x (FC36, 2026-12-22). */
const homeWords = (h) => { const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), m = /^([A-Za-z]):\/(.*)$/s.exec(h); return m ? "(?:" + m[1] + ":|/" + m[1] + "|/cygdrive/" + m[1] + ")[\\\\/]+" + m[2].split("/").map(esc).join("[\\\\/]+") : esc(h); };
/** The keys folders a command names (by ~, $HOME or the home folder's own path): the first one, or "". */
export function keyFolderInCommand(command, home) {
  const t = String(command || "");
  const h = String(home || "").replace(/[\\/]+$/, "").replace(/\\/g, "/");
  const heads = ["~", "\\$HOME", "\\$\\{HOME\\}", "\\$env:USERPROFILE", "\\$env:HOME", "%USERPROFILE%", ...(h ? [homeWords(h)] : [])];
  for (const k of KEY_FOLDERS) {
    const re = new RegExp("(?:" + heads.join("|") + ")[\"']?[\\\\/]+" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\//g, "[\\\\/]") + "(?![\\w.-])", "i");
    if (re.test(t)) return "~/" + k;
  }
  return "";
}
/** Every row with a value in a list: the tool rows, the command rows, the special rows. */
const LIST_ROWS = Object.freeze([...TOOL_ROWS, ...CMD_ROWS, ...FOLDER_ROWS, ...SPECIAL_ROWS]);
// (Every row's tool names are tools a typed rule can name, bare or `Name(*)`: coder-perms.mjs plainToolRule. 2026-12-21.)
registerRuleNames([...TOOL_ROWS, ...GITHUB_ROWS].filter((r) => !r.shellRow).flatMap((r) => r.rules).filter((n) => n !== "mcp__*" && !parseRule(n)));
const LIST_BY_ID = new Map(LIST_ROWS.map((r) => [r.id, r]));
/** A row's starting value in a list. */
export function rowDefault(row, list) {
  if (!row) return "";
  if (row.fixed) return row.fixed;
  if (row.def && typeof row.def === "object") return row.def[list] || row.def.manual;
  // (A row whose Auto list starts elsewhere than Always allow: `autoDef`, 2026-12-21.)
  if (list === "auto" && row.autoDef) return row.autoDef;
  // (A tool row in the Auto list: Always allow unless it starts at Never. The safety checker decides there.)
  return list === "auto" ? (row.def === "deny" ? "deny" : "allow") : row.def;
}
/** The choices a row offers in a list. */
export function rowChoices(row, list) {
  if (!row) return [];
  if (row.fixed) return [row.fixed];
  if (row.special || row.risky || row.ownCard) return ["ask", "deny"];
  if (list === "auto") return row.autoAsk ? ["allow", "ask", "deny"] : ["allow", "deny"];
  return row.choices ? [...row.choices] : ["allow", "ask", "deny"];
}
/** A value fitted to what a row offers in a list (Auto's Ask is Always allow; a risky row's Always allow is Ask). */
const fitValue = (row, list, v) => { const ok = rowChoices(row, list); if (ok.includes(v)) return v; if (v === "allow") return ok.includes("ask") ? "ask" : ok[0]; if (v === "ask") return ok.includes("allow") ? "allow" : ok[0]; return ok[0]; };
/** A saved value that is none of the three (2026-12-30): asked about where the row offers Ask, never looser than its start. */
const unreadValue = (row, list) => { const d = rowDefault(row, list); return !row.byItself && d !== "deny" && rowChoices(row, list).includes("ask") ? "ask" : d; };
/** Every row's starting value, by its stored key: both lists, the GitHub rows, and the version mark. */
export const startingChoices = () => {
  const out = { v: CHOICES_V };
  for (const r of LIST_ROWS) for (const l of LISTS) out[listKey(l, r.id)] = rowDefault(r, l);
  for (const r of GITHUB_ROWS) out[r.id] = r.def;
  return out;
};
/**
 * CHOICES SAVED BEFORE THE TWO LISTS (2026-12-15), moved over once: every tool row's choice stays the Manual list's, so a
 * chat in Manual (and a scheduled task saved as "default") behaves as before; the Auto list takes Never where Never was
 * chosen and Always allow elsewhere (Auto's safety checker decides). The old Bash and PowerShell rows go into their command
 * rows: Always allow, every ordinary command row and Any other command (the risky rows stay Ask / Never); Never, every
 * command row that can change, in both lists. The Glob and Grep switch is gone.
 */
export function migrateChoices(x) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return {};
  if (x.v === CHOICES_V) return x;
  const out = { ...x, v: CHOICES_V };
  delete out[SEARCH_SWITCH];
  for (const r of TOOL_ROWS) {
    const v = x[r.id];
    if (!TOOL_CHOICE_VALUES.includes(v) || r.fixed || r.shellRow) continue;
    if (!Object.hasOwn(x, AUTO_PREFIX + r.id)) out[AUTO_PREFIX + r.id] = v === "deny" ? "deny" : "allow";
  }
  for (const [old, shell] of [["bash", "Bash"], ["powershell", "PowerShell"]]) {
    const v = x[old];
    delete out[old];
    if (v !== "allow" && v !== "deny") continue;
    for (const r of CMD_ROWS) {
      if (r.shell !== shell || r.fixed) continue;
      // (Except "mkdir, cp, mv" in the Manual list: with the old Bash row on Always allow, mv still asked (2026-12-14, mv-asks),
      // so that row stays at Ask rather than letting mv run unasked. The owner can set it to Always allow.)
      // (Nor git push, since 2026-12-21: its Always allow now pushes with no card, which the old Bash row never did.)
      if (v === "allow" && !r.risky && !r.id.endsWith(":git-push")) { if (!r.id.endsWith(":files")) out[r.id] = "allow"; out[AUTO_PREFIX + r.id] = "allow"; }
      if (v === "deny") { out[r.id] = "deny"; out[AUTO_PREFIX + r.id] = "deny"; }
    }
  }
  return out;
}
/** The owner's stored choices, cleaned: only known rows, each with a value its list offers; moved over from before the two lists. */
export function cleanToolChoices(x0) {
  const out = {};
  if (!x0 || typeof x0 !== "object" || Array.isArray(x0)) return out;
  // (A choice saved on the old Tools page's GitHub rows moves to the GitHub connector's rows, unless one is set there.)
  const x = migrateChoices(x0);
  for (const [k, v] of Object.entries(x)) {
    if (v === null || v === undefined) continue;
    const read = TOOL_CHOICE_VALUES.includes(v);
    if (BY_ID.has(k) && !LIST_BY_ID.has(k)) { out[k] = read ? v : unreadValue(BY_ID.get(k), "manual"); continue; }
    const auto = k.startsWith(AUTO_PREFIX), id = auto ? k.slice(AUTO_PREFIX.length) : k, row = LIST_BY_ID.get(id);
    if (!row || row.shellRow || (!read && (row.fixed || row.byItself))) continue; // (one with no other choice keeps its start)
    out[k] = read ? fitValue(row, auto ? "auto" : "manual", v) : unreadValue(row, auto ? "auto" : "manual");
  }
  if (x[GUARD_ALL] === "on" || x[GUARD_ALL] === "off") out[GUARD_ALL] = x[GUARD_ALL];
  if (x[CONN_FILE] === "on" || x[CONN_FILE] === "off") out[CONN_FILE] = x[CONN_FILE];
  for (const [k, ids] of Object.entries(OLD_GITHUB_ROWS)) if (TOOL_CHOICE_VALUES.includes(x0[k])) for (const id of ids) if (!out[id]) out[id] = x0[k];
  out.v = CHOICES_V;
  return out;
}
/** The rows that are on by themselves now and that this person set to Ask or Never before, which still holds: [{ id, name, list, value }]. */
export function earlierChoices(saved) {
  const c = cleanToolChoices(saved);
  return TOOL_ROWS.filter((r) => r.byItself).flatMap((r) => LISTS.filter((l) => ["ask", "deny"].includes(c[listKey(l, r.id)])).map((l) => ({ id: r.id, name: r.name, list: l, value: c[listKey(l, r.id)] })));
}
/** One change: { id, value, list } where value is allow | ask | deny, or "default" to forget the choice; list is "manual" (the default) or "auto". The GitHub rows have one value for every mode. */
export function changeToolChoice(now, id, value, list = "manual") {
  if (id === GUARD_ALL || id === CONN_FILE) {
    if (value !== "default" && value !== "on" && value !== "off") return { error: (id === CONN_FILE ? "Ask before sending a file to a connector" : "Check every Always allow command") + " is on or off." };
    const out = cleanToolChoices(now);
    if (value === "default") delete out[id]; else out[id] = value;
    return { choices: out };
  }
  if (id === SEARCH_SWITCH) return { error: "Glob and Grep have no switch any more: they are there when they are needed." };
  if (Object.hasOwn(OLD_GITHUB_ROWS, id)) return { error: "GitHub's tools moved to the Connectors section: GitHub." };
  if (!LISTS.includes(list)) return { error: "The list is Manual or Auto." };
  const row = LIST_BY_ID.get(id) || BY_ID.get(id);
  if (!row || row.shellRow) return { error: "Coder has no tool “" + String(id).slice(0, 60) + "” on its Permissions page." };
  if (value !== "default" && !TOOL_CHOICE_VALUES.includes(value)) return { error: "A choice is Ask, Always allow, Never or Reset to default." };
  if (row.fixed) return { error: row.name + " is always allowed." };
  if (row.byItself && value !== "default" && value !== "allow") return { error: "“" + row.name + "” can't be changed." };
  const isGh = !LIST_BY_ID.has(id);
  if (!isGh && value !== "default" && !rowChoices(row, list).includes(value)) {
    if (row.special || row.risky) return { error: row.name + " can only be Ask or Never." };
    if (list === "auto") return { error: "The Auto list is Always allow or Never: the safety checker decides what runs." };
    return { error: row.name + " can only be " + rowChoices(row, list).map((k) => DEF_WORDS[k]).join(" or ") + "." };
  }
  const out = cleanToolChoices(now);
  const k = isGh ? id : listKey(list, id);
  if (value === "default") delete out[k]; else out[k] = value;
  return { choices: out };
}

const arr = (x) => (Array.isArray(x) ? x.filter((y) => typeof y === "string") : []);
/** A rule on one site: WebFetch(domain:<host or pattern>). */
const SITE_RULE = /^(?:WebFetch|Browser)\(\s*domain:[^()]+\)$/;
/** A per-folder row's own rule (WebSearch), what its card's "Always in this folder" saves to the folder's rules. */
const ownRuleOf = (row, x) => (row.perSite && SITE_RULE.test(String(x).trim())) || (row.perFolder && row.rules.includes(String(x).trim()));
/** Whether one of the owner's or repository's rule texts names this tool (whole, with a pattern, or by a wildcard). */
function names(rule, n) {
  const t = String(rule).trim();
  if (t === n || t.startsWith(n + "(")) return true;
  // (A GitHub tool by its connector name too: mcp__github__push_branch, mcp__github, mcp__github__*.)
  const gh = githubMcpName(n);
  if (gh && names(t, gh)) return true;
  if (n === "mcp__*") return t.startsWith("mcp__");
  // (The same tool by its other name, Claude Code's or Coder's: cron_create names CronCreate's row. 2026-12-21.)
  { const a = ruleToolName(t), b = toolRuleName(n); if (a && b && a === b) return true; }
  const x = parseRule(t);
  if (!x) return false;
  if (x.tool === n) return true;
  if (x.mcp && n.startsWith(x.tool + "__")) return true;
  if (x.glob) { try { return new RegExp("^" + x.tool.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(n); } catch { return false; } }
  return false;
}

/**
 * The rules with the owner's tool choices added (see the top of this file), for the Manual list, with the Auto list's as
 * `forAuto` (the machine takes the one for the chat's mode at each tool call, coder-agent.mjs listRules). `rules`: the
 * owner's and the repository's, merged (server.mjs withRepoRules). `choices`: cleaned or not. Returns the rules unchanged
 * when nothing is chosen, else a copy with `toolChoices: { allow, ask, deny, aside, ruled, list, special, guardAll,
 * otherDeny, rowRules }`.
 */
export function applyToolChoices(rules, choices, { starting = false } = {}) {
  const r = rules && typeof rules === "object" ? rules : null;
  if (r && r.toolChoices) return r;
  const c = { ...(starting ? startingChoices() : {}), ...cleanToolChoices(choices) };
  if (!Object.keys(c).some((k) => k !== "v")) return r;
  const manual = applyList(r, c, "manual");
  return { ...manual, forAuto: applyList(r, c, "auto") };
}
function applyList(r, c, list) {
  const base = { allow: arr(r && r.allow), ask: arr(r && r.ask), deny: arr(r && r.deny) };
  const all = [...base.allow, ...base.ask, ...base.deny];
  const add = { allow: [], ask: [], deny: [] };
  const tc = { allow: [], ask: [], deny: [], aside: [], list };
  const val = (row) => { const k = listKey(list, row.id); const v = c[k]; return TOOL_CHOICE_VALUES.includes(v) ? fitValue(row, list, v) : ""; };
  for (const row of [...TOOL_ROWS, ...GITHUB_ROWS]) {
    if (row.shellRow) continue;
    const v = LIST_BY_ID.has(row.id) ? val(row) : c[row.id];
    if (!v) continue;
    // (A PER-SITE ROW, WebFetch, 2026-12-14: a rule on one site, WebFetch(domain:example.com), is what its own card saves,
    // so it does not set the row aside: Never still refuses every site and Always allow still opens every site, with the
    // owner's site rules on top, deny first. A rule on the whole tool, or on one of its inputs, sets it aside as before.)
    // (A PER-FOLDER ROW, WebSearch, 2026-12-14: the same for the plain WebSearch rule its card saves for a folder.)
    // (A GITHUB TOOL ON NEVER STAYS SO, 2026-12-27: no written rule, the person's or the repository's, sets it aside. The server
    // refuses it as well, coder-ghgate.mjs.)
    if (!(row.connector === "github" && v === "deny") && row.rules.some((n) => all.some((x) => names(x, n) && !ownRuleOf(row, x)))) { tc.aside.push(row.id); continue; }
    // (Its Ask adds no rule: Claude Code's default then decides, fetchDecision: a card for each new site; searchDecision: a
    // card for each search until "Always in this folder".)
    if ((row.perSite || row.perFolder || row.ownCard) && v === "ask") continue;
    for (const n of row.rules) {
      const ruled = n !== "mcp__*" && !GH_NAMES.has(n) && !!parseRule(n) && !(v === "ask" && SHELL_ASK.has(n));
      // (THE AUTO LIST'S ALWAYS ALLOW ADDS NO RULE for a tool, the owner 2026-12-15: "the safety checker decides what runs";
      // an allow rule would let the call past Auto's checker. Never is still a deny rule.)
      if (ruled && list === "auto" && v === "allow") continue;
      if (ruled) { if (!add[v].includes(n)) add[v].push(n); } else if (!tc[v].includes(n)) tc[v].push(n);
    }
  }
  // THE COMMAND ROWS: each row's rules in its value's list. An ordinary row's Ask adds an ask rule only when Any other command
  // is Always allow (that Bash allow rule would otherwise let it run); with Any other on Ask the mode itself asks, and the
  // card keeps its "don't ask again". A risky row's Ask is always an ask rule, so it asks in Auto too. Any other command:
  // Always allow is an allow rule on the whole shell; Never is checked by the machine (`otherDeny`), as a deny rule on the
  // whole shell would refuse the rows set to Always allow too. Every row's rules, for that check: `rowRules`.
  // (`softAsk`: an ordinary row's ask rules. A rule the owner wrote, or a card's "don't ask again", that allows the command
  // comes first, as a rule they wrote set a row aside before: coder-agent.mjs.)
  // (`gitPush`: the git push row's value per shell, for the push card the machine shows itself: coder-agent.mjs pushRowOf.)
  // (`rowAllow`: the rules the rows on Always allow added, so a skill's own command lines can tell them from a rule the person
  // wrote: coder-agent.mjs lineRules. 2026-12-31.)
  tc.otherDeny = []; tc.rowRules = {}; tc.softAsk = []; tc.gitPush = {}; tc.rowAllow = [];
  for (const shell of ["Bash", "PowerShell"]) {
    const other = CMD_ROWS.find((x) => x.shell === shell && x.other);
    const ov = val(other) || rowDefault(other, list);
    tc.rowRules[shell] = CMD_ROWS.filter((x) => x.shell === shell).flatMap((x) => x.rules);
    for (const row of CMD_ROWS) {
      if (row.shell !== shell || row.fixed || row.other) continue;
      const v = val(row) || rowDefault(row, list);
      if (row.id === "cmd:" + shell.toLowerCase() + ":git-push") tc.gitPush[shell] = v;
      const kind = v === "ask" && !row.risky && ov !== "allow" ? "" : v;
      // (An ordinary row's Ask adds no ask rule the person already allows in the same words, Bash(mv *) say: their rule comes
      // first, as the machine's softAsk yield would have it anyway.)
      if (kind) for (const n of row.rules) if (!add[kind].includes(n) && !(kind === "ask" && !row.risky && base.allow.includes(n))) add[kind].push(n);
      if (kind === "allow") tc.rowAllow.push(...row.rules);
      if (kind === "ask" && !row.risky) for (const n of row.rules) if (!tc.softAsk.includes(n)) tc.softAsk.push(n);
    }
    if (ov === "allow" && !add.allow.includes(shell)) add.allow.push(shell);
    if (ov === "deny") tc.otherDeny.push(shell);
  }
  tc.special = Object.fromEntries(SPECIAL_ROWS.map((row) => [row.id.slice("special:".length), val(row) || rowDefault(row, list)]));
  tc.outsideRead = val(FOLDER_ROWS[0]) || rowDefault(FOLDER_ROWS[0], list);
  tc.guardAll = c[GUARD_ALL] !== "off";
  tc.connFileAsk = c[CONN_FILE] !== "off";
  // (`ruled`: the rule names this page added, so a file tool's row decides for that tool alone: Edit's Ask does not make
  // Write ask, as a written Edit rule would. 2026-11-28.)
  // (The command rows' own rules, Bash(git push *) and the like, are not in it: they are command rules, as the owner's own
  // written ones are, and apply as such. The whole-shell rule of Any other command is the shell's row, as Bash's was.)
  const cmdRules = new Set(CMD_ROWS.flatMap((x) => x.rules));
  tc.ruled = [...new Set([...add.allow, ...add.ask, ...add.deny])].filter((n) => !cmdRules.has(n));
  return { ...(r || {}), allow: [...base.allow, ...add.allow], ask: [...base.ask, ...add.ask], deny: [...base.deny, ...add.deny], toolChoices: tc };
}
/** The machine's view of a rules object's tool choices: sets of names it checks itself. */
export function toolChoiceSets(rules) {
  const t = rules && typeof rules === "object" && rules.toolChoices && typeof rules.toolChoices === "object" ? rules.toolChoices : {};
  return { allow: new Set(arr(t.allow)), ask: new Set(arr(t.ask)), deny: new Set(arr(t.deny)) };
}
/** The card's line for a call the Tools page asks about. */
export { toolChoiceAskWhy, toolChoiceDenied } from "./coder-perms.mjs";
