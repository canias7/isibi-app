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
import { parseRule, GITHUB_CONNECTOR_TOOLS, githubMcpName, setRowNames } from "./coder-perms.mjs";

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
export const GITHUB_ROWS = Object.freeze([
  {"id": "github:push_branch", "group": "GitHub", "connector": "github", "tool": "push_branch", "name": "Push branch", "line": "Push to the chat's branch", "tip": "Lets Coder send its work to the chat's own branch on GitHub in the middle of a turn. It never touches your main branch.", "rules": ["push_branch"], "def": "ask"},
  {"id": "github:pull_request", "group": "GitHub", "connector": "github", "tool": "pull_request", "name": "Create or update pull request", "line": "Open a pull request, mark it ready or draft, reply or comment", "tip": "Lets Coder open a pull request for its branch, or change one: mark it ready or draft, resolve a thread, reply or comment.", "rules": ["pull_request", "pr_update"], "def": "ask"},
  {"id": "github:pr_read", "group": "GitHub", "connector": "github", "tool": "pr_read", "name": "Read pull request", "line": "Read a pull request's reviews and comments", "tip": "Lets Coder read the reviews and comments on a pull request. It never changes anything.", "rules": ["pr_read"], "def": "allow"},
  {"id": "github:pr_comments", "group": "GitHub", "connector": "github", "tool": "pr_comments", "name": "Post review comments", "line": "Post review findings on a pull request's lines", "tip": "Lets Coder post its review findings as comments on the lines of its pull request, when you ask for that.", "rules": ["pr_comments"], "def": "ask"},
  {"id": "github:reply_review", "group": "GitHub", "connector": "github", "tool": "reply_review", "name": "Reply to a review comment", "line": "Answer the review comment an auto-fix job was started for", "tip": "Lets Coder answer, in its thread on GitHub, the review comment that started an auto-fix job.", "rules": ["reply_review"], "def": "ask"},
  {"id": "github:auto_fix", "group": "GitHub", "connector": "github", "tool": "auto_fix", "name": "Auto-fix a pull request", "line": "Fix a pull request on its own", "tip": "Lets Coder fix its pull request by itself when a check fails or someone leaves a review comment. At most 3 tries in a row.", "rules": ["auto_fix"], "def": "ask"},
  {"id": "github:review", "group": "GitHub", "connector": "github", "tool": "review", "name": "Review a pull request", "line": "Review the branch's changes (code or security)", "tip": "Lets Coder read the changes on its branch to review them for bugs or security problems. It changes nothing.", "rules": ["review"], "def": "allow"},
  {"id": "github:pull", "group": "GitHub", "connector": "github", "tool": "pull", "name": "Pull from GitHub", "line": "Bring GitHub's newer commits into this copy", "tip": "Lets Coder fetch from GitHub and bring a branch's newer commits into the repository's copy on this computer. It never pushes.", "rules": ["pull"], "def": "ask"},
].map((r) => Object.freeze({ ...r, defText: DEF_WORDS[r.def], rules: Object.freeze(r.rules) })));
/** The old Tools page's GitHub rows, and the connector's rows each one's choice moves to. */
const OLD_GITHUB_ROWS = Object.freeze({ "push": ["github:push_branch"], "pull-request": ["github:pull_request"], "review-comments": ["github:pr_comments", "github:pr_read", "github:reply_review"], "auto-fix": ["github:auto_fix"] });
const GH_NAMES = new Set(GITHUB_CONNECTOR_TOOLS);

