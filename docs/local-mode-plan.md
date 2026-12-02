# Local mode: a Coder chat on your own computer

Started 2026-11-30. The owner chose **Option A**: a Cloud | Local pill switch above "New chat: pick a repository"
(`docs/screens/local-opt-A.png`). Phase 1 (the screens and the desktop app's folder picking) is built. Phase 2 (running
Coder in the folder) is built too, the same day ("Phase 2 as built"), and needs a new desktop build to try.

## What we copy from Claude Code

From Claude Code's desktop docs (code.claude.com/docs/en/desktop, read 2026-11-30):

- "**Local:** runs on your machine with direct access to your files"; "**Cloud:** runs on Anthropic-managed
  infrastructure by default. Sessions continue even if you close the app."
- "**Environment**: use the environment selector, the first control in the row, to choose where Claude runs." The
  picker groups the options under **Local** and **Cloud**.
- "**Project folder**: click the project folder control, next to the environment selector, to choose the folder Claude
  works in." A cloud session selects "repositories instead of a folder".
- Permission modes are the same list in both (Manual, Accept edits, Plan, Auto). "Cloud sessions support Accept edits,
  Plan, and Auto."
- Downloads: a macOS "Universal build for Intel and Apple Silicon" and Windows x64 (with a separate ARM64 installer).

From the permissions docs (code.claude.com/docs/en/permissions, "Project allow rules and workspace trust"):

- A project's `permissions.allow` rules and extra directories apply "only after you accept the workspace trust dialog
  for that folder". The dialog lists what the folder would grant.
- Trust is kept for the repository root (or, outside a repository, the folder you started in and the folders under it).
- "When you start in your home directory, Claude Code holds the trust for the current session only and doesn't write it
  to disk."
- The VS Code extension's dialog is titled "Trust this folder in Claude Code?" and appears before a session starts.

Where Coder differs: Claude Code's local sessions run the whole agent on the computer and call the model from there with
the user's own sign-in. Coder can't do that, because the Grok key is Coder's and must stay on the server. So in Coder,
**the loop and the tools run on the computer, and the model calls go through Coder's Worker** (below).

## How a local chat runs (phase 2; the sketch, see "Phase 2 as built" for what changed)

```
 gofarther.dev page (in the desktop app)
      │  preload bridge (window.gofartherDesktop.local) — IPC, only gofarther.dev's own pages
      ▼
 desktop app main process ──spawns──▶ local runner (Node, Coder's container code: server.mjs + coder-agent.mjs)
                                          │ cwd = the trusted folder
                                          │ bash, file tools, git — on this computer
                                          ▼
                              POST https://gofarther.dev/api/coder/model  (signed-in user's token)
                                          ▼
                              Coder's Worker ──▶ api.x.ai (Grok key stays here)
```

1. **The runner.** The desktop app ships the same agent code as `coder/container/` (one copy of the code, bundled at
   build time) and starts it as a child process with Electron's own Node (`ELECTRON_RUN_AS_NODE`), working directory =
   the folder. One runner per open local chat. It is reached only over the child process's IPC channel; no socket, no TCP
   port is opened.
2. **The model.** `coder-model.mjs` gains one switch: instead of calling `api.x.ai` with `XAI_API_KEY`, it posts the same
   request to a new Worker route, `/api/coder/model`, with the user's sign-in token. The Worker checks `CODER_USERS`,
   applies the same model gate and spending limits as cloud chats, adds the key and streams the answer back. The key is
   never sent to the computer.
3. **The page.** It talks to the runner through the bridge (`local.turn`, `local.events`, `local.stop`), not through
   the cloud machine. The chat's record (title, messages, events) is still saved in Coder's bucket as today, marked `where: "local"`,
   with the computer's name and the folder path, so it shows in Recents on every device. It can only be continued on the
   computer that has the folder (other devices show it read-only, "Open on Ana's MacBook to continue").
4. **Git.** The folder is the user's own checkout. Coder works in it as Claude Code does locally: no new branch is made
   unless asked, no push unless asked, and the user's own git credentials are used by git itself (Coder never reads
   them). Create PR stays a cloud feature for now.
5. **What stays cloud-only at first:** Gloopy's browser, the sealed room, the admin sandbox, scheduled tasks and
   background helpers that should keep going after the app closes ("Sessions continue even if you close the app" is the
   cloud's promise, not Local's).

## Phase 2 as built (2026-11-30)

What changed from the sketch above, in the order of the request:

1. **The model route.** `/api/coder/model` now has a second door for local chats (`src/coder-local.mjs`,
   `handleLocalModel`), chosen when the call carries `X-Coder-Desktop`. It checks, in order: no `Origin` header, the
   person's sign-in (Supabase token and the Worker's proof, the same `authUser` as every page call), `CODER_USERS`, the
   desktop credential (below), that `X-Coder-Local-Chat` names a chat of this account marked `where: "local"`, Coder's
   own models only, and a daily number of local AI calls (`CODER_LOCAL_CALLS_DAY`, default 1,500 per person; 429 after).
   Then the Worker adds the Grok key and passes on only xAI's answer. The cloud door (the job's pass) is unchanged.
   There is no money cap in Coder today beyond the model gate and these counts; the daily count is the local limit.
2. **The runner.** `coder/container/coder-local.mjs`. The same agent (`server.mjs`'s `createApp`), given one folder
   (`localDir`, the folder's real path; `root` is its parent) and the switches in `LOCAL_OFF`: no sealed room, no admin
   sandbox, no saved disk copies, no Coder git (clone, commit, push with Coder's GitHub App), no connectors, no checker
   model, no live saving to the Worker. Each turn is forced to `noRepo`, no secrets, no other repositories. Changed from
   the sketch: **there is no pipe or socket at all**. The app starts it with `child_process.spawn(..., stdio: [..., "ipc"])`
   and every request is a message on that channel, handed to the agent's handler inside the process (`callIn`). Only
   `/turn`, `/state`, `/stop`, `/answer`, `/mode`, `/queue`, `/unqueue`, `/rules` and `/go` are passed on.
   - Packaged with the app: `electron-builder` `extraResources` copies `coder/container` (less the Dockerfile and the
     sandbox script) to `resources/coder-agent/`.
   - Shell: bash on Mac and Linux. On Windows, Git Bash's folder goes first on PATH when `Git\bin\bash.exe` is found under
     Program Files or `%LOCALAPPDATA%\Programs`; otherwise the turn asks for the PowerShell tool (see "What doesn't yet").
3. **Chats.** `POST /projects { where: "local", folder, computer, computerId }` makes the record (no GitHub needed), in
   Manual (`mode: "default"`). Recents list it with its computer. After each turn the page saves the turn's steps and the
   conversation with `POST /projects/<id>/local-save` (the same `events.json` and `messages.json` as a cloud chat). A local
   chat answers only `GET`, `local-save`, `local-setup` (the Tools page choices and the permission rules for the turn),
   share, archive, rename and delete; everything else says "This chat lives on <computer>. Open it in the desktop app
   there to continue." (409). The page shows that line in place of the message box on any other device or browser.
4. **Permissions.** Manual first; the Tools page choices and permission rules come from `local-setup` each turn, and the
   agent applies them as in the cloud. Git and `gh` are whatever the person has on the computer, with their own
   credentials; Coder's GitHub App tokens are never sent (the runner's turns carry no `github`, no egress pass).
5. **Stop.** The page asks the turn to stop, then the app ends the runner's whole process tree: the runner is started in
   its own process group on Mac and Linux (`detached`) and killed with `process.kill(-pid)`; on Windows `taskkill /T /F`.
   Closing the app ends every runner.

### Local mode works only from the desktop app (owner rule, 2026-11-30)

How each part is enforced:

1. **Nothing listens on the network.** The runner opens no port and no socket; it is reached only over the child
   process's IPC channel. Tested: `desktop/test/local.test.mjs` LD6 checks `local.js` and `coder-local.mjs` have no
   `listen(`, `createServer`, `node:net` or WebSocket server; LD3 drives a runner only over IPC.
2. **The bridge exists only in the desktop app, for gofarther.dev's own top frame.** Every `local:*` IPC handler goes
   through `allowed()`, which uses `fromAppFrame` (`links.js`): the sender must be the app window's own `webContents`, the
   sending frame must be that window's main frame, its URL https on gofarther.dev (or its test copies), and not a person's
   page (`/page/...`). The window keeps `contextIsolation`, `sandbox`, no `nodeIntegration`, never
   `nodeIntegrationInSubFrames`, and the preload exposes the bridge only when `process.isMainFrame`. Tested: LD5, LD6.
3. **The server refuses local model calls that don't come from the desktop app.** At sign-in the app's **main process**
   asks `POST /api/coder/desktop/register` with the person's token and proof, `X-Coder-Desktop-App: 1` and its install id.
   The route refuses any request with an `Origin` header (browsers add one to every POST a page makes, and a page can't
   remove it), so no web page, gofarther.dev's own included, can get a credential. The credential is
   `<install>.<HMAC(CODER_TOKEN_KEY, "desktop:" + account + ":" + install)>`, and the install is recorded on the account
   (at most 10; taking one off the list ends it). The main process keeps it in memory only, gives the page just
   `{ ok, computerId }`, and passes it to the runner on its IPC channel. `/api/coder/model` for a local chat needs both
   the user's token and this credential, and also refuses an `Origin`. Tested: `coder/test/local-mode-1130b.test.mjs`
   LM1, LM2; `desktop/test/local.test.mjs` LD2.
   - **What this does not stop:** a program on the person's own computer that holds their token (not a web page) can
     send the same register request a desktop app sends; there is no app attestation on Mac or Windows we can rely on
     here. It can only spend that same person's daily local calls, on their own chats, and only for accounts in
     `CODER_USERS`.
4. **In a plain browser** Local is greyed out with "Open the desktop app to use Local", and a local chat shows its
   messages with "This chat lives on <computer>…" in place of the message box. Tested in Chromium:
   `coder/test/local-mode-1130c.test.mjs`.

### Fixes of 2026-12-03 (the first try in the desktop app)

1. The trusted folder itself is the project folder (`server.mjs` `markLocalDir`, `localDirProblem`): the cloud's check of
   the parent (`/work`) no longer applies, so `/tmp/x` works. What stays (real folder, not a link) is also checked by the
   desktop app when the folder is picked (`folders.js` `problem`, `local:inspect`), shown in the trust dialog.
2. A failed first message stays in the chat with its error and is saved with `local-save` (title, turn 1), so it is listed.
3. Removing a local chat calls the bridge's `stop`.
4. `call()` sends nothing about a local chat except its record, `local-save`, `local-setup`, share, archive and rename.
5. Environment, See changes, + Repository, the environment chips and the Browser button are hidden; local wording in the
   empty chat, the Remove box and shell mode.
6. The pill says Manual on a local chat; each turn is sent in `chatMode()` (Manual, or Plan).
7. A new local chat is in the page's list at once and in Recents from its first message.
8. The trust dialog lists the folder's `.claude/settings.json` and `settings.local.json` allow rules, extra directories,
   starting mode and hooks.
9. Slash commands: page ones run on the page; /init, /review, /security-review, /doctor, /team-onboarding are made into their
   turn by the Worker (`local-setup?slash=`) and run locally; cloud-only ones say so; unknown ones say "Unknown command".

### Local like local (2026-12-03)

A local chat had been run like a cloud chat on the person's computer. It now follows Claude Code's local sessions (desktop,
settings, permissions, hooks, sandboxing docs). Tested in `coder/test/local-like-local-1203.test.mjs`.

1. **Commands start from the person's own environment.** The runner reads the person's login shell's variables once at its
   start (`$SHELL -l -i -c 'env -0'`, 5 s at most; none on Windows, where "Desktop doesn't read PowerShell profiles") over
   the app's own, adds `env` from `~/.claude/settings.json` only for names not already set ("ignores the value if that
   variable is already in the environment"), and sets the real `HOME` and `SHELL` (`coder-local.mjs` `localUserEnv`). Every
   command starts from that (`server.mjs` `setLocalEnv`, `commandBase`), not from the cloud presets (`cleanEnv`: no `/opt`
   PATH, no "proxy-injected" AWS and gcloud logins, no ssh-to-https git rewrite, no `GIT_TERMINAL_PROMPT=0`, no
   `IS_SANDBOX`, no `TERM=linux`). `CLAUDE_CODE_REMOTE` and `CLAUDE_CODE_REMOTE_SESSION_ID` are left out, in hooks too.
   Never in it: `CODER_CONTROL_KEY`, `XAI_API_KEY`, `ELECTRON_RUN_AS_NODE`, `CODER_LOCAL_RUNNER`. `CODER_LOCAL=1` is set (Coder's
   own mark). With the real home, the startup-file snapshot (aliases, functions, options of `~/.zshrc` or `~/.bashrc`) and
   the env files are back on: the chat's hook env file (`CLAUDE_ENV_FILE` for SessionStart and the rest), and
   `CODER_ENV_FILE` (else `CLAUDE_ENV_FILE`) from the person's environment. The default shell is their `$SHELL` when it is
   bash or zsh.
2. **No network gate.** A local chat has "no network limit unless sandboxing is on": no gate, no firewall, no proxy started
   early, and no NETWORK line for Coder. Nothing listens.
3. **Coder's instructions.** "You are working on the owner's own Mac / Windows computer / Linux computer", a THIS COMPUTER
   line, an `<env>` block as Claude Code's (working directory, git repo or not, platform, shell, OS version), and git as the
   person's ("Only create a commit when the owner asks you to; never push unless they ask"). Out: the Linux machine, the
   GitHub connector, "your changes are committed and pushed for you", pull requests, API keys and the cloud environment
   lines, and the scheduled task's NO REPOSITORY note (`coder-agent.mjs` `localSystem`).
4. **The real home.** `~/.claude/settings.json` (permission rules, `additionalDirectories`, hooks, `disableAllHooks`, `env`),
   `~/.claude/CLAUDE.md` and `~/.claude/rules/*.md` (as the personal instructions and rules, read again each turn, never
   written), personal skills in `~/.claude/skills` and `~/.claude/commands` (ahead of the project's, "personal > project"),
   user agents in `~/.claude/agents` (after the project's, which "take precedence"), and `@~/` imports in any instruction
   file. The chat's memory, plans, scratch records and background output live in `~/.coder/projects/<project>/` (Coder's
   name for `~/.claude/projects/<project>/`, `<project>` the folder's path with every other character a `-`), memory in
   its `memory/` folder shared by every chat in that folder; no longer a temporary folder lost on restart.
5. **No forced "no repository".** A local turn is sent `noRepo: false`; the runner's `local` flag turns off only the
   cloud-only tools (pull requests, push to the chat's branch, auto-fix, undo of a pushed job, the cloud environment's
   tools), so `enter_worktree` and `exit_worktree` work in the person's own git checkout, by git itself (not Coder's root
   service). Coder never commits or pushes at the end of a local turn.
6. **Modes.** A local chat has the mode menu (Manual, Accept edits, Plan, Auto), its pill showing the mode the turn really
   goes in, remembered per folder (Plan only for the chat). **Bypass permissions** appears once Settings → "Allow bypass
   permissions mode" is on (desktop app only, kept on that computer), asks for its own confirmation each time it is picked,
   and is refused when `~/.claude/settings.json` sets `permissions.disableBypassPermissionsMode: "disable"` (then the turn
   goes in Manual, never Auto). In Bypass, a tool's card is answered Yes without showing; deny rules still refuse, and a
   plan's approval, a question, a card an explicit ask rule made, a dangerous removal's timed card and exit_worktree's
   keep-or-remove choice still wait for the person. Auto has no background checker in a local chat (Coder's checker model is
   cloud-only), so it runs what the Tools page and rules don't ask or refuse.
7. **MCP: not done yet.** Loading `.mcp.json` and `~/.claude.json` servers would mean starting stdio programs and remote
   connections from the runner, with the first-use approval; Coder's connectors today are only the Worker's remote ones.
   Left for its own change.

### What doesn't yet

- Windows without Git Bash: the PowerShell tool's paths in the agent are Linux paths (`PWSH_PATHS`), so it isn't found
  there yet; commands will fail with bash missing. Install Git for Windows for now.
- No retries when the connection drops mid-reply beyond the model call's own retries.
- See changes, /compact, /clear, /context, /memory, /rewind, /loop and the other cloud-machine commands aren't in local chats yet.

## How Claude Code does it

Read 2026-11-30 from code.claude.com/docs (desktop, security, VS Code's IDE server).

| | Claude Code | Coder local mode | Why |
|---|---|---|---|
| Where it runs | "**Local**: runs on your machine with direct access to your files" (desktop) | The same: the agent and its tools run in the folder | Match |
| Model calls | The local process calls the model with your own sign-in | Through Coder's Worker, which adds the Grok key | Deliberate: the key is Coder's and must stay on the server |
| How the UI reaches it | VS Code: "a local MCP server … binds to `127.0.0.1` on a random port", "unencrypted `ws://`", "a fresh random auth token … written to a lock file at `~/.claude/ide/<port>.lock`" with "`0600` permissions in a `0700` directory" | No port, no lock file: the child process's IPC channel only | Safer and simpler for us (owner rule): nothing for another local program to connect to, no token on disk |
| Web and phone | Remote Control: "the web interface connects to a Claude Code process running on your local machine", with "multiple short-lived, narrowly scoped credentials" | A local chat is read-only away from its computer | Deliberate (owner rule): local mode only from the desktop app. We copied the idea of narrow credentials: the user's short-lived token, plus one credential per install, plus the chat named on each call |
| Trust | "the workspace trust dialog when you start it in a folder you haven't trusted"; in the home directory "trust acceptance is held for the current session only and is not written to disk" | Trust dialog before first use; the home folder is never trusted | Match (stricter on the home folder) |
| Default mode | Desktop: "**Manual** … Claude asks before editing files or running commands"; "Manual mode: Claude Code starts with read-only permissions" | Local chats start in Manual | Match |
| Folder boundary | "In Manual mode, Claude Code asks you before its file tools read or write outside the folder where it was started … a Bash command you approve can still write anywhere your user account can" | The agent's own folder checks, with the folder as the project folder | Match, same caveat for bash |
| Sandbox | "Sandboxed Bash tool … filesystem and network isolation. Configure with `/sandbox`" | No OS sandbox locally yet (the admin sandbox needs a chat disk of its own, which the cloud machines no longer have) | Gap: a later phase could use the same OS sandboxes |
| Credentials | "API keys and tokens are stored in the macOS Keychain"; cloud: "GitHub credentials … never enter the session VM" | Nothing secret on disk; Coder's GitHub tokens never sent to the computer; git uses the person's own setup | Match in spirit; we keep even less |
| Cloud vs local | "Cloud … Sessions continue even if you close the app" | Same split: closing the app ends local runners | Match |

## Security

- **Trust dialog.** The first time a folder is used, "Trust this folder?" with its full path, Cancel / Trust folder
  (built in phase 1). Trust is stored in the desktop app (`local-folders.json` in the app's data folder), keyed by the
  exact path. Only folders chosen in the system's own folder dialog can be trusted; the page can't invent a path. The
  home folder itself is never trusted for good (Claude Code keeps that for one session only). In phase 2, before the
  first message the dialog will also list what the folder's `.claude/settings.json` would allow, as Claude Code does,
  and those rules apply only after trust.
- **Permissions.** The same modes and rules as cloud chats (Manual, Accept edits, Plan, Auto). The default for Local is
  **Manual**, because the commands now touch the user's real files. File tools refuse paths outside the folder unless
  added; bash runs as the user, so Manual asks before each command that isn't read-only.
- **No secrets on the computer.** The Grok key, GitHub App keys, encrypted tokens and environment secrets stay on the
  Worker. The runner holds only the user's short-lived sign-in token, in memory. Cloud environment secrets are not sent
  to Local chats.
- **The bridge.** Every IPC call is answered only for gofarther.dev's own pages (`allowed()` in `main.js`, as the
  route and security-key calls already are); the window stays `contextIsolation`, `sandbox`, no `nodeIntegration`.
- **Updates.** The runner's code comes only from the signed desktop app build, never downloaded at run time.

## What works offline

- Phase 1: nothing new; the page itself needs gofarther.dev (the app shows its "No internet" page).
- Phase 2: the runner and its tools work offline, but **every model call needs the Worker**, so a Local chat needs the
  internet to think. If the connection drops mid-reply, the runner keeps the step it is on, says "Waiting for the
  connection…", and retries (like Claude Code's desktop retrying a message "once it is connected"). Already-loaded chats
  can still be read. No offline model is planned.

## Mac and Windows

- Mac: universal build (Intel and Apple Silicon), as today. The shell is the user's login shell (zsh). macOS asks
  separately for Desktop, Documents and Downloads; the app explains this if a command gets "Operation not permitted".
- Windows: x64 build, as today. Commands run in Git Bash when it is installed (Coder's bash tool expects bash), else
  PowerShell with a note; paths are shown as `C:\Users\…`. WSL is a later option (Claude Code has a WSL environment).
- Folder dialog: Electron's `dialog.showOpenDialog` with `openDirectory` works on both (built in phase 1).
- Linux and the phone app: Local is not offered.

## What the web page shows outside the desktop app

Local is shown in the switch but greyed out, with "Open the desktop app to use Local" under it (built in phase 1). In
phase 2, a Local chat opened from the web or the phone shows its messages read-only with the same hint.

## Phases

1. **Done (2026-11-30):** the switch on New chat only; the folder list (recent folders, "Choose a folder to work in…",
   "Connected: <computer> · desktop app open"); the trust dialog; the locked ☁ Cloud / 🖥 Local chip in a chat's
   header; detection through the preload bridge; the native folder dialog; recent folders remembered in the app. A
   Local chat can't start yet: the button reads "Local chats are coming next".
2. **Built (2026-11-30, "Phase 2 as built"):** the `/api/coder/model` route; the runner in the desktop app; the bridge's turn/events/stop; chats marked
   `where: "local"`; Manual as Local's default; the `.claude/settings.json` lines in the trust dialog.
3. **Later:** Windows shell choices, WSL, continuing a Local chat's work in the cloud.
