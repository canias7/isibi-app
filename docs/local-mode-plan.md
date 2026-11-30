# Local mode: a Coder chat on your own computer

Started 2026-11-30. The owner chose **Option A**: a Cloud | Local pill switch above "New chat: pick a repository"
(`docs/screens/local-opt-A.png`). Phase 1 (the screens and the desktop app's folder picking) is built. Phase 2 (running
Coder in the folder) is below and is not built yet.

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

## How a local chat will run (phase 2)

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
   the folder. One runner per open local chat. It listens only on a local pipe/socket that the main process owns; no TCP
   port is opened.
2. **The model.** `coder-model.mjs` gains one switch: instead of calling `api.x.ai` with `XAI_API_KEY`, it posts the same
   request to a new Worker route, `/api/coder/model`, with the user's sign-in token. The Worker checks `CODER_USERS`,
   applies the same model gate and spending limits as cloud chats, adds the key and streams the answer back. The key is
   never sent to the computer.
3. **The page.** It talks to the runner through the bridge (`local.turn`, `local.events`, `local.stop`), not through
   Fly. The chat's record (title, messages, events) is still saved in Coder's bucket as today, marked `where: "local"`,
   with the computer's name and the folder path, so it shows in Recents on every device. It can only be continued on the
   computer that has the folder (other devices show it read-only, "Open on Ana's MacBook to continue").
4. **Git.** The folder is the user's own checkout. Coder works in it as Claude Code does locally: no new branch is made
   unless asked, no push unless asked, and the user's own git credentials are used by git itself (Coder never reads
   them). Create PR stays a cloud feature for now.
5. **What stays cloud-only at first:** Gloopy's browser, the sealed room, the admin sandbox, scheduled tasks and
   background helpers that should keep going after the app closes ("Sessions continue even if you close the app" is the
   cloud's promise, not Local's).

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
2. **Next:** the `/api/coder/model` route; the runner in the desktop app; the bridge's turn/events/stop; chats marked
   `where: "local"`; Manual as Local's default; the `.claude/settings.json` lines in the trust dialog.
3. **Later:** Windows shell choices, WSL, continuing a Local chat's work in the cloud.