export const TOOL_CHOICE_VALUES = Object.freeze(["allow", "ask", "deny"]);
export const TOOL_CHOICE_GROUPS = Object.freeze(["Files", "Commands", "Web", "Helpers", "Scheduling", "Sharing", "Side copies", "Loading skills", "Plugins and connectors", "Connectors", "Plugins and skills", "Other"]);
/** Each row of the page: its id, group, name, short line, the "!" explanation, the rule names it stands for, and its default. */
export const TOOL_ROWS = Object.freeze([
  // (READ IS ALWAYS ALLOWED, the owner, 2026-12-09: its row is locked at Always allow, as reading never asks in Claude Code.
  // An old saved Ask or Never is ignored. Typed per-file rules, Read(.env), and the built-in protections still apply.)
  // (OUTSIDE THE WORKING FOLDERS A READ ASKS, the owner, 2026-12-14, as Claude Code's Manual and acceptEdits modes do:
  // "File-access tools marked No, including Read, Grep, and Glob, still prompt for paths outside the working directory and
  // additional directories". This row's allow rule is Coder's own default, so it never covers a path outside: coder-agent.mjs.
  // Whether it asks is the switch at the top of Settings, General, on unless turned off: the owner, 2026-12-14.)
  {"id": "read", "fixed": "allow", "group": "Files", "name": "Read", "line": "Read a file, picture, PDF or notebook", "tip": "Lets Coder open and look at a file in your folder, including pictures, PDFs and notebooks. It never changes anything. Always allowed inside your folders: a file you keep from Coder goes in a rule, like Read(.env), on the Permission rules page. A file outside your folders asks first, unless you turn that off in Settings, General.", "rules": ["Read"], "def": "allow", "note": "A file outside your folders asks first (Settings, General)."},
  {"id": "write", "group": "Files", "name": "Write", "line": "Create or replace a file", "tip": "Lets Coder create a new file, or replace a whole file with new content.", "rules": ["Write"], "def": "ask"},
  {"id": "edit", "group": "Files", "name": "Edit", "line": "Change part of a file", "tip": "Lets Coder change part of a file, like fixing one line, without rewriting the rest.", "rules": ["Edit"], "def": "ask"},
  {"id": "notebookedit", "group": "Files", "name": "NotebookEdit", "line": "Change a Jupyter notebook cell", "tip": "Lets Coder change a cell in a Jupyter notebook (.ipynb file).", "rules": ["NotebookEdit"], "def": "ask"},
  {"id": "grep", "group": "Files", "name": "Grep", "line": "Search inside files", "tip": "Lets Coder search for words or code inside your files.", "rules": ["Grep"], "def": "allow", "choices": ["ask", "allow"], "switch": "search"},
  {"id": "glob", "group": "Files", "name": "Glob", "line": "Find files by name", "tip": "Lets Coder find files by their name, like every file ending in .js.", "rules": ["Glob"], "def": "allow", "choices": ["ask", "allow"], "switch": "search"},
  {"id": "lsp", "group": "Files", "name": "LSP", "line": "Code navigation: definitions, references", "tip": "Lets Coder jump to where code is defined and find where it is used, like an editor does.", "rules": ["LSP"], "def": "allow"},
  {"id": "bash", "group": "Commands", "name": "Bash", "line": "Run a command", "tip": "Lets Coder run commands on your computer, like installing packages, running tests or building your app. With Ask, every command asks first, even one that only reads. If you switch on the sandbox's \"run without asking\", a command that runs inside the sandbox skips this.", "rules": ["Bash"], "def": "ask"},
  {"id": "powershell", "group": "Commands", "name": "PowerShell", "line": "Run a PowerShell command", "tip": "Lets Coder run PowerShell commands. On Windows it is on by itself. On a Mac or Linux computer it is off unless you turn it on.", "rules": ["PowerShell"], "def": "ask", "note": "Windows: on by itself (CODER_USE_POWERSHELL_TOOL=0 turns it off). Mac and Linux: Off unless CODER_USE_POWERSHELL_TOOL=1 is set on your computer: in its environment, or in the env block of your own settings file or the project's. Needs PowerShell 7 (pwsh) installed."},
  {"id": "monitor", "group": "Commands", "name": "Monitor", "line": "Watch a command's output", "tip": "Lets Coder watch a running command and react to what it prints, like a server's log.", "rules": ["Monitor"], "def": "ask", "note": "Its commands follow Bash's choice too."},
  {"id": "repl", "group": "Commands", "name": "REPL", "line": "Run code that makes several tool calls (Code Mode)", "tip": "Lets Coder run a piece of JavaScript that makes several tool calls in one step. Only when Code Mode is on (Settings). Each call the code makes is still checked by its own row here, so a command still asks if Bash is on Ask. With Ask, you approve each piece of code before it starts.", "rules": ["REPL"], "def": "allow", "note": "Only when Code Mode is on in Settings (or CODER_EXPERIMENTAL_CODE_MODE=1)."},
  {"id": "taskstop", "group": "Commands", "name": "TaskStop", "line": "Stop a running command or helper", "tip": "Lets Coder stop a command or helper that is still running.", "rules": ["TaskStop"], "def": "allow"},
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
  {"id": "browser", "group": "Web", "name": "Browser", "line": "Open pages, click, fill forms, run page scripts", "tip": "Lets Coder use a real browser: open pages, click, fill in forms, run page scripts and upload files.", "rules": ["tabs_context_mcp", "tabs_create_mcp", "navigate", "read_page", "computer", "form_input", "javascript_tool", "file_upload", "upload_image", "browser_batch", "preview_start"], "def": "ask", "note": "Only in chats where Coder's browser is on."},
  {"id": "browser-read", "group": "Web", "name": "Browser reading", "line": "Read a page's text, find things on it, see its console and network", "tip": "Lets Coder read what is on a page in its browser: its text, the parts that match some words, its console messages and its network requests. It never clicks or types.", "rules": ["find", "get_page_text", "read_console_messages", "read_network_requests"], "def": "allow"},
  {"id": "browser-plan", "group": "Web", "name": "Browser plan", "line": "Tell you the sites and steps before a browser task", "tip": "Lets Coder show you the sites it will visit and the steps it plans before a browser task. You approve the plan on its card.", "rules": ["update_plan", "request_access"], "def": "allow"},
  {"id": "browser-gif", "group": "Web", "name": "Browser recording", "line": "Record the browser as a GIF", "tip": "Lets Coder record what it does in its browser as an animated GIF and save it.", "rules": ["gif_creator"], "def": "ask"},
  {"id": "agent", "hidden": true, "fixed": "allow", "group": "Helpers", "name": "Agent", "line": "Start a helper AI", "tip": "Lets Coder start a helper AI for part of the job. Each helper uses more Grok (at most 3 at once, 10 per job).", "rules": ["Agent"], "def": "allow"},
  {"id": "workflow", "group": "Helpers", "name": "Workflow", "line": "Run several helpers from a script", "tip": "Lets Coder run several helpers from a script. Uses more Grok.", "rules": ["Workflow"], "def": "ask"},
  {"id": "sendmessage", "group": "Helpers", "name": "SendMessage", "line": "Message a helper or another of your chats", "tip": "Lets Coder send a follow-up to a helper it already started, or a message to another of your open chats on this computer. Never: your chats can't message each other.", "rules": ["SendMessage"], "def": "ask"},
  {"id": "listagents", "group": "Helpers", "name": "ListAgents", "line": "See the helpers and chats it can message", "tip": "Lets Coder list the helpers this job started and your other open chats on this computer, so it can send one a message. It never changes anything.", "rules": ["ListAgents", "list_agents"], "def": "allow"},
  // (READ, RENAME AND STOP ANOTHER CHAT, the owner, 2026-12-14: each its own row, Ask by default: a pop-up first.)
  {"id": "readchat", "group": "Helpers", "name": "Read another chat", "line": "Read another chat's recent messages", "tip": "Lets Coder read another of your open chats on this computer: its name, whether it is working, and its recent messages. It never changes anything there and doesn't wake it.", "rules": ["read_chat"], "def": "ask"},
  {"id": "renamepeerchat", "group": "Helpers", "name": "Rename another chat", "line": "Rename another of your chats", "tip": "Lets Coder change the name of another of your open chats on this computer, in the sidebar too.", "rules": ["rename_peer_chat"], "def": "ask"},
  {"id": "stopchat", "group": "Helpers", "name": "Stop another chat", "line": "Stop another chat's work", "tip": "Lets Coder stop what another of your open chats is doing, the same as pressing Stop there. That chat shows which chat stopped it.", "rules": ["stop_chat"], "def": "ask"},
  {"id": "croncreate", "group": "Scheduling", "name": "CronCreate", "line": "Run a prompt on a timer", "tip": "Lets Coder run a prompt in this chat on a timer, like every hour, or once at a set time, while the app is open. Each run uses Grok.", "rules": ["CronCreate"], "def": "ask"},
  {"id": "cronlist", "group": "Scheduling", "name": "CronList", "line": "See its timers", "tip": "Lets Coder list the prompts it has on a timer in this chat. It never changes anything.", "rules": ["CronList"], "def": "allow"},
  {"id": "crondelete", "group": "Scheduling", "name": "CronDelete", "line": "Cancel a timer", "tip": "Lets Coder cancel a prompt it put on a timer in this chat.", "rules": ["CronDelete"], "def": "allow"},
  {"id": "schedulewakeup", "group": "Scheduling", "name": "ScheduleWakeup", "line": "Come back later on its own", "tip": "Lets Coder come back to the chat by itself later during a /loop, for example to check on a long build, while the app is open.", "rules": ["ScheduleWakeup"], "def": "ask"},
  // (THE SCHEDULE PAGE'S TASKS FROM A CHAT, the owner's approved list, 2026-12-15: seeing them is allowed; making or changing
  // one asks first, as each run is a new chat that uses Grok.)
  {"id": "listscheduledtasks", "group": "Scheduling", "name": "List scheduled tasks", "line": "See your Schedule page's tasks", "tip": "Lets Coder see the scheduled tasks on your Schedule page: when each runs, whether it is paused, and its folder. It never changes anything.", "rules": ["list_scheduled_tasks"], "def": "allow"},
  {"id": "createscheduledtask", "group": "Scheduling", "name": "Create scheduled task", "line": "Add a task to your Schedule page", "tip": "Lets Coder add a task to your Schedule page that starts a new chat on a schedule, or once at a set time, while the app is open. Each run uses Grok.", "rules": ["create_scheduled_task"], "def": "ask"},
  {"id": "updatescheduledtask", "group": "Scheduling", "name": "Change scheduled task", "line": "Change, pause or resume a scheduled task", "tip": "Lets Coder change a task on your Schedule page (its instructions, schedule or folder), or pause and resume it. It can't delete one.", "rules": ["update_scheduled_task"], "def": "ask"},
  {"id": "remotetrigger", "hidden": true, "group": "Scheduling", "name": "RemoteTrigger", "line": "Scheduled tasks that start new chats", "tip": "Lets Coder set up scheduled tasks that start a new chat on their own.", "rules": ["RemoteTrigger"], "def": "ask"},
  {"id": "artifact", "group": "Sharing", "name": "Pages", "line": "Publish a page", "tip": "Lets Coder publish a page (HTML or Markdown) that you can open, and share with a link if you choose.", "rules": ["Artifact", "artifact"], "def": "ask"},
  {"id": "senduserfile", "hidden": true, "group": "Sharing", "name": "SendUserFile", "line": "Send you a file", "tip": "Lets Coder send you a file to see or download.", "rules": ["SendUserFile"], "def": "allow"},
  {"id": "pushnotification", "group": "Sharing", "name": "PushNotification", "line": "Send you a notification", "tip": "Lets Coder send you a notification on this computer, for example when a long job finishes.", "rules": ["PushNotification"], "def": "allow"},
  {"id": "page-comments", "group": "Sharing", "name": "Page comments", "line": "Read and answer comments on a page", "tip": "Lets Coder read the comments people leave on a page it published, and answer them.", "rules": ["ArtifactComments", "page_comments"], "def": "ask"},
  {"id": "page-data", "group": "Sharing", "name": "Page data", "line": "Read and change a page's shared data", "tip": "Lets Coder read and change the shared data a published page keeps, like a sign-up list.", "rules": ["ArtifactData", "page_data"], "def": "ask"},
  {"id": "enterworktree", "group": "Side copies", "name": "EnterWorktree", "line": "Make a side copy of the code", "tip": "Lets Coder make a side copy of the code on a new branch, so it can try something without touching the main copy.", "rules": ["EnterWorktree"], "def": "ask"},
  {"id": "exitworktree", "group": "Side copies", "name": "ExitWorktree", "line": "Leave or remove a side copy", "tip": "Lets Coder leave a side copy, keeping it or removing it. Removing asks first if work would be lost.", "rules": ["ExitWorktree"], "def": "ask"},
  {"id": "connector-tools", "hidden": true, "group": "Connectors", "name": "Connector tools", "line": "Your connected apps' tools", "tip": "Lets Coder use tools from apps you connected, like Notion or Linear.", "rules": ["mcp__*"], "def": "ask", "note": "Only when you have connectors in the chat."},
  {"id": "connector-files", "group": "Connectors", "name": "Connector files", "line": "List and read a connector's files", "tip": "Lets Coder list and read files your connected apps share.", "rules": ["ListMcpResourcesTool", "ReadMcpResourceTool", "ReadMcpResourceDirTool", "list_mcp_resources", "read_mcp_resource", "read_mcp_resource_dir"], "def": "allow", "note": "Only when a connector shares files."},
  {"id": "skill", "group": "Loading skills", "name": "Skill", "line": "The tool that loads a skill", "tip": "This is the tool Coder uses to load a skill, a recipe it follows for a kind of job, when a task matches or you type / and its name. The skills themselves are on the Skills page (Plugins, then Skills).", "rules": ["Skill"], "def": "allow"},
  {"id": "listskills", "group": "Loading skills", "name": "ListSkills", "line": "List your skills", "tip": "Lets Coder see which skills it can load. It never changes anything.", "rules": ["ListSkills", "list_skills"], "def": "allow"},
  {"id": "searchskills", "group": "Loading skills", "name": "SearchSkills", "line": "Search your skills", "tip": "Lets Coder search your skills by a word, to find one that fits the job. It never changes anything.", "rules": ["SearchSkills", "search_skills"], "def": "allow"},
  {"id": "suggestskills", "group": "Loading skills", "name": "SuggestSkills", "line": "Suggest skills you could add", "tip": "Lets Coder show you a card of skills you could add. Nothing is added unless you press Add.", "rules": ["SuggestSkills", "suggest_skills"], "def": "allow"},
  {"id": "listplugins", "group": "Plugins and connectors", "name": "ListPlugins", "line": "List your plugins", "tip": "Lets Coder see which plugins you have installed. It never changes anything.", "rules": ["ListPlugins", "list_plugins"], "def": "allow"},
  {"id": "searchplugins", "group": "Plugins and connectors", "name": "SearchPlugins", "line": "Search the plugin catalog", "tip": "Lets Coder search the plugin catalog by a word. It never installs anything.", "rules": ["SearchPlugins", "search_plugins"], "def": "allow"},
  {"id": "rolepicker", "group": "Plugins and connectors", "name": "Role picker", "line": "Ask your role to suggest a plugin", "tip": "Lets Coder show a row of roles to pick from, to suggest a plugin that fits. Nothing is installed unless you choose.", "rules": ["ShowOnboardingRolePicker", "show_onboarding_role_picker"], "def": "allow"},
  {"id": "suggestconnectors", "group": "Plugins and connectors", "name": "Suggest connectors", "line": "Suggest apps to connect", "tip": "Lets Coder show you a card of apps you could connect, like Notion or Linear. Nothing is connected unless you choose.", "rules": ["suggest_connectors"], "def": "allow"},
  {"id": "install-plugin", "hidden": true, "group": "Plugins and skills", "name": "Install plugin", "line": "Install a plugin or marketplace", "tip": "Lets Coder install a plugin or add a marketplace.", "rules": ["suggest_plugin_install"], "def": "ask"},
  {"id": "save-skill", "hidden": true, "group": "Plugins and skills", "name": "Save skill", "line": "Save a proposed skill", "tip": "Lets Coder save a new skill it wrote for you.", "rules": ["propose_skills"], "def": "ask"},
  {"id": "askuserquestion", "hidden": true, "fixed": "allow", "group": "Other", "name": "AskUserQuestion", "line": "Ask you a question", "tip": "Lets Coder ask you a multiple-choice question when it needs your choice.", "rules": ["AskUserQuestion"], "def": "allow"},
  {"id": "task-list", "group": "Other", "name": "Task list", "line": "Keep a checklist", "tip": "Lets Coder keep a checklist of the steps it is working through.", "rules": ["TodoWrite", "TaskCreate", "TaskGet", "TaskList", "TaskUpdate"], "def": "allow"},
  {"id": "plan-mode", "group": "Other", "name": "Plan mode", "line": "Make a plan before changing things", "tip": "Lets Coder make a plan for you to approve before it changes anything.", "rules": ["EnterPlanMode", "ExitPlanMode"], "def": "allow"},
  {"id": "reportfindings", "group": "Other", "name": "ReportFindings", "line": "Show code review findings", "tip": "Lets Coder show code review findings as a list card.", "rules": ["ReportFindings"], "def": "allow"},
  {"id": "sendfeedback", "group": "Other", "name": "SendFeedback", "line": "Draft feedback for you", "tip": "Lets Coder draft feedback about Coder for you to review. Nothing is sent unless you press Send.", "rules": ["SendFeedback"], "def": "allow"},
  {"id": "renamechat", "group": "Other", "name": "Rename chat", "line": "Rename this chat", "tip": "Lets Coder change this chat's name in the sidebar, when you ask it to.", "rules": ["rename_chat"], "def": "ask"},
  {"id": "undo", "hidden": true, "group": "Other", "name": "Undo", "line": "Undo the last job's changes", "tip": "Lets Coder undo the file changes from its last job.", "rules": ["undo_last_job"], "def": "ask"},
].map((r) => Object.freeze({ ...r, defText: DEF_WORDS[r.def], rules: Object.freeze(r.rules) })));
/**
 * THE TOOLS PAGE SHOWS ONLY TOOLS (the owner, 2026-11-29): rows that are not one of the agent's tools (connectors, plugins,
 * saving a skill, projects) are `hidden`: not sent to the page, but they keep their saved or starting value
 * and are applied exactly as before. The GitHub connector's rows were never on this page (Connectors page: GitHub).
 */
// (CRONCREATE AND SCHEDULEWAKEUP ARE SHOWN AGAIN SINCE 2026-12-07: a local chat has them, session-scoped, as Claude Code's;
// CronCreate and ScheduleWakeup start at Ask, as each run is a Grok call (CLAUDE.md: no paid run without the owner's word;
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
export const SHOWN_TOOL_GROUPS = Object.freeze(TOOL_CHOICE_GROUPS.filter((g) => SHOWN_TOOL_ROWS.some((r) => r.group === g)));
/** Every row with a choice: the Tools page's and the GitHub connector's. */
export const ALL_ROWS = Object.freeze([...TOOL_ROWS, ...GITHUB_ROWS]);
const BY_ID = new Map(ALL_ROWS.map((r) => [r.id, r]));
/** Shell tools whose Ask the machine checks itself, for every command (read-only ones too). */
const SHELL_ASK = new Set(["Bash", "PowerShell"]);

/**
 * THE GLOB AND GREP SWITCH (the owner, 2026-12-08): one on/off switch, shown on both rows, kept as `search: "on" | "off"`.
 * Off: the chat has neither tool, and Coder searches with a terminal command. On: they are offered, and each row is Ask or
 * Always allow (off is the "never"). Not saved: on for a Windows computer, off on a Mac or Linux one, as Claude Code's
 * defaults. Replaces the 2026-12-08 rule that an allow rule naming Glob or Grep brought them back.
 */
export const SEARCH_SWITCH = "search";
export const SEARCH_SWITCH_VALUES = Object.freeze(["on", "off"]);
/** The switch for a chat: the saved value, else on for Windows ("win32"), off elsewhere. */
export const searchSwitchOn = (saved, platform) => (saved === "on" ? true : saved === "off" ? false : String(platform || "") === "win32");
/** Every row's starting value, by id. */
export const startingChoices = () => Object.fromEntries(ALL_ROWS.map((r) => [r.id, r.def]));
/** The owner's stored choices, cleaned: only known rows and the three values. */
export function cleanToolChoices(x) {
  const out = {};
  if (!x || typeof x !== "object" || Array.isArray(x)) return out;
  // (A row with its own `choices` (Agent: Ask or Always allow only, the owner 2026-12-07) reads any other saved value as Ask.)
  for (const [k, v] of Object.entries(x)) if (BY_ID.has(k) && TOOL_CHOICE_VALUES.includes(v)) out[k] = BY_ID.get(k).fixed ? BY_ID.get(k).fixed : BY_ID.get(k).choices && !BY_ID.get(k).choices.includes(v) ? "ask" : v;
  if (SEARCH_SWITCH_VALUES.includes(x[SEARCH_SWITCH])) out[SEARCH_SWITCH] = x[SEARCH_SWITCH];
  // (A choice saved on the old Tools page's GitHub rows moves to the GitHub connector's rows, unless one is set there.)
  for (const [k, ids] of Object.entries(OLD_GITHUB_ROWS)) if (TOOL_CHOICE_VALUES.includes(x[k])) for (const id of ids) if (!out[id]) out[id] = x[k];
  return out;
}
/** One change: { id, value } where value is allow | ask | deny, or "default" to forget the choice. */
export function changeToolChoice(now, id, value) {
  if (id === SEARCH_SWITCH) {
    if (value !== "default" && !SEARCH_SWITCH_VALUES.includes(value)) return { error: "The Glob and Grep switch is on or off." };
    const out = cleanToolChoices(now);
    if (value === "default") delete out[id]; else out[id] = value;
    return { choices: out };
  }
  if (Object.hasOwn(OLD_GITHUB_ROWS, id)) return { error: "GitHub's tools moved to the Connectors page: GitHub." };
  if (!BY_ID.has(id)) return { error: "Coder has no tool “" + String(id).slice(0, 60) + "” on its Permissions page." };
  if (value !== "default" && !TOOL_CHOICE_VALUES.includes(value)) return { error: "A choice is Ask, Always allow, Never or Reset to default." };
  if (BY_ID.get(id).fixed) return { error: BY_ID.get(id).name + " is always allowed." };
  const only = BY_ID.get(id).choices;
  if (only && value !== "default" && !only.includes(value)) return { error: BY_ID.get(id).name + " can only be Ask or Always allow." };
  const out = cleanToolChoices(now);
  if (value === "default") delete out[id]; else out[id] = value;
  return { choices: out };
}

const arr = (x) => (Array.isArray(x) ? x.filter((y) => typeof y === "string") : []);
/** A rule on one site: WebFetch(domain:<host or pattern>). */
const SITE_RULE = /^WebFetch\(\s*domain:[^()]+\)$/;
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
  const x = parseRule(t);
  if (!x) return false;
  if (x.tool === n) return true;
  if (x.mcp && n.startsWith(x.tool + "__")) return true;
  if (x.glob) { try { return new RegExp("^" + x.tool.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(n); } catch { return false; } }
  return false;
}

/**
 * The rules with the owner's tool choices added (see the top of this file). `rules`: the owner's and the repository's,
 * merged (server.mjs withRepoRules). `choices`: cleaned or not. Returns the rules unchanged when nothing is chosen, else a
 * copy with `toolChoices: { allow, ask, deny, aside }`: the names the machine checks itself, and the rows set aside.
 */
export function applyToolChoices(rules, choices, { starting = false } = {}) {
  const r = rules && typeof rules === "object" ? rules : null;
  if (r && r.toolChoices) return r;
  const c = { ...(starting ? startingChoices() : {}), ...cleanToolChoices(choices) };
  if (!Object.keys(c).length) return r;
  const base = { allow: arr(r && r.allow), ask: arr(r && r.ask), deny: arr(r && r.deny) };
  const all = [...base.allow, ...base.ask, ...base.deny];
  const add = { allow: [], ask: [], deny: [] };
  const tc = { allow: [], ask: [], deny: [], aside: [] };
  for (const row of ALL_ROWS) {
    const v = c[row.id];
    if (!v) continue;
    // (A PER-SITE ROW, WebFetch, 2026-12-14: a rule on one site, WebFetch(domain:example.com), is what its own card saves,
    // so it does not set the row aside: Never still refuses every site and Always allow still opens every site, with the
    // owner's site rules on top, deny first. A rule on the whole tool, or on one of its inputs, sets it aside as before.)
    // (A PER-FOLDER ROW, WebSearch, 2026-12-14: the same for the plain WebSearch rule its card saves for a folder.)
    if (row.rules.some((n) => all.some((x) => names(x, n) && !ownRuleOf(row, x)))) { tc.aside.push(row.id); continue; }
    // (Its Ask adds no rule: Claude Code's default then decides, fetchDecision: a card for each new site; searchDecision: a
    // card for each search until "Always in this folder".)
    if ((row.perSite || row.perFolder) && v === "ask") continue;
    for (const n of row.rules) {
      const ruled = n !== "mcp__*" && !GH_NAMES.has(n) && !!parseRule(n) && !(v === "ask" && SHELL_ASK.has(n));
      if (ruled) { if (!add[v].includes(n)) add[v].push(n); } else if (!tc[v].includes(n)) tc[v].push(n);
    }
  }
  // (`ruled`: the rule names this page added, so a file tool's row decides for that tool alone: Edit's Ask does not make
  // Write ask, as a written Edit rule would. 2026-11-28.)
  tc.ruled = [...new Set([...add.allow, ...add.ask, ...add.deny])];
  // (The Glob and Grep switch, when the owner set it; the machine reads it with searchSwitchOn and the chat's platform.)
  if (c[SEARCH_SWITCH]) tc.search = c[SEARCH_SWITCH];
  return { ...(r || {}), allow: [...base.allow, ...add.allow], ask: [...base.ask, ...add.ask], deny: [...base.deny, ...add.deny], toolChoices: tc };
}
/** The machine's view of a rules object's tool choices: sets of names it checks itself. */
export function toolChoiceSets(rules) {
  const t = rules && typeof rules === "object" && rules.toolChoices && typeof rules.toolChoices === "object" ? rules.toolChoices : {};
  return { allow: new Set(arr(t.allow)), ask: new Set(arr(t.ask)), deny: new Set(arr(t.deny)) };
}
/** The card's line for a call the Tools page asks about. */
export { toolChoiceAskWhy, toolChoiceDenied } from "./coder-perms.mjs";
