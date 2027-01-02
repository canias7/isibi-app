# Coder

gofarther.dev. A developer agent that works on the code in a folder on **the person's own computer**,
inside the desktop app for Mac and Windows.

**As it is now (2026-12-13).** Coder is local only (since 2026-12-03). A chat is a trusted folder on the person's
computer (a folder they pick, or a fresh scratch folder under `~/.coder/chats/` when nothing is picked; until
2026-12-24 also a GitHub repository cloned onto the computer, and such chats still open). The desktop app (`desktop/`) opens gofarther.dev in its own window and
starts the agent (`container/`, through `container/coder-local.mjs`) as a child process for each open chat; nothing
on the computer listens on the network. The agent's AI calls go to this Worker (`/api/coder/model`), which passes
them to Grok; the Grok key never reaches the computer. Each deploy also sends the agent's newest code to installed
apps (`make-agent-bundle.mjs`, `desktop/agent-ota.js`). A browser alone can sign in, read and use cloud chats, but cannot run a local chat.
**Gloopy runs in the cloud on the owner's own Linux machine** (on since 2026-12-24, behind its own switch; the page calls it **Mate**):
see "Gloopy's own computers" below and `host/README.md`. **So do Coder's cloud chats** (on since the same day, on the same machine, with
a switch of their own): see "Coder's cloud chats" below. While a switch is off its product's cloud side is paused as before
(`worker.js` always passes `cloudPaused: true`; the switch and the account list lift it for one request's account). "Paused" in the
rows below means that. The long "How it works" section further down
is a dated log of changes, oldest product first; much of it describes the cloud product as it was.

| Path | What it is |
|---|---|
| `worker.js` | The Cloudflare Worker (`gofarther-coder`): the page and `/api/coder/*` |
| `wrangler.jsonc` | Its config: addresses, bucket, settings (no container since 2026-12-03; migration `v2` deletes the old `CoderContainer` class) |
| `public/` | The page: sign-in (`auth.js`, `app.js`), Coder's chat and its pages (`coder.js`, `coder.css`; `coder-dark.css` is made from `coder.css` by `make-dark-css.mjs`), the Plugins page with its Skills and Connectors tabs (`coder-plugins.js`), Mates' own Plugins page (`mate-skills.js`, `mate-skills.css`) with their own connectors (`mate-connectors.js`, `mate-connectors.css`), dictation (`coder-voice.js`), the phone pairing code (`coder-qr.js`), the sidebar's update item (`update-item.js`), pages shown and shared (`page-view.js`, `page-frame.js`, `page-share.js` with `page-share.css`, `invite-view.js`), the users' guide (`docs.html`). Gloopy's tab (`gloopy.js`, `gloopy.css`, which also draw the logo's figure; people read "Mate") is hidden for an account Gloopy is not on for |
| `desktop/` | The desktop app (Electron), where every chat runs: `local.js` (one runner per open chat), `agent-ota.js` (the agent's newest code), `folders.js` (trusted folders), `remote.js` (Remote Control), `scheduled.js` (the Schedule page's tasks), `memory.js` (a folder's memories for the Memory page), `updater.js` (app updates), `desk.js` / `term.js` (the terminal pane), `browser-pane.js`. See `desktop/README.md` |
| `container/coder-local.mjs` | The local runner: the desktop app starts it in one trusted folder; it runs the same agent (`server.mjs`) with the cloud-only parts off (`LOCAL_OFF`) and talks to the app over the child process's own channel only |
| `src/coder-local.mjs` | Local chats on the Worker: the desktop app's per-install credential (refused for anything a web page could send), and the few actions a local chat may ask of the Worker (`LOCAL_ALLOWED`) |
| `src/coder-remote.mjs` | Remote Control (2026-12-10): a chat running in the desktop app, watched and driven from the phone app; the desktop calls out, nothing listens |
| `src/coder-ghcloud.mjs` | GitHub automation for cloud chats (2026-12-24): Auto-fix, `@coder`, code review and cloud tasks started by a GitHub event; see "GitHub in cloud chats" |
| `src/coder-desktop-dl.mjs`, `src/coder-downloads.mjs` | The desktop app's downloads from gofarther.dev (`/download`) |
| `src/coder-git-source.mjs` | The source of the Git the Windows app carries (`/download/git-source`, list and written offer; files from the release `mingit-source-<version>`; see `docs/licenses.md`) |
| `make-notices.mjs` | Writes the third-party notices for the desktop apps, the phone apps and the page from the lockfiles (`--check` only checks) |
| `src/coder-legal.mjs` | The public Privacy Policy and Terms pages (`/privacy`, `/terms`) |
| `src/coder-artifact*.mjs`, `src/coder-page-*.mjs`, `src/coder-page-types/` | Pages (artifacts): stored, shared, their data, comments and types |
| `src/coder-marketplace.mjs`, `src/coder-plugins.mjs`, `src/coder-fromgithub.mjs`, `src/plugin-github.mjs` | Coder's plugins, saved skills and plugin marketplaces; From GitHub, and reading a repository for it |
| `src/coder-skills-page.mjs`, `src/coder-builtin-skills.json` | Coder's Skills page: Go Farther's 21 skills and the person's own, their switches and files; the texts it shows of the ones in `container/` (made by `make-builtin-skills.mjs`). See "Coder's skills" |
| `src/mate-skills.mjs`, `src/mate-skill-read.mjs`, `src/mate-market.mjs` | The Mates' own skills: the list, their files and routes; the limits and reading a SKILL.md or a zip; the Marketplace's skills. See "The Mates' skills" |
| `src/skill-market.mjs`, `src/skill-market-page.mjs`, `src/skill-check.mjs`, `src/skill-files.mjs` | Skills people send for the Marketplace, Mates' and Coder's (off): what is kept and given out, the page's addresses, the automatic check, reading a file as words. See "People's skills in the Marketplace" |
| `src/coder-routes.mjs` | `/api/coder/...`: settings, chats' records, GitHub, pages, schedule, and the cloud chats' and Gloopy's actions (they answer "paused" while their switch is off) |
| `src/coder-kept.mjs` | The small record of a local chat whose history is kept on its computer, and the copy a shared link shows; see "Where a local chat's history is kept" |
| `src/coder-git.mjs` | Cloud chats only. Coder's git address: the machine's git goes through it with its chat's pass, and the Worker adds the GitHub login (the login never enters the machine) |
| `src/coder-control.mjs` | Cloud chats only. The key that locks a machine's control panel (made from `CODER_TOKEN_KEY`) |
| `src/coder-live.mjs` | Cloud chats only. The chat saved as it goes: the machine sends each job's steps here every few seconds; kept sealed until the job is saved, put back in the chat if the machine is lost |
| `src/coder-watch.mjs` | Cloud chats only. The watch list, gone through on the host's tick (the Worker has no every-minute run of its own): each running job is kept awake and saved when it ends, with or without an open tab |
| `src/coder-github.mjs` | Sign in with GitHub, the user's token (encrypted), repositories, pull requests |
| `src/coder-auth.mjs` | Go Farther sign-in (Supabase), the Worker's proof that the emailed code was taken here, and the counts of codes sent and code checks |
| `src/coder-signin.mjs` | `/api/auth/...`: the code sent from the email alone (no password), the code taken, refresh, sign-out |
| `src/coder-page.mjs` | Serves the page with its safety headers |
| `src/coder-mcp.mjs` | Connectors (MCP): each person's list, sign-in to each app (OAuth, kept sealed), its tools, its accounts ("Several accounts" under Connectors), and the machine's connector calls, which go through the Worker (`/api/coder/mcp`) with the job's pass |
| `container/coder-toolchoices.mjs` | The Permissions page (Settings, Permissions; it was the Tools page under the sidebar's More from 2026-11-24, and `/tools` still leads there): its rows in groups, each with its "!" explanation, and how the owner's Ask / Always allow / Never choices (kept per owner in `coder/<uid>/tools.json`, route `/api/coder/tool-choices`) become Coder's permission rules after the owner's and the repository's own; rows never changed add nothing. The Read row is locked at Always allow (2026-12-09; typed rules like `Read(.env)` still apply; `test/notebook-1209.test.mjs`). Tests: `test/tool-choices.test.mjs`, `test/tools-page.test.mjs`. The sidebar's Plugins is one item that opens the Plugins page (Skills, Connectors); there is no More menu any more |
| `test-copy.mjs` | The two test copies' settings (test.gofarther.dev, where Gloopy was built, and jessica.gofarther.dev, where the connectors were: each its own Worker, storage and machines), made from `wrangler.jsonc` for the deploy button's "test" and "jessica" choices |
| `public/runs-on.js` | The "Runs on" button, Local or Cloud, for Coder and Gloopy (2026-12-24): see "Coder's cloud chats" |
| `public/cloud-env.js`, `public/cloud-env.css` | A cloud chat's environment: the button beside "Cloud", its menu and its form (2026-12-24) |
| `src/coder-cloud.mjs`, `src/host-cloud.mjs` | The switch of Coder's cloud chats, their line and their part of the host's tick; and what both products' links share |
| `container/coder-hub.mjs`, `coder-boxcheck.mjs`, `machine-quiet.mjs` | On Coder's cloud computer: a service for each chat behind its own walls, the check of those walls, and whether the computer may sleep |
| `host/` | The host (2026-12-24): the program that runs cloud computers for each account (Gloopy's, and Coder's) on the owner's own Linux machine, with its setup guide (`host/README.md`), the computers' system (`host/image/`) and a whole trial run (`host/trial.mjs`) |
| `src/gloopy-*.mjs` | Gloopy (off unless `GLOOPY_ON` is set; `gloopy-cloud.mjs` is the switch, the line and the host's tick, `gloopy-link.mjs` the signed link; `gloopy-pages.mjs` is in use by Coder's pages). Gloopy's side of the Worker: its schedules (started by the every-minute run) and webhooks, the Vault (saved logins, cards, keys, contact info: sealed), its files in and out, its pages, the backup of its computer, and a card read from a photo |
| `src/coder-cors.mjs` | Only gofarther.dev may call it from another address |
| `container/` | The agent, run on the person's computer by the desktop app: the agent loop and its tools (`coder-agent.mjs`), the AI call (Grok 4.7 with an effort level), the safety checks and permissions, and the service that runs commands and file tools (`server.mjs`). `Dockerfile`, `coder-sandbox-init.sh` and `container/tools/` are the cloud machine's image (Ubuntu 24.04) and its helpers |
| `container/gloopy-*.mjs` | Gloopy (`gloopy-browser.mjs`, `gloopy-check.mjs`, `gloopy-permissions.mjs` and `gloopy-schedule.mjs` are in use by Coder's own browser and the Worker). Gloopy on its machine: its instructions and tools (`gloopy-agent.mjs`), its own browser (`gloopy-browser.mjs`, Playwright's Chromium), the check before a step that could change something (`gloopy-check.mjs`), what it may do on its own (`gloopy-permissions.mjs`), its browser through the owner's computer (`gloopy-route.mjs`) and its schedules' times (`gloopy-schedule.mjs`) |
| `delete-cloud-chats.mjs` | The "delete cloud chats" button's work (`.github/workflows/delete-cloud-chats.yml`): lists, or deletes on DELETE, the cloud chats' records and the Fly-only records in the bucket |
| `delete-local-chats.mjs` | The "delete old local chats" button's work (`.github/workflows/delete-local-chats.yml`): lists, or deletes on DELETE, what local chats saved in the bucket before their history was kept on the computer; never a small record (`kept`) |
| `make-agent-bundle.mjs`, `make-dark-css.mjs`, `make-docs-text.mjs`, `make-tool-sizes.mjs` | Helper scripts: the agent's code for installed apps (made on each deploy), `public/coder-dark.css` from `public/coder.css` (`node make-dark-css.mjs`, from this folder), the guide as text for the agent, the tools' sizes for the Permissions page |
| `plain-colours.mjs` | The app's one look (the first page's plain greys and DM Sans): `node plain-colours.mjs` turns cream, navy and the old font back into it and makes `coder-dark.css` again; run it after merging a branch that adds colours. `--check` only lists |
| `test/` | `npm test` from this folder. The tests that open the real page need Playwright; without it they pass without running |


## Coder's own folder: `.coder/` (owner, 2026-12-08)

"switch to .coder", then "Dont keep claude anywhere bro". Coder reads and writes only its own
names: a project's `.coder/` (settings.json, settings.local.json, skills, agents, commands,
hooks, rules, workflows, worktrees, launch.json, loop.md, security-patterns.*, agent-memory,
scheduled_tasks.json, CODER.md), the person's `~/.coder/` (settings.json, CODER.md, rules,
workflows, agents, plugins, agent-memory, projects, scheduled-tasks), `~/.coder.json` for MCP
servers, and `CODER.md` / `CODER.local.md` at a project's top. Claude Code's `.claude/`,
`~/.claude/`, `CLAUDE.md` and `CLAUDE.local.md` are not read at all, so a project set up only
for Claude Code has to move its files to the Coder names. New worktrees go to
`.coder/worktrees/<name>` (branch `worktree-<name>`). The protections that guarded `.claude`
(writes ask every time, the sandbox's locked paths, the edit card's "edit its own settings"
choice) guard `.coder`. Not changed yet: Claude Code's `CLAUDE_CODE_*` variable names are
still accepted beside Coder's `CODER_*` ones (`REPO_OWN_ENV` / `OWNER_CC_NAMES` in server.mjs,
`agentEnv` in coder-agents.mjs, and about 400 direct reads); dropping them is its own change.
Kept on purpose: a plugin's `.claude-plugin/plugin.json` manifest (the
plugin format other people publish; `.coder-plugin/` is read first), the page runtime's
`window.claude` API, and the hook/plugin variables `CLAUDE_PROJECT_DIR`, `CLAUDE_PLUGIN_ROOT`,
`CLAUDE_PLUGIN_DATA`, `CLAUDE_ENV_FILE` that third-party hooks and plugins expect.

## The account card and Settings (2026-12-26)

**A computer.** The name at the bottom left opens a card above it (`gfAccount.card`, `public/account.js`): photo, name, email, Edit
profile; with teams on, the tabs Business and Personal with everyone's seats and Add a seat.
With plans on the month's use is at the **top right of the window** (`public/usage-bar.js`, `gfUse`): in Coder's and Mate's chat bar, left of the
buttons, and in the same corner of the start page and the sidebar's pages; pressed, a small panel with the parts and a way to Usage. How it
gives way in a narrow bar (the bar, then all of it) is CSS alone (`usage-bar.css`). The number is asked for again when an answer
ends, in a chat or a group (`gfPlan.work`, `public/plans.js`), and at most once a minute while the page is in view. Not in Settings, a voice call or split view's second pane. The gear opens Settings, a page over the whole window (`PAGE.mountSet` in `public/coder.js`, `body.cd-set-open`): its list on
the left (Team for a team's Owner, Billing and Usage with plans on, General, Help, Sign out at the bottom), the picked page on the
right, 640px wide. The arrow goes back to the chat it was opened from, a page under another has its own arrow, and Escape goes one
step back.

**A phone.** The last tab is the profile (`who()` in `public/phone-view.js`): the name at the top, the gear, the photo and Edit
profile. With teams on the name opens Business and Personal from the bottom (`gfAccount.sheet`). The gear opens the same list and
the same pages, each a screen of its own. With plans on a short bar under the tabs says the month's use (`#acUse`).

The pages are in one table, `SETS` in `PAGE` (its key, title, address and the page above it), and each address is in the three
lists that a test keeps the same (`APP_PATHS` in `src/coder-page.mjs`, `desktop/preload.js`, `desktop/links.js`):

| Page | Drawn by | Address |
|---|---|---|
| Settings' list (a phone's), General, Help | `account.js` | `/settings`, `/settings/general`, `/settings/help` |
| Team, and what it leads to | `team-pages.js` | `/settings/team`, `/team/...` |
| Billing | `billing.js`, `plans.js` | `/settings/billing` |
| Usage | `plans.js` | `/settings/plan` |
| Notifications, Appearance, Voice, Coder settings | `showSettings(part)` in `coder.js` | `/settings/notifications`, `.../appearance`, `.../voice`, `.../coder` |
| Mate settings | `showGloopySettings` in `coder.js` | `/gloopy/settings` |
| Edit profile, Two-step sign-in, Delete account | `showProfile(part)` in `coder.js` | `/settings/profile`, `.../two-step`, `.../delete-account` |
| Report a problem | `feedbackForm` in `coder.js` | `/settings/report` |

`/config` and `/settings` typed in a chat open Coder settings; Cmd+, opens Settings. Permissions is not in Settings: it is in the
sidebar (behind the two lines on a phone), and Mates' own rules are at the end of it. The addresses of before still lead somewhere
(`OLD` in `PAGE`): `/settings/memory`, `/settings/connectors`, `/settings/github`, `/settings/permissions`, `/notifications`, `/team/settings`.

**Contact support** shows in Help only once `SUPPORT_ADDRESS` at the top of `public/account.js` has an address. **The month's use for
Mates and Coder apart** shows once the plan's answer (`/api/coder/plan`) has `split: { mates, coder }`, each a percent of the month's
amount. `gfAccount.openSeat(uid)` is where a press on somebody else's seat arrives; it opens nothing yet. Tests:
`test/account-1226.test.mjs`, `test/settings-screen-1211.test.mjs`.

## Where a local chat's history is kept: on its computer (2026-12-24)

As Claude Code keeps a session ("transcripts projects/<project>/<session>.jsonl", plain text, "OS file permissions are the
only protection"), a local chat's history is only on the computer it runs on. Coder's server has none of its words.

- **The files** (`desktop/chat-store.js`), in `~/.coder/projects/<project>/`, 0600, folders 0700: `<chat>.chat.json` (the record:
  whose it is, title, goal, times, side questions, cards), `<chat>.steps.jsonl` (what the chat shows) and
  `<chat>.messages.jsonl` (what Coder reads). Each is written whole and then takes the old one's place. A file that can't be
  read, or was cut short, is an error the chat shows; it is never taken for empty and never written over. A chat of another
  account that signs in on the same computer is not listed or read.
- **The bridge**: `window.gofartherDesktop.local.chats({ op, id, ... })` (`local:chats` in `main.js`, for the app's own page only).
  In `public/coder.js`, `storeCall` answers from it what the page would ask the server for: the list, open, `local-save`,
  rename, archive, goal, autocompact, `/btw`, cards, delete. With no server, the list and the chats still open.
- **A full disk**: a new chat whose files can't be made still works, from what the page holds (`STORE.unmade`, `storeMake`). Its saves
  fail, so the line over the box says the last answer is not saved yet; every later call about it, and every retry of the save, tries
  to make the files again, and the save that then goes through holds the whole chat.
- **What the server keeps** (`src/coder-kept.mjs` `RECORD_FIELDS`, `kept: "computer"`): the chat's id, computer, folder, kind,
  environment, times, whether it was used, archived or shared, its permission mode, and its repository, branch and pull requests.
  The model, connector and env routes, pull requests, auto-fix, pages and permission rules find the chat by it. No title, no
  steps, no messages, no goal. `POST /projects/<id>/local-record` makes it, keeps it fresh and, with `gone`, removes it.
  A line about the chat's pages (comments waiting) is kept in `page-lines.json` (20 at most) until the app takes it.
- **What goes only when the person sends it**: Share (`shared.json`, the copy sent with the request, keys hidden, gone with
  Private or the chat), a feedback report with the conversation, and Remote Control while it is connected. `/btw` sends the
  conversation with the question to be answered and none of it is saved.
- **An app from before** has no `chats` in its bridge: its page asks for no `keep`, and its chats are saved on the server as they
  were. Those are not brought over: an app with the store lists only what is in it. Opened by a link, one says that it is from
  before (`before: true`), not that it was deleted. The server's age sweep neither counts nor deletes chats for a page that doesn't
  list them (`X-Coder-Keeps`: `1` from an app with the store, `0` from a browser or the phone; an app from before sends none).
  Its timed prompts are switched off, never erased (`held` in `session-crons.json`), named in one notice, and stay on the Schedule
  page marked off (`coder.js lcCome`, `lcHold`).
- **A project folder that can't be opened** is passed over: the list names it (`unread`), the page says so once.
- **Elsewhere** (a browser, the phone, an older app) such a chat shows by its folder's name, with one line: "This chat is kept on
  <computer>. Open it in the desktop app there."
- **A change of mode is on the disk at once** (`kept-modes.json`, main.js `local:modesSet`; coder.js `modeKeep`, `modesFromFile`): the page's
  storage is written later, so a killed app gave a chat in Plan back in Auto. Each change has a number; at the next start only those the
  storage lost are made again.
- Tests: `test/kept-chats-1224.test.mjs` (`KEPT_SHOTS=<folder>` saves screenshots), `desktop/test/chat-store-1224.test.mjs`,
  `desktop/test/chat-store-app-1224.test.mjs` (the real app), `test/delete-local-chats-1224.test.mjs`.
  On a real Mac and Windows: the test buttons' suite `own-dry` runs the two desktop ones and the real app's local Gloopy
  (`desktop/test/fixtures/real-app.mjs` starts the app; scripted model, no AI call, made-up home; pictures and `runs.log` in the
  artifact `own-dry-mac` or `own-dry-windows`).

## Mate on the person's own computer (desktop app, 2026-12-24; off since 2026-12-28)

A chat with Mate (`gloopy-*` in the code) that runs on the same local runner as Coder's chats. **Off since 2026-12-28: every Mate is in the
cloud, and no page offers a choice.** The code stays: `GOFARTHER_GLOOPY_LOCAL=1` or `gloopy-local.json` `{"on": true}` in the app's data folder turns it on
(`desktop/gloopy-home.js isOn`), and the page needs `offered: true` in the app's answer, so an app from before with the switch still on makes none either.
While it is off, a Mate somebody already has opens and can be read and deleted; it takes no message, its files can still be opened, and its tasks in
`~/.coder/scheduled-tasks` are held with the reason (`desktop/scheduled.js held`), not deleted. The Vault's address for the
app (`/api/coder/desktop/gloopy-vault`) is on too, unless the Worker's `GLOOPY_LOCAL` is `off`; it still needs the person's sign-in and
the desktop app's credential. An app from before this (0.1.97) answers that it has no local Mate, and the page asks to update it.

- **Whose chat it is:** a local chat whose folder is Gloopy's own folder. The app's main process decides (`gloopy-home.js is`), never
  the page, and tells the runner in its first message (`init.gloopy`). A runner that does not answer `gloopy: true` is stopped,
  so an older copy of the agent never runs one without these checks.
- **The folder:** `Documents/Mate`, or `~/Mate`, made with the first local Mate. A small file `.gloopy-folder` marks it; a folder of that name without the mark, or
  a link, is left alone and the next name is used. It is never on Coder's lists of folders.
- **The Permissions page decides** (`container/gloopy-permissions.mjs`), the same rows and saved choices as in the cloud (see "What a Mate asks about" below): Always allow, Ask
  (a card in the turn, `hereCard`) or Never, with no safety checker over it and no Manual or Auto. `ONLY` says which rows are for one place
  (`permissionOn`; the page shows no sign for it). A choice changed while it works reaches the turn at once (`POST /permissions`). Always allow on a card
  sets the row it asked for. A helper can ask nobody, so on Ask it doesn't do it.
- **Files outside its folder** (`t_outside`, Local) has no row and always asks (a Never saved before stays Never). The card also has `allowFolder`, the folder that may
  be allowed for good: never a disk, the home folder, or one that holds a place below. The list is `gloopy-folders.json`. On Never not even
  those. A file sent to a plugin goes by the same row, a download by Download files, and its notes by Remember things about you, written
  with a tool or a command.
- **Never** (`container/gloopy-local.mjs`): `neverPlaces` lists the browsers' profiles, the systems' password stores, SSH, cloud and
  tool keys, and the app's data folder. Three layers use it:
  1. The file tools check the path as written and where it leads (`neverPlaceOf`); a search from above such a place is refused.
  2. A command is read before anything can let it run (`commandNever`): its words, the paths it reads and changes, the systems' own
     password commands, erasing a disk or home folder, and driving the person's mouse, screen or browser. No card is shown.
  3. On Mac and Linux the command runs inside a wall (`shieldBox`: `sandbox-exec` or `bwrap`) where those places are shut.
     The optional sandbox gets the same places as deny rules.
  **What gets around it.** On Windows there is no wall: a script that makes a path as it goes, a variable or encoded text is not seen.
  Everywhere: a password that the system or another program hands over when asked in a way the list does not know.
- **The turn** (`server.mjs gHere`, `coder-agent.mjs localGloopy`): Gloopy's instructions (`localGloopySystem`) and tools
  (`gloopy-agent.mjs hereTools`), none of the project's instructions, hooks or skills; its skills are its own ("Mates' skills, the agent's part" below). No screen, webhook, cloud file, page or
  request-key tool: a call says why. Its cards wait in the turn (`hereCard`), as every card of a local chat.
- **A chosen folder that is a link by now** (it, or a folder it is in; each was kept by its real place) is none of its folders: looked at when a turn
  starts, before each step, before a command starts and as a file tool opens a file (`gloopy-local.mjs stillThere`; `deps.moved` in `server.mjs`;
  `CODER_DIRS_AS_CHOSEN` for `coder-tools.mjs`). What is there is outside, so "Files outside its folder" decides, the card names where it leads, and
  the Mate and the person are told. Put back, it counts again from the next message. The Mate's own folder: the runner does not start, a message is refused and a turn does
  nothing more there; the app follows such a link only to a folder with Mate's own mark (`gloopy-home.js ensure`). Tests: `test/mate-moved-folders-1226.test.mjs`. Coder's chats have none of this.
- **The browser** is the Browser pane with a profile of its own per account (`persist:gloopy-…`), `desktop/gloopy-pane.js`. Where it
  was signed in is kept in `gloopy-signins.json` (`desktop/gloopy-signins.js`), with Sign out in Settings, This computer.
  What a page lets you press without it being a button (a calendar's days) has a number too: `generic … [cursor=pointer]`, 2026-12-28.
- **A site's own tools for AI agents** (WebMCP, 2026-12-27; cloud and local, never Coder's browser or a helper; `container/gloopy-sitetools.mjs`).
  A page that registers tools (`document.modelContext`, or a form with `toolname`) has them listed in the step's answer, bounded and marked as the
  site's words; Mate calls one with the browser's action `site_tool`. The browser is asked over the DevTools domain `WebMCP`: in the cloud
  with `--enable-features=WebMCP`, in the app with the feature on in Mate's tabs only (Chromium 152 or later; one without it lists none). Only the top page's
  own tools. A call is held to the very tool that was shown and checked (`pin`), its input to the tool's schema, 20 seconds and 6,000 characters of
  answer. It always goes through the check, and its name can only make the row stricter (`stricterFor`); a "read only" claim eases nothing.
  Passwords, codes and cards never go in. Tests: `test/mate-sitetools-1227.test.mjs`, `desktop/test/mate-pane-1226.test.mjs`.
- **The Vault:** the app's main process asks `POST /api/coder/desktop/gloopy-vault` (`src/gloopy-desktop.mjs`) and types the value into the
  box itself, after checking the site, https and the kind of box twice. The runner and the AI get only whether it worked. A box the
  person types in is marked first, so it never shows in a look at the page.
- **Schedules** are the app's own tasks, locked to Gloopy's folder, each with its Gloopy (`gloopy`: the chat's id). A run is a message in
  that same chat (`coder.js ghScheduled`), drawn as "Scheduled: …"; another Gloopy and Coder's chats neither see nor change it.
- **Several Gloopys:** `gloopy: { name, job, look }` on the chat's record in `desktop/chat-store.js` (only on the computer), changed with the
  op `gloopy`. Its own memory is `mine-<chat>.md` beside the shared notes in the folder's memory; apart from the cloud's notes.
- **On Gloopy's own page** (`public/gloopy-here.js`, `window.gfLocalGloopys`, there only while the switch is on). Gloopy's page asks about
  a chat whose id starts with `local-` as it asks the server about a cloud one, and this file answers in the server's shape
  (`api`; first lines of `coder.js call`). The chat itself runs in Coder's view, which follows it but never shows it: Coder's
  Recents, search, split view, other-chat tools and Schedule page leave it out (`coderChats`), and opening one goes to Gloopy's page
  (`ghOpen`). Also there: the question bubble (`gloopyHereAsk`), its browser beside the chat (only on a press), both kinds of jobs in
  one list (`schedules`), and Settings, "This computer" (the folders, where its browser is signed in, and going on in the background).
- **It greets first:** `POST /projects` with `gloopy` answers `hello` (`src/gloopy-hello.mjs`, `here: true`: it says it works on this computer in its own folder and asks before others) and stores none of it; the app keeps it as the chat's
  first messages. The oldest Local one has `new_gloopy`; the page makes what it asked for when the turn ends.
- **With the window closed** (`desktop/background.js`, `background.json`): on Windows and Linux the app stays in the tray while there is a local
  Mate or a scheduled task that is on (a switch, on), said once; a Mac stays by itself. Quit is on the tray icon. "Start when I log in"
  is off to begin with, and starts it with no window.
- **Keep chats for** skips them (`chat-store.js sweep`). Deleting one ends its runner, then removes its chat, memory, jobs and other files.
- Tests: `test/gloopy-local-1224.test.mjs`, `test/gloopy-here-1224.test.mjs`, `desktop/test/gloopy-home-1224.test.mjs`, `desktop/test/gloopy-app-1224.test.mjs` and
  `desktop/test/mate-local-1225.test.mjs` (the real app; the second uses it like a person, at its limits). These two run on a real Mac and Windows too (suite `own-dry`): on a Mac its GA5 checks that `sandbox-exec` stops a script that reads a
  key by a path it makes as it goes. Commands that erase are never run by any test, only read as text (GH2).


## Coder's skills (2026-12-27)

The Plugins page has three places in one switch at the top: Skills, Connectors, From GitHub. It is the Mates' page (`public/mate-skills.js` `hub`, given
`coder` by `public/coder-plugins.js`); what is Coder's own in it is `CODERS` there and `.is-cp` in `mate-skills.css`. How the other two plug in is said
above `HUB_TABS` in `coder-plugins.js`.

- **Go Farther's 21** are there for everybody, on, and kept nowhere: ten in `container/`, four and seven in `src/coder-plugins.mjs` (`SKILL_CATALOG`,
  `PLUGIN_CATALOG`; the seven were plugins until then, and their old names, such as `/testing:write-tests`, go on working). Their connectors are not added
  and testing's reminder does not run. Someone who had installed one keeps what it brought; the skill is shown once. After changing one of
  the ten, run `node make-builtin-skills.mjs` (`--check` says whether it is needed).
- **Off** is `coder/<uid>/skills-off.json` for Go Farther's and a team's, and `off` on the skill for the person's own. The Worker sends the agent a name with `off: true`
  and no text (`ownerSkills`); the agent offers it to nobody, in a local or a cloud chat, by `/` or by itself. An older app gets the same list and ignores what it does not know.
- **The person's own** are still `coder/<uid>/skills.json`, now with `files` (bytes in `skill-files/<id>`; a file in no skill yet has a mark in `skill-staged/`). One
  with a name of Go Farther's is used in its place. The agent fetches a file when the skill is loaded, to `~/.coder-skills/` in the cloud and
  `~/.coder/skill-files/` on the person's computer.
- **Routes** under `/api/coder/coder-skills`: as the Mates' (below), without a marketplace. An id is `gf-`, `own-` or `team-` and the name, so a rename changes it.
  A skill's settings block (`allowed-tools`, `hooks`, …) is named in `settings` and kept through an edit.
- **Limits:** 50 of your own; name 64 letters, digits, `-` or `_`; when to use it 250; instructions 20,000; files as the Mates'.
- Skills from a folder, from `~/.coder/skills` and inside a plugin are not on this page. They work with `/` as before.
- Tests: `test/coder-skills-1227.test.mjs`, `test/coder-skills-page-1227.test.mjs`.

### From GitHub (2026-12-27)

The Plugins page's third place: plugins other people made. The page is `public/from-github.js` and `.css`; the server is `src/coder-fromgithub.mjs`
(its routes, under `/api/coder/plugins/from-github`) and `src/plugin-github.mjs` (reading a repository).

- **Yours** is what is installed, wherever it came from: `coder/<uid>/plugins.json`, as before. **Discover** is our own list
  (`src/gofarther-marketplace.json`), which nobody has to add. A marketplace someone added is kept in `marketplaces.json` and its plugins work; it has
  no screen, and `/plugin install <name>@<marketplace>` reaches it.
- **Look, then install:** `POST look { link }` answers what is at a link (a plugin, a list of plugins, or lone skills), all of it readable, and installs
  nothing. `POST install` takes `{ target }` from that answer, `{ name }` from our list, or `{ id }` (`name@marketplace`). `GET inside` reads one.
- **Updates** are only ever put in by a press. `POST check` looks at most now and then, after the page is drawn. From our list, new means the list names
  another exact version than the installed one; from a link, the repository's newest commit is another.
- **Reading GitHub:** only github.com and its own download host, by redirects it follows itself; limits on size, files and time; paths that leave the
  folder, links and odd names are left out. A private repository is read with the person's own GitHub sign-in, on the Worker alone: the token goes to
  no other host, no log and no answer.
- **Opening it from elsewhere:** `hub(chat, 'github', o)` in `coder-plugins.js`, `o` being `{ confirm, onDone }`, `{ add: link }`, `{ tab, q }` or `{ note }`.
- Tests: `test/from-github-server-1227.test.mjs`, `test/from-github-page-1227.test.mjs` (pretend GitHub: `test/from-github-fakes.mjs`).

## A Mate's helpers (2027-01-02)

A Mate in the cloud gives parts of a bigger job to helpers, and they run as Coder's do, on Coder's own engine (`coder-agents.mjs`; the Mate's part is
`container/mate-helper.mjs` and `mateHelpers` in `container/coder-agent.mjs`). The tool is still `helpers`, now with one background helper for each task:

- **How many, how long:** as Coder's: up to 20 at once in a chat, 10 minutes and 40 rounds each. A task with `page: true` reads one long page in full (Coder's `web-fetch` agent, 48,000 characters) and can do nothing else.
- **In the background:** the Mate answers while they work. Each has its row under "N running tasks" and in the Background window, where it is opened, written to and stopped. When one is done the
  Mate goes on by itself (`helpersAdd`, `wakeIdle`, `takeHelperNews` in `server.mjs`, as for Coder). `stop_job` stops one by its name or id, also one an earlier answer left running (`stopHelperSaid`). One lost with its
  computer is said at the next message. They keep the computer awake while they work, and no longer.
- **Runs that nobody waits for in the chat** (a schedule, an alert, a group, a job from another Mate): that turn waits for its helpers and then answers, so what it sends is never half of it (`helpersWait`).
- **What each has:** commands and files in a folder of its own (`helpers/<name>-<id>` in the Mate's folder; a full path still works), web search and reading, the connectors' tools on Allow, and a tab of its own in the
  Mate's browser where it can click, type, fill in forms and pick from lists. Up to 3 tabs each and 9 for all helpers together (`LANES_MAX`, `LANE_PAGES_MAX`, `HELPER_PAGES_MAX` in `gloopy-browser.mjs`), closed when it ends. With none free it goes on with
  searching and reading. Measured with a heavy page in each: about 0.35 GB a tab, 3 to 3.5 GB with nine open. On the Mate's screen their tabs open behind the Mate's own (`lanePage`), so a person who has taken over is not pushed off the page they are on.
- **THE EXCEPTION:** buying or paying, booking, sending or posting, deleting or cancelling, and signing in (signing up, codes, passwords and account changes too) stay with the Mate itself, whatever the Permissions page says. A helper's step of that kind
  isn't taken, in the browser (`signStep`, and what the second AI's check calls it: `NEVER_HELPER`), in a connector (`toolNever`, and its check) or by a command (`helperCommand`, and its check). The helper says in its report which step on which page is needed, and the
  Mate does it with its own card, after a look at whether it is still to do. A helper never shows a card: a step on Ask is left to the Mate the same way. Saved keys are never added to a helper's commands (`KEY_NOT_HELPERS`, `coder-proxy.mjs`), and the Vault, secrets, private forms, uploads and a site's own tools are not a helper's.
- **Money:** each answer and each search of a helper goes through the same pass and the same counter as the Mate's own. The tool tells the Mate that each one uses the plan.
- **The pass of a helper that outlives its message** is the newest one of its chat (`livePass`; before, a background helper's calls were refused once the person wrote again, in Coder's cloud chats too).
- **Always on, with no row** on the Permissions page. A Mate on the person's own computer keeps the helpers of before (`hereTools`, `HELPERS_LINE_HERE`): up to 4, which only look things up while it waits. A chat from before draws its `helpers` steps as it did.

Tests: `test/mate-helpers-0102.test.mjs` (the loop and the exception), `mate-helpers-server-0102`, `mate-helpers-browser-0102`, `mate-helpers-page-0102`.

## Mates' skills, the agent's part (2026-12-26)

A Mate has skills of its own, apart from Coder's: it gets none of Coder's saved skills and none of a plugin's, and Coder gets none of its. The
Worker sends the ones that are on as `mateSkills: [{ id, name, when, text, by, reviewed, files: [{ id, name, size, sha256 }] }]`: in a cloud
turn's body, and to the runner on the person's computer when it asks (`POST /api/coder/mcp { mateSkills: true }`; kept, and asked again with each
message, after each turn and when a skill is loaded; a slow answer holds a message 3 seconds at most). An older Worker sends none, and then there are none, with no error; nothing kept is removed for it.

- **The code:** `container/mate-skills.mjs` (the list, names, files, the ways to the Worker), `container/mate-skill-run.mjs` (running a file of one on
  the person's own computer, and refusing an ordinary command that does; `coder-local.mjs` hands it to the service, so the cloud machine has none of it), `gloopy-agent.mjs gloopySkills` and `gloopySkillText` (what the Mate is told).
- **Order when instructions disagree:** what the person says in the chat, then the Mate's own job, then the skill. A skill never gives permission.
- **Names** are free text in any language, found whatever their case. The limits are checked again here (`MATE_SKILL_LIMITS`).
- **The `skill` tool** answers the instructions and its files with their full paths. A file is fetched only then (`mateSkillFile: { skill, file }`, to
  `/api/coder/environment` with the job's pass in the cloud, to `/api/coder/mcp` with the sign-in on the person's computer), checked against its
  size and SHA-256, and kept read-only between turns: `~/.mate-skills/<id>/` in the cloud, `~/.coder/mate-skills/<id>/` on the person's computer.
  A changed file is fetched again; a skill that is gone or off loses its folder. A download that fails is said, with the file's name; it has no time
  limit while something arrives. Two chats may load the same skill at once, each in its own process. A helper of a Mate reads the files too.
- **After a summary** of the conversation the skills it had loaded are given back (`skillsAgain`, up to 70,000 characters; past that, their names).
- **A use:** the `skill` step and its result carry the skill's id (`mateSkill` on the step), which the Worker counts in the cloud; on the person's
  computer the runner posts `{ mateSkillUsed: id }`, again later when it surely was not counted. A load that was stopped is no use.
- **In the cloud** a script runs with the Mate's ordinary commands, under its ordinary permissions.
- **On the person's computer** it runs only with `run_skill_script { skill, file, args[], internet, timeout }`, always in a closed box
  (`coder-local-sandbox.mjs`: bubblewrap on Linux and WSL 2, Seatbelt's `strict` profile on a Mac), whatever the Permissions page or `/sandbox` say. It can
  read its skill's folder, the system's programs and the chosen folders; it can change the chosen folders and a temporary folder of its own. No
  internet, no saved passwords, none of the person's environment variables but the ones programs need to start. What a hidden folder shows is
  read-only, so a file saved there fails instead of being lost. A link in a chosen folder opens nothing that is hidden, and saved passwords
  that live in a chosen folder stay shut. In every chosen folder, as in the Mate's own, git's hooks and settings, the shells' start-up files and
  Coder's settings can't be written (`guardedIn`; git's in the repositories up to two levels down too). A chosen folder is looked at again at each
  start: one that is a link by then, or in a folder that is one, is left out and said (`stillThere`, `linkedInside`); one inside another is open as a part of it.
  A git folder that a script makes itself is kept as it is but for what makes git start a program: when the run ends its hooks, and its settings
  if there are any but plain ones, are renamed (`hooks-off`, `config-off`; the plain settings stay in `config`), and the answer says so (`quietGit`,
  `plainGitConfig`). Git folders that were there before are not touched. `git add`, `commit` and `checkout -b` work in the box: git gets the
  person's name and email from their own git settings and nothing else of them (`gitPerson`), and leaves out the box's empty stand-ins.
  - A path outside, in its args or that it was stopped from opening, is asked about (Allow or Not now, for that run; no "Always allow"). After an Allow
    for one it was stopped at, the script runs again from the start, and the card says so. `internet: true` asks too; this computer's own addresses and those of the network it is on (private, link-local and
    the like, IPv4 and IPv6) stay closed, however they are written (`ownAddress`), and so does a name that leads only to them (`publicOnly`); the answer says so.
    A card shows each place in full, and says how much of a long command it leaves out (`cardDetail`).
  - Where there is no box (Windows; Linux without bubblewrap) every run is asked about first, saying that it can open other files. No setting
    skips that card. "Commands" on Never refuses it everywhere, and on Ask adds a card only when no other was shown.
  - Python, Node.js, bash, sh, zsh, PowerShell, and `.bat`/`.cmd` on Windows. A missing program is said plainly. Its time limit, long output, the
    background and Stop are an ordinary command's. A shell script with Windows' line endings runs from a copy with its endings put right. A run that
    goes on in the background keeps its box and its temporary folder until it ends.
  - Before a run the chosen folders' files are copied aside (up to 3,000 files, 200 MB, 10 MB each; not `.git`, `node_modules` and the like), and what
    the script changed goes in the chat's checkpoint (`local-checkpoints.mjs keep`), so its undo puts it back, however the run ended (Stop and Not now included). A folder
    allowed while it ran is copied then. Over the limits, for a link or a file with a second name, or for a script that went on in the background,
    the answer says it can't be undone. A change of a file's permissions alone is undone too; a folder's is only told. A change in `.git`,
    `node_modules`, `.venv` or `venv` is told by the folder's name as one an undo leaves (`keepBefore apart`).
  - Under the last answer of a Mate on this computer, one line tells the files it changed (by a script or its file tools), with Undo
    (`coder.js hereUndoHTML`, `gloopy-here.js undo`): they go back to the checkpoint of the person's message.
    A stopped turn has the same line under "Stopped.".
- **An ordinary command that runs one of the files is refused** (`skillCommandWhy`): by its path in any spelling, after a `cd`, by a link, a variable, a
  pattern, or a copy with the same bytes. On a Mac and on Linux the wall Mate's commands run behind also leaves the scripts out. Looking at
  the files and copying a document out, into a new folder too, are fine.
- **The engine's additions** are off unless asked for: `tmpDir`, and in a config `sealHidden`, `noKeychain` and `onlyDirs`.
- Tests: `test/mate-skills-agent-1226.test.mjs`, `test/mate-skills-use-1226.test.mjs`, `test/mate-skill-run-1226.test.mjs` and `test/mate-skill-box-1226.test.mjs` (the real box where bubblewrap runs; `test/fixtures/mate-skill-rig.mjs`).

## Keep chats for: chats deleted after a time (2026-12-19)

Like Claude Code's `cleanupPeriodDays` (transcripts deleted after 30 days by default, memory never). Settings, General,
**Keep chats for**: 7, 30 (default), 90 or 365 days, or Forever, saved on the account as `keepChats` in
`coder/<uid>/settings.json` (`prefsOf`, `prefsChange`).

- **Where it runs.** On the Worker, each time the chat list is read (`GET /api/coder/projects`, `src/coder-retention.mjs`
  `sweepOldChats`): every start of the page or the desktop app, and the list's refreshes. No cron: the Worker's timer is
  only for the alerts, and the list is read at every start anyway, as Claude Code sweeps
  at startup.
- **What goes.** A local chat whose record's `at` (its last activity) is older than the cutoff: its record, steps,
  conversation, queue, parked card, live steps, pictures, branch records and shared link (`dropChatRecords`). Each candidate's
  record is read again and checked again first.
- **What never goes.** A chat that is running or starting, waiting on a question or an approval (`waiting`, `turnOpen`,
  `pending`, a parked card), a pinned chat, Gloopy, the paused cloud chats (they have their own button), and nothing outside a
  chat's own keys: settings, memory, rules, connectors, plugins, schedules, pages.
- **Pins.** The page keeps pins per browser (`gf_pinned`); it sends them with the list (`?dev=<random id>&pinned=<ids>`), and
  the Worker keeps each device's last list in `coder/<uid>/chat-pins.json`. A chat pinned on any device is kept.
- **The first time.** Until the person answers once (`keepChatsAsked`), nothing is deleted: the list's `retention.pending`
  says how many chats would go and the page shows "Delete old chats?" with **Delete them** or **Keep them (set to
  Forever)**. Closing it answers nothing.
- **A chat kept on its computer** (2026-12-24): the Worker never sweeps it. The page passes `store: true` and what is in use, and
  the app applies the same setting, first-time question and protections to its own files (`chat-store.js` `sweep`); the page then
  tells the Worker which small records go (`storeTellGone`, repeated until heard). The notice's number is both counts together.
- **On the computer.** The page gives the desktop app the setting and the account's list after each list
  (`local:retention`, `desktop/chat-retention.js`). The app removes a deleted chat's own files in `~/.coder/projects/<project>/`
  (`<chat>.earlier.json`, `.agents/`, `.out/`, `.seen/`, `.plans/`, `.plan.json`, `checkpoints/<chat>/`, `background/<chat>/`,
  `git/<chat>.*`) and `/tmp/coder-scratch/<chat>/`, at once for the chats the Worker just deleted, and at each start for chats
  no longer on the account whose files are older than the cutoff. Never a chat with a runner open, a pinned one, memory,
  `project.json`, settings, rules, plugins, the chat's folder or a worktree.
- Tests: `test/retention-1219.test.mjs` (`RETENTION_SHOTS=<folder>` saves the screenshots),
  `desktop/test/chat-retention-1219.test.mjs`.

## How it works

Now (local only, since 2026-12-03):

1. The person installs the desktop app and signs in.
2. They start a chat from a folder on their computer, or from nothing (a fresh scratch folder). (GitHub repositories are
   for cloud chats: "Coder's cloud chats" below.)
3. Each message: the desktop app's runner works in that folder with Coder's tools (read, edit, write, grep, glob,
   bash, web_search and the rest: `CODER_TOOLS` in `container/coder-agent.mjs`), asks first where Settings,
   Permissions says to, and finishes by answering in words.

Everything below this point is the dated log of changes, in the words of the day each was made. Where it says
"Coder's machine", "the machine" or "cloud", it describes the cloud product as it was before 2026-12-24; the same agent code now
runs on the person's computer, and on the cloud machines. The original three steps (2026-11-05), kept for the record:

1. The user signs in, then connects GitHub: Coder sends them to GitHub's own
   sign-in, and they choose which repositories Coder may use.
2. They pick a repository. That is a Coder project.
3. Each message: Coder's machine clones the repository (once), works on its
   own branch `coder/<project>` with its tools (read, edit, write, grep, glob,
   bash, web_search and the rest: `CODER_TOOLS` in `container/coder-agent.mjs`)
   and finishes by answering in words.

   **The comparison's "not done yet" rows** (2026-11-24, `test/notdone-1124.test.mjs`): a fourth mode, Manual (Claude Code's `default`, `coder-perms.mjs` MODES): edits, non-read-only commands, fetches, searches, workflows and Coder's changing tools ask, an Edit allow rule or "Yes, allow all edits during this session" (→ Accept edits) skips the edit card; a command isn't started on a full output disk (`diskFullBefore`); `CODER_PYTHON_ENV` activates a virtualenv before every command (`pythonEnvLine`); Read gives hooks Claude Code's image, pdf and parts result objects (`pictureFacts`, `pdfFacts`); Artifact takes the deprecated `favicon`; a feedback draft follows the repository's `cleanupPeriodDays`; the built-in `deep-research` workflow and `resumeFromRunId` across a chat's messages (`RUNS_DIR`, `saveRun`/`loadRun`); a subagent's permission cards pass through to the owner (`taggedEmit`); a picture sent with `display: render` shows inline; and Coder's own worktrees under `.claude/worktrees/` are left out of a save's "Not saved" line (`ownWorktreePath`).

   **A browser, as in Claude Code** (2026-11-23; Projects removed 2026-11-29, its stored `coder/<uid>/owner-projects.json` kept but unused): Claude in Chrome's tools (tabs_context_mcp, tabs_create_mcp, navigate, read_page, computer, form_input, javascript_tool, file_upload, browser_batch; `container/coder-chrome.mjs`) drive a second copy of Gloopy's browser server in its own folder (server.mjs `coderBrowserHub`), with 10 MB uploads and javascript; Gloopy's browser is unchanged. All held back for tool_search.

   **Marketplaces, artifacts, feedback and commands, "z4"** (2026-11-23): plugin marketplaces added
   by Git URL (`src/coder-marketplace.mjs`: marketplace.json 5 MiB/10 s, archive zips 256 MiB/120 s/5
   redirects, 100,000 entries, 512 MiB a file, 1 GiB, 50x ratio; their page is From GitHub since 2026-12-27); artifacts up
   to 32 MiB (16 until 2026-12-21) with the `db` capability (`window.claude.db`, `src/gloopy-pages.mjs`) and `contract` 1.0.0;
   the commands /code-review --comment, /security-review, /team-onboarding, /rename and /autofix-pr; /clear
   reopens a chat Coder ended. Tests: `test/cc-z4-parity.test.mjs`.

   **Plugins and skills, as in Claude Code** (2026-11-23): a plugin bundles skills,
   commands, agents, hooks and connectors and is installed or removed as one, per
   owner (`src/coder-plugins.mjs`: a small built-in catalog, `coder/<uid>/plugins.json`,
   the owner's saved skills in `coder/<uid>/skills.json`). Coder's tools for them
   (`container/coder-plugins.mjs`): search_plugins, suggest_plugin_install,
   and suggest_skills upfront (no role picker since 2026-12-22); list_plugins, list_skills,
   search_skills, propose_skills and share_onboarding_guide held back for tool_search.
   Installed plugins' skills (`plugin:skill`) and saved skills join the repository's
   for the skill tool. A suggestion card shows at once in every mode (its button is the
   yes). After a tool search the Suggested connectors card shows only when a connector
   fits and isn't connected (`src/coder-connector-fit.mjs`: names and keywords, no
   model call). The cards are `public/coder-plugins.js`; the page is `public/from-github.js`. Since the second pass (2026-11-23): an installed
   plugin's hooks join the owner's hooks (`hooksForTurn`), its agents (agents/<name>.md
   text) are subagents named `plugin:agent` (`coder-agents.mjs` `pluginAgentsFrom`),
   `/plugin:skill` runs its skill from the box, the list/search tools take Claude Code's
   `keywords`, enter_worktree copies `.worktreeinclude` files (tests: `cc-tools-parity`).
   Since 2026-12-22 Coder drafts no feedback (send_feedback, its cards, list and switch are gone): the person writes a report with
   `/feedback`, `/bug` or `/share`. An older app asking for a draft is told drafting is off; what was saved for drafts is ignored.
   Since 2026-12-22: share_onboarding_guide is in local chats too, one link for each project
   (`coder/<uid>/guides.json`; `DELETE /shared/<guide id>` is Stop sharing), and every report and
   guide has its keys hidden (`container/coder-hidekeys.mjs`; run `node make-hidekeys.mjs` from
   `coder/` after changing the key shapes, it writes the page's copy `public/coder-hidekeys.js`)
   (tests: `feedback-fixes-1222`, `feedback-limits-1222`, `feedback-page-1222`).
   Skills since 2026-12-22 (`coder-skills.mjs`): a chat has the skills of its folder, of the
   folders above it up to the repository's top, and of the folders added to it (a taken name is
   `folder:skill`), all watched while a turn runs; the person's `~/.coder/settings.json` may hold the
   skill settings too (`skillOverrides`, `disableBundledSkills`, `disableSkillShellExecution`,
   `skillListingBudgetFraction`), under the project's; a deny or ask rule on either of a skill's two
   names holds; a saved skill is replaced only with `replace: true` (409 otherwise), and what was
   answered on a chat's suggestion cards is kept in `coder/<uid>/<chat>/suggest-cards.json`.
   Agents and workflows, Claude Code's way (2026-11-23, `coder-agents.mjs`): an agent
   started from the main chat runs in the background unless run_in_background is false
   (a subagent's own agents wait), with outputFile in `/tmp/coder-agents/`; subagents
   can start agents; subagent_handback only in auto mode; usage of the final request;
   a workflow returns async_launched at once (syntax-checked) and reports by task
   notification; stop_job stops a background agent (by id or name) or workflow; tool
   search's catalog holds 10,000 tools and found tools drop at compaction; a skill
   with allowed-tools, disallowed-tools or hooks asks first (tests: `agents-parity-1123`).

   **read opens pictures, PDFs and notebooks too** (owner item 1, 2026-11-08), like
   Claude Code's Read ("reads images (PNG, JPG, …) and presents them visually",
   PDFs "via the pages parameter (max 20 pages per request; required for PDFs over
   10 pages)", and "Jupyter notebooks (.ipynb) as cells with outputs"). Grok takes
   only JPG and PNG pictures, and a tool answers only in text (xAI's docs), so the
   read tool (`container/coder-tools.mjs`, as `dev`) makes any other picture a PNG,
   and a big one smaller (2000 on its longest side, like Claude Code's, with how to
   map a place on it back to the real picture; then smaller should it not fit
   in what the machine passes on), through ImageMagick fed on stdin with the kind
   named, never a file name; a PDF gives each page's text (poppler's `pdftotext`)
   and draws every page (`pdftoppm`, 1400 on its longest side) as a picture too,
   like Claude Code's Read (on a computer without poppler, each page's text from
   pdf.js, kept in `container/vendor/pdfjs`, and the stored picture of a page with
   little or no text: `container/coder-pdf.mjs`), the pages sharing the read's room (`PICS_BUDGET`, 6 MB;
   one picture at most `PIC_ONE_MAX`), which Coder's machine passes on for a file
   tool (`TOOL_OUTPUT_MAX`, 8 MB; a command's output keeps 1 MB); a notebook gives its
   cells, printed text, results, errors and plots. The pictures follow a mark
   (`PICS_MARK`, which has a NUL in it, so no text file can hold it) that the
   agent takes only from read's answer: Grok gets the read's text as its answer,
   then, after the round's answers, a note from Coder's app with the pictures
   attached. A read shows at most 20 (`PICS_PER_READ`: a PDF read's pages) and a job
   keeps at most 24 attached (`PICS_KEEP`), and at most 18 MB of them (a request to
   Grok through Coder's server is at most 30 MB); the saved chat keeps a
   note in their place, and they never count toward a long job's summary.
   `test/read-check.mjs` tries it in Coder's own image (the machine check).

   **@-mentioned files go into the message** (owner, 2026-11-08: "add all of
   that"), like Claude Code's @, which "includes the content of the file in the
   conversation when it fits the Read tool's token limit": before Coder starts,
   Coder's app reads each `@path` of the owner's message (`mentionedPaths` and
   `mentionNote` in `container/coder-agent.mjs`; at most 10, about 100,000
   characters in all) and adds a note from the app right after the message: each
   file whole with its folder's instructions, a picture shown, a folder as its
   listing (the `listing` tool), and a file too big for one read named only. A
   path that is not a file of the project (a package name like `@types/node`) is
   left alone; a job from GitHub reads none. Each shows in the chat as a step,
   "Read src/app.js (@-mentioned)". The Worker still names the paths in the
   message (`fileMentions`). Notes from the app carry `appNote`, so a long chat's
   summary never counts one as the owner's message.

   **Right after a summary, Coder re-reads up to five files** it was working on
   (read, changed, viewed with a command, or @-mentioned), the most recently
   changed first, like Claude Code ("Right after compaction, Claude Code re-reads
   up to five of the files"; `rereadFiles`; the `mtimes` tool gives their times):
   each up to 20,000 characters (about 5,000 tokens), a bigger one only named as
   a "Referenced file". Files the kept steps read already, pictures and files
   that are gone are skipped, and so are pictures, PDFs, notebooks and binary
   kinds (`notTextKind`), before they are read; the files read again come to at
   most 10% of the room. After a job's own summary they go with the summary
   message. A summary made between messages (`/compact`, a long chat summarized
   before a job, Rewind's summaries) names the files its part worked on
   (`filesTouched` in `container/coder-compact.mjs`, kept as the summary's
   `reread`), and the next job reads them again, once, in a note from the app
   after the owner's message.

   **A PDF's own page count is not trusted** (Claude Code 2.1.317: "Fixed a PDF's
   own metadata being able to make Read and @-mentions under-count its pages"):
   poppler goes by the count the file states, so the read tool also counts the
   pages themselves with pypdf (on Coder's machine), and when the two differ it
   reads a mended copy (`PDF_PAGES_PY`): a PDF that says 3 pages but has 12 reads
   as 12; one whose count is too high (poppler gave up) reads from the copy.

   **After a job's summary, Coder's instructions and memory come fresh from disk**
   (Claude Code's docs: "Project-root CLAUDE.md and unscoped rules | Re-injected
   from disk", "Auto memory | Re-injected from disk"; its 2.1.311 fixed stale
   copies): the machine builds Coder's context with `contextFor`, and again after
   a summary (`freshContext`) with the memory file and the repository's top-level
   CODER.md or AGENTS.md (`topNotes`): only files with no folder on the way, as
   Coder's commands may still run then (a folder could be swapped for a link); the
   rest stays as read before any command ran. Block-level HTML comments in the
   instruction files are left out as they load (`withoutComments`; Claude Code's
   CODER.md does the same), and a note to read the rest names the file's own line.

   **A big picture is shown smaller, and Coder is told so** (Claude Code's docs:
   "Claude may see a downscaled version of a large screenshot … crop the region
   you care about, such as with ImageMagick via Bash, and then read the crop"):
   read's answer gives the picture's real size, the size shown, and how to crop.

   **The picture a read opened shows in the chat** (the owner, 2026-11-08: "Fix
   those 3"; Claude Code shows it): read's answer carries a small copy (`thumbOf`
   in `container/coder-tools.mjs`, a JPEG at most 320 on its longest side and
   60,000 characters), which the agent puts on the step's result (`thumbs`) and the
   page shows under the step (`stepPics` in `public/coder.js`). The chat's record
   keeps it; Grok never gets it.

   **The owner's pictures are saved as files Coder can open again** (Claude Code
   2.1.275: pasted and attached images "are now saved where Claude can open them
   as files"): each picture of the owner's message goes to the project's
   `.coder-pictures` folder (`save_picture`, named by when it was sent, the newest
   50 kept), which is never saved to the branch (`NEVER_COMMIT` in
   `container/server.mjs`), and a note added to the owner's message says where.
   Not in a job from GitHub.

   **The @ list puts file-name matches first** (Claude Code 2.1.280): a file whose
   name starts with what was typed, then one whose name has it, then one where only
   a folder matches (`rankMentions` in `public/coder.js`).

   **Text read opens:** UTF-8, and UTF-16 with a byte-order mark (Claude Code
   2.1.299; edit changes them as UTF-16 too). Pictures are made sRGB (a CMYK JPEG too).
   `file_path`, Claude Code's own name, is taken for `path`. Besides the project,
   the file tools may use a scratch folder, `/tmp/coder-scratch` (`SCRATCH`), for
   crops and conversions, which is never saved to the branch. The programs a read
   runs (ImageMagick, poppler, Python for a PDF's pages) never start in the
   project's folder, and Python runs isolated (`-I`), so a read never runs the
   repository's code.

   **What read refuses, as Claude Code's Read does:** a folder ("list what is in
   it with glob, or a command such as ls"); a file whose kind is binary by its
   name (`.zip`, `.xlsx`, `.parquet`, `.heic` and others: `BINARY_KINDS`), with a
   command or script that reads that kind; any other file with a NUL byte in its
   start; a pipe or a device; a path or pattern with a null byte.

   **A command that changes a file Coder read says so** (owner, 2026-11-08: "Yes
   do that too"; Claude Code's docs, "Context Claude Code adds on its own": "A note
   when a file Claude read earlier changes on disk"). The docs say no more, so
   Coder does what Claude Code was seen doing: its own commands got "[This command
   modified 1 file you've previously read: … Call Read before editing.]", and in
   the owner's two tests in Claude Code, a file changed by a command in the
   background, then between messages, got no note at all. For each text file
   Coder reads, writes or edits (up to 256 KB; at most 100 a chat, the oldest let
   go first) the file tools keep its time, size and a fingerprint of its bytes (no
   copy) in the chat's own folder beside its memory (`/srv/coder-memory/<chat>.seen`,
   made by root and handed to `dev`, kept between messages: `CODER_SEEN_DIR`). After
   each command, the `changed` tool says which of them changed (`changedFiles` in
   `container/coder-agent.mjs`), and the command's result ends with "[1 file you
   read before changed while this command ran (another program's change can be
   among them): a.js. Read it again before editing.]" (2026-12-14: no longer "This
   command changed …", as Claude Code 2.1.293's note says "the listed files changed
   while the command ran, which can include writes by other processes"). A file
   outside the chat's folder is followed the same way: it is said to be "(deleted
   or moved)" only when it is really no longer at its path, and its read is
   remembered otherwise (before 2026-12-14 every outside file was reported deleted
   after the next command, and the next edit said it had not been read). What
   changed any other way (a command in the background; between messages, an undo
   or a rewind) gets no note, and is taken in first so it is never put down to
   Coder's next command. Coder's own writes and edits are no news, and a file only
   touched (the same bytes) is no change. A file a command showed (`cat`, `head`,
   `sed -n 'X,Yp'` … on one file) is followed too, as Claude Code counts it as read
   (tried side by side, 2026-11-08). Beside each file's fingerprint, each line's own
   short one (8 characters, never its text), so Grok also gets, after that round's
   results, the lines the change touched (8 either side, numbered as read numbers
   them; past 8,000 characters, "The changes are not shown here"), as Claude Code's
   second note gives them ("Note: … changed on disk since you last read it … Here are
   the relevant changes (shown with line numbers)"). The chat never shows that note.

   **Read gives whole lines, never cut**, as Claude Code's does (a 20,000-character
   line came back whole, tried side by side; Coder cut every line at 2,000
   characters before). A line too big for one read by itself is left for a read of
   its own, which says so, with allow_large and a command to see part of it.
   A file that is not valid UTF-8 (an old encoding such as Windows-1252) gets
   Claude Code's note after its lines: its undecodable bytes show as U+FFFD, and
   edit and write would save that over them, so change it with a command that keeps
   its encoding (iconv), or ask the owner about converting it (`NOT_UTF8_NOTE`).

   **Write has Claude Code's checks** (tried side by side with Claude Code's own
   Write): it won't replace a file Coder read only part of (a PARTIAL view) or a
   notebook it hasn't read ("… has not been read yet. Read it first before writing
   to it"); it won't replace a file that isn't valid UTF-8 (nothing is written; a
   command that keeps the encoding, or asking the owner, or deleting it first); it
   keeps a UTF-16 file UTF-16; and it refuses a path that is a link, naming its
   target. A new file, or a plain one not read, is written as before.
   Second pass (each tried for real with Claude Code's own Write): it won't replace
   a file that changed since Coder read or wrote it and hasn't been shown again
   ("… has been modified since read … Read it again before attempting to write it";
   only its time changing is no change, and the note after that round counts as
   showing it, so a write in the same answer as the command that changed the file
   is refused, as in Claude Code); a file read only in part stays so after `cat` or `head`; a UTF-8
   byte-order mark is kept; a folder is named as one; and it answers in Claude
   Code's words ("File created successfully at: …" / "The file … has been updated
   successfully.", then "(file state is current in your context — no need to Read
   it back)"). Docs pass: an instruction file Coder's app showed only in part (its
   note "[… goes on …: read the rest of it with the read tool, from line N]") is not
   written over until it is read all at once ("You were given only the start of this
   file …"; the agent marks it from that note, `SHOWN_START_RE`); a null byte names
   the tool ("write path cannot contain null bytes …"); and a link on the way in a
   loop or leading nowhere is refused before any folder is made ("where it leads on
   disk could not be determined …").
   What Claude Code's Write has that Coder's didn't: the chat shows under each write
   what it wrote (a new file's lines, a replaced file's diff, +N −M on the step; the
   tool's `show_change` and `WRITE_MARK`, read by the agent's `writeAnswer`, never sent
   to Grok); `file_text` and `file_content` are taken for `content`; a write to the
   memory file is measured against what Coder loads of it (`memoryNote`); and Claude
   Code's `.coder/security-patterns.*` files are read beside Coder's own.
   Last docs pass: write's other input names are read with Claude Code's note ("Note:
   write's parameters are named `path` and `content`. `file_path` was read as `path`.")
   and two different values for one input are refused (`writeInputs`); a file in the
   chat's other repository is named in full; the owner's values are hidden in a
   write's lines too when a chat is saved (`hideIn`). And Claude Code's protected
   paths (`.husky`, `.vscode`, `.envrc`, `.npmrc` …, `PROTECTED_DIRS`/`PROTECTED_FILES`):
   write asks the owner first on a card (event `writeask`; Allow sends "I allowed
   Coder to change <path>.", which lets that file through for the chat); from GitHub
   they are not written.
   After each write of a JavaScript, TypeScript or Python file, the language server
   reports the new errors and warnings (`newProblems` in `coder-lsp.mjs`): to Grok as
   Claude Code's "new diagnostics" note, to the chat as "Found 2 problems in cart.js".
   (Showing a write while Grok writes it can't be done: xAI sends a tool
   call whole, at the end.)

   **Edit is Claude Code's Edit** (tool 3, the owner, 2026-11-09: "Notebook for later,
   but yea do this"; tried side by side with Claude Code's own Edit, 33 ways). It swaps
   an exact piece of text (`old_string`) for the new (`new_string`), once or with
   `replace_all` everywhere, and answers in Claude Code's words ("The file … has been
   updated successfully.", "String to replace not found in file.", "Found 2 matches of
   the string to replace, but replace_all is false. …", "No changes to make: …").
   A Windows (CRLF) file is matched with plain line breaks and written back with the
   ending most of its lines have; curly quotes in the file are matched by straight ones
   and the new text gets curly ones of that kind; `\u00e9` written out finds "é". A
   file changed on disk since Coder read it is edited when the old text is still there
   once, with Claude Code's note that it holds other changes, and refused ("modified
   since read") otherwise; "(file state is current …)" only for a file read whole (a
   read of some lines is marked `part`). Not valid UTF-8 (an old encoding), a link, a
   notebook (its own tool is for later): refused, nothing written; UTF-16 stays UTF-16.
   No old text makes a new file, with its folders. `old_str` and `new_str` are taken,
   `replace_all` given as text too; files up to 256 MB (it was 5 MB). Coder's app gives
   edit what it gives write: the protected-file card (with the lines taken out and put
   in), the change under each step, and the language server's new problems.

   **A `cd` carries over to the next commands, the Claude Code way** (the owner,
   2026-11-08: "lets do it the claude code way"; Claude Code's tools reference: "the
   new working directory carries over to later Bash commands as long as it stays
   inside the project directory or an additional working directory … This includes
   commands Claude runs in response to your later messages"). Each of Grok's
   commands starts in the folder the last one left (`t.cwd` in `container/server.mjs`;
   its shell goes there itself, as `dev`, after starting in the project's folder,
   so root never enters a folder `dev` can change). A command not asked to run in the
   background prints, last, the folder it ended in (an EXIT trap that writes it in
   base64 behind `CWD_MARK` and a random part, only on exit code 0, as tried in
   Claude Code); `execIn` takes that line out of the output (found after a cut too)
   and the service keeps the folder while it is inside the project or one of the
   chat's other repositories (`cwdInside`), else goes back to the project's folder
   with Claude Code's "Shell cwd was reset to <dir>". A command in the background
   never moves it ("Session cwd remains <dir>; …" when it had a cd, `CWD_WORDS`), and
   a background command's output never shows its folder line (`noCwdMarks`). Grok's file tools get the
   folder (`CODER_CWD`): a short path counts from it, grep and glob search there and
   list from there (`searchIn`), and files are named by full path there; the chat's
   steps still name them from the project (`projectPath`), and the app's notes use
   full paths while the folder is elsewhere (`sayPath`). Grok is told the folder in
   its context (WHERE YOUR COMMANDS RUN) and in a result when it changes, and the
   file tools' `path` asks for a full path, as Claude Code's do. The job's end gives
   the folder (`result.cwd`), the Worker keeps it with the chat (`meta.cwd`) and
   sends it with the next message (`cwd`); a chat with no history starts in the
   project's folder. `CODER_BASH_MAINTAIN_PROJECT_WORKING_DIR=1` in the chat's
   environment variables (read before `safeVars`, which keeps `CODER_` names from
   the commands) makes every command start in the project's folder, like Claude
   Code's `CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR`. Folder names are told to Grok
   without control characters (`saidDir`). Tests: `test/cwd.test.mjs`.

   **Coder asks with a card of up to 4 questions** (`ask_user`; owner pick 4,
   2026-11-08; since 2026-11-14 Claude Code's AskUserQuestion word for word,
   `container/coder-askuser.mjs`): each question with a header shown as a chip, 2 to 4
   options with a one-line description, several choices when it allows, and Other
   with a box; one Skip and one Submit. The card waits inside the job, as Claude
   Code's question dialog does: the answers are the tool's result in the same turn,
   in Claude Code's words ("Your questions have been answered: …"), and Skip and Stop
   end it as the other cards do; an unanswered card pauses the job and stays open (see
   *Cards stay open until answered* below). Since the recheck of 2026-11-14 an option
   can carry a preview and the card has a Notes box (Claude Code's `annotations`:
   "selected preview:" and notes), answers run to 32,768 characters, and picks go by
   place, so an option with an empty label shifts nothing. Its input is
   checked before any hook, in Claude Code's words. On GitHub (@coder), for Gloopy
   (its own `ask_user`), or with no way to ask while working, the card still ends the
   turn and the answers are the next message. A PreToolUse hook can answer the card
   instead (Claude Code's way; pass 6 below). Tests: `test/askuser.test.mjs`.

   **Claude Code's other tools, copied** (the owner, 2026-11-14: "start fixing and
   filling in gaps on those tools" and "Do all the talk to you tools execpt for the
   notify one"; each from Claude Code's docs and, where they say nothing, its own
   program, 2.1.323 to 2.1.325):
   - *Input checks before hooks* (`coder-inputs.mjs`): a tool's input is fixed or
     refused, in Claude Code's words, before any hook or card; a fix is told after
     the call's answer as Claude Code's "Note: …". A tool's result object reaches its
     PostToolUse hooks behind `FACTS_MARK` (`printedAnswer` in `coder-tools.mjs`,
     `factsAnswer` in `coder-agent.mjs`). Tests: `test/tool-plumbing.test.mjs`.
     Since the recheck of 2026-11-14 a hook's rewrites are checked as Claude Code 2.1.325
     checks them (`coder-hookcheck.mjs`, with a Node-free copy of zod's checks in
     `coder-zod.mjs`): a PreToolUse or PermissionRequest `updatedInput` against the tool's
     schema and its own check before the call runs ("failed schema validation", "the tool
     refused"), and a PostToolUse `updatedToolOutput` against the tool's output shape
     (a mismatch keeps the real output, with Claude Code's notice). The environment
     tools and request_secret, an MCP server's tools in Claude Code, take any object and
     check it themselves when they run, after the hooks. When only a value is wrong, the
     model gets zod's raw issue list in Claude Code's format, from one source
     (`coder-zodtext.mjs`, which `coder-zod.mjs`, `coder-issues.mjs` and lsp use). A
     rewrite of lsp's input gets lsp's file check too (the check is awaited), and
     EnterPlanMode's and TodoWrite's output shapes are checked like the others.
     Tests: `test/hook-rewrites.test.mjs`.
   - *notebook_edit* (`coder-tools.mjs` `toolNotebookEdit`, batch 5): Claude Code's
     NotebookEdit, held back until tool_search loads it as Claude Code's is: one
     cell replaced, inserted or deleted by its id (or `cell-N`, which read now shows
     for a cell with none), the notebook read first, Claude Code's checks and words
     for each refusal and answer; a replaced code cell loses its outputs and run
     number; a new cell gets an 8-character id where the format has ids; written with
     one space of indent, its byte-order mark, line endings and last newline kept.
     Hooks and rules see `NotebookEdit` and `notebook_path`; `Edit(...)` rules cover
     it; Rewind tracks it. edit refuses a notebook with Claude Code's "Use the
     notebook_edit to edit this file."
   - *grep and glob* (`coder-search.mjs`): Claude Code's Grep and Glob on one ripgrep
     runner: their inputs, outputs, pages and limits, notes and errors. Since batch 5
     (2026-11-22) not among a Coder chat's tools, as Claude Code on Linux leaves them
     out ("Claude searches with find and grep through the Bash tool instead"): a call to
     one gets "Error: No such tool available: grep"; they stay in `CODER_TOOLS` for
     Gloopy, agent hooks get them (`SEARCH_TOOLS`), and runCoder's `searchTools`
     (Claude Code's `--tools` naming them) brings them back. A local chat on Windows has
     both from the start (2026-12-06; the reference: "On Windows, it's part of the default
     tool set"); Never on the Tools page takes either away. Which ripgrep runs: the desktop
     app's own copy (`CODER_RIPGREP_PATH`, `coder/desktop/ripgrep.js`) first, the one on
     PATH second; `USE_BUILTIN_RIPGREP=0` (the reference's switch) uses PATH; with
     neither, the search says so and how to fix it (`ripgrepCommand`, `rgMissingText`). Kept, the
     owner's choice: nothing outside the project and the owner's working folders.
     `.git` as Claude Code's own tools treat it (batch 6, M-a-33, tried on its real
     Grep and Glob): grep leaves the version-control folders out of a search of the
     folders around them (a glob of the call's own such as `*` takes them back), and
     searches a path inside `.git` it is given; glob lists `.git` like any hidden
     folder. A chat's `.git` is a gitfile, followed to its own git folder as the read
     tool follows it, paths shown as `.git/...`, nothing named for credentials. Since round 3 (2026-11-14) ripgrep runs inside the folder
     searched (Claude Code's `/proc/self/fd/N` and "."), so a pattern with a folder in
     it works in a subfolder; a folder Coder can't open or enter gets Claude Code's
     error; what the permission check saw of the path's links is checked again before
     the search. The working folders (`CODER_WORK_DIRS`, from the owner's working
     folders) reach every file tool, and relative deny and ask rules apply there too.
     Tests: `test/search.test.mjs`, `test/file-rules.test.mjs`.
   - *lsp* (`coder-lsp.mjs`; its servers kept for the chat by `coder-lspd.mjs`):
     Claude Code's LSP tool as its TypeScript and Python plugins run it: its 9
     operations and answers, and the servers' problems as its `<new-diagnostics>` note.
     Since 2026-11-14 the machine starts the keeper (`LSP_KEEPERS`, as the AI's user in
     its sandbox) and keeps it, and what it already reported, for the whole chat; after
     every step, whatever the tool, Coder takes what came in (`lsp_take`), and late
     reports come with the next message; the page shows "Found N problems in cart.js"
     (or "in M files"). A missing file is refused before any hook (`lsp_file`), and
     `LSP(operation:hover)`-style rules work. Tests: `test/lsp-tool.test.mjs`.
   - *web_fetch* (`coder-webfetch.mjs`; the pre-approved sites and domain rules in
     `coder-webfetch-sites.mjs`, which loads no Node module, for the Worker): Claude
     Code's WebFetch: its fetch and redirects, its Markdown, the 15-minute page cache,
     `offset`, and its reader prompt (the chat's own model at the chat's own effort,
     since 2026-11-14). Kept, the
     owner's choice: private addresses refused, and the reader's line against a
     page's instructions. Tests: `test/webfetch.test.mjs`.
   - *web_search* (`coder-websearch.mjs`): a tool like Claude Code's WebSearch, each
     search its own Grok request with xAI's web search alone, Claude Code's result
     text, and 200 searches per chat (since 2026-11-23: see the web rows below; a
     paused card's answer keeps the count),
     and Claude Code's `mode`: "standard" is one search (Coder's note says to use it by
     default), "extended" up to 8. Gloopy keeps 200 per chat, refilling about 100 an
     hour, and no mode. No other request
     carries xAI's search. Gloopy has it too. Since 2026-11-14 a call makes at most
     8 searches (Claude Code's `max_uses: 8`, as one tool call a turn over 8 turns), a
     job from GitHub has its own count, and `WebSearch(query:…)` rules match a query.
     Tests: `test/websearch.test.mjs`.
   - *The web rows* (2026-11-23, `test/cc-web-rows.test.mjs`): web_search counts 200 per
     chat refilling about 100 an hour (`/clear` starts again; a GitHub job per turn),
     takes domain lists of any length (Grok gets 5 or fewer, `hostFilter` does the
     rest) and gives each link its page's `<title>` (tools script `page_titles`);
     web_fetch sends `Coder-User (gofarther.dev; +https://gofarther.dev/)`, answers a
     page that failed in the last minute without fetching it again, adds
     `artifactRead` for the owner's artifacts, and in a GitHub job with the checker off
     denies what would ask (claude -p's Manual mode); the `web-fetch` agent reads 48,000
     characters of a page itself; `CODER_MCP_HEADERS_HELPER` (`coder-mcphelper.mjs`) adds
     a command's headers to connector calls; connector hooks get the content blocks;
     `refresh_mcp_tools` only with `CODER_ENABLE_REFRESH_MCP_TOOLS=1`; a WebSocket watch
     behind the gate looks its host up first unless `CODER_PROXY_RESOLVES_HOSTS=1`.
   - *The email check* (`coder-privacy.mjs`, Claude Code 2.1.325's): the account's
     email beside what names a client (a User-Agent, identity=, a From: header, …) is
     refused in Claude Code's words, in bash, monitor and powershell calls and up to 8
     scripts they name, in what write and edit put in a file, in a web_fetch address,
     in connector calls, and (since the afternoon) in the environment tools and
     request_secret, which Claude Code's check reads as its claude-code-remote MCP tools
     (`REMOTE_TOOLS`; Coder is told its own tool's name). Tests: `test/email-check.test.mjs`.
   - *Tool search* (`coder-toolsearch.mjs`, Claude Code's ToolSearch; the owner: "yes
     start on that"): Coder's chats hold back the tools Claude Code defers (lsp,
     web_fetch, web_search, monitor, stop_job, todo_write, the task tools, enter_plan_mode,
     exit_plan_mode) and connector tools not marked alwaysLoad. A note after the owner's
     message names them; `tool_search` (select:, keywords, +word; max_results 5) names
     the tools it loaded in Claude Code's words, each definition going once, in the
     request's tools (round 3), and a loaded tool stays for the chat (the
     next message, a paused job, every summary). bash, read, edit, write, grep, glob,
     ask_user, the environment tools, request_secret and Coder's own tools are always
     sent. `ENABLE_TOOL_SEARCH` (true, false, auto, auto:N) in the chat's environment or
     the repo's `.coder/settings.json` env; GitHub jobs use it too; Gloopy has its
     own, connector_search and connector_use ("A Mate's app tools"). Round 3: no cap on connector tools (xAI's 350 a request when tool
     search is off); a loaded tool whose connector left stays, with Claude Code's
     words for why it can't be used; connectors waiting for sign-in or failed are named
     as Claude Code names them, and a failed one's tools aren't offered; a hook's
     rewrite of the result is checked; `ToolSearch(*)` is the whole tool;
     `CODER_MAX_MCP_DESCRIPTION_LENGTH`. Since 2026-11-15 (the owner: "make sure the cost is right ABOUT the tools, only
     calling them when necessary") the environment tools and request_secret are held back too (`DEFERRED_TOOLS`), about
     8,400 of the 13,000 tokens of tools every call carried; Claude Code's cloud sends its remote tools upfront, Coder
     doesn't, for the cost. Tests: `test/tool-search.test.mjs`.
     Gloopy too since 2026-11-15 (the owner: "yes fix it too"): its jobs hold back pay, options, vault, schedule,
     monitor, stop_job and request_secret (`GLOOPY_HELD_BACK` in `gloopy-agent.mjs`, given by the machine with Gloopy's
     own jobs, not its helpers'; runCoder's `holdBack`), about 3,200 tokens lighter every call with tool_search's own
     ~350. The same note and tool_search; a loaded one stays for the chat (its record, kept by summaries); Gloopy's one
     long chat switches at its next message. A held-back tool called before it was loaded runs when its input fits its
     definition (top level: required inputs, types, listed values), as Claude Code runs a deferred tool's call its schema
     accepts, and is refused otherwise with Claude Code's InputValidationError and its note to load it first
     (`heldBackRefusal`). Its connectors have connector_search and connector_use instead. Tests: `test/gloopy-holdback.test.mjs`.
   - *Calls side by side* (`coder-parallel.mjs`, round 3): a reply's consecutive calls
     of Claude Code's concurrency-safe tools (read, grep, glob, lsp, web_fetch,
     web_search, read-only commands and connector tools, and the others it marks so)
     run together, each with its own checks, hooks and card; any other call runs alone,
     in order; results go back in call order. Gloopy keeps its run-ahead. Round 5: each
     call's PreToolUse hooks start with its group; a No, Stop or a pause keeps the
     results that already came back, and the other calls get Claude Code's interrupt
     texts (REJECTED; STOPPED_RUNNING for one still running when Stop came); calls
     answered before a pause are not run again when the owner answers; read, write and
     edit calls a deny rule blocks are refused before hooks, as Claude Code's
     validateInput refuses them; PowerShell runs alone, as in 2.1.325. Tests:
     `test/parallel.test.mjs`.
   - *Connectors' questions* (`src/coder-elicit.mjs`, `container/coder-elicit.mjs`;
     Claude Code's MCP elicitation, round 3): Coder declares form and url elicitation;
     a connector's question during a call shows a card (fields and Submit, or Open link
     and "I'm done"; Decline), the call waits for it; the answer goes back on
     `/api/coder/mcp` (`{answer}`); nobody to answer means cancel; hooks
     `Elicitation` and `ElicitationResult`. Round 5: a question's
     `_meta["anthropic/permissionDisplay"]` titles its card; `roots/list` is answered
     with the chat's working folders; a connector task that asks for input is cancelled,
     as in Claude Code's cloud; a broken answer stream is taken up again with
     Last-Event-ID; MCP 2025-11-25 (servers on versions back to 2024-10-07 still work).
     Tests: `test/elicit.test.mjs`, `test/connectors.test.mjs`.
   - *task_create, task_get, task_list, task_update* (`coder-tasks.mjs`) in place of
     `todo`: Claude Code's four Task tools, as its cloud sessions have them; one list
     a chat, kept beside its memory; TaskCreated and TaskCompleted hooks. Gloopy
     keeps its `todo`. `CLAUDE_CODE_ENABLE_TASKS=0` gives Claude Code's TodoWrite
     (`todo_write`) instead, and `CLAUDE_CODE_TASK_LIST_ID` names the list; the page
     titles it "Tasks n of m done", in the gray card a Mate's has too (2026-12-31). Tests: `test/task-tools.test.mjs`, CS64 in `test/cards-same-1231.test.mjs`.
   - *Plan mode and exit_plan_mode* (`coder-plan.mjs`, its words, tool and checks;
     `coder-plan-file.mjs`, the plan file, for the machine only, so the Worker loads
     no Node module through `coder-perms.mjs`): each chat's plan file beside its
     memory, never in the project; plan mode's full reminder; the card shows the
     file's plan, which the owner can edit before approving. Since 2026-11-14:
     *enter_plan_mode*, Claude Code's EnterPlanMode (no card, the chat goes into Plan
     as the mode menu would; not from GitHub); the plan card sends its words with every
     Yes; after a summary the plan file is put back once; `plansDirectory` is read; and
     exit_plan_mode is not offered under denyInsteadOfPrompting. Tests:
     `test/plan-mode.test.mjs`.
   - *request_secret*: Claude Code's request_credential, its description and inputs
     word for word; the card waits in the turn ("saved", and Coder retries; a
     decline is "Denied by owner"). Since 2026-12-31 one gray card for Coder and a
     Mate (`keyCardHTML`): one box for the key, where it is kept, Not now and Save;
     the name, type, header and prefix are under Details in Coder's (open when no
     name came), and go along unseen in a Mate's. Tests:
     `test/request-secret.test.mjs`, `test/cards-ask-1231.test.mjs`.
   - *The cloud environment tools* (get_environment, update_environment,
     create_environment, switch_environment, list_environments), their approval cards,
     the Worker's `/environments`, `/projects/:id/env`, `/projects/:id/environment`
     and `/projects/:id/envchange` routes and the Environment window's code were
     **deleted on 2026-12-05** (the owner: "delete the cloud stuff. Delete it."; Coder
     is local only). What is left: the settings store (`src/coder-environments.mjs`),
     read by Gloopy's keys, the key card's route and the paused cloud turn;
     `request_secret` (Gloopy uses it), still seen by hooks and rules as
     `mcp__claude-code-remote__request_credential`; the runner's calls to Coder's
     server (`container/coder-servercall.mjs`, `src/coder-envapi.mjs`), which a local
     chat uses to publish a page. An old cloud chat's environment steps show as a
     plain past line. No stored data was deleted. (The routes and the page's form are back
     for cloud chats since 2026-12-24, not the AI's tools: "Coder's cloud chats", Environments.) Tests:
     `test/no-cloud-env-1205.test.mjs`.
   - *Cards stay open until answered* (`coder-park.mjs`; Claude Code: "Questions stay
     open until you answer them"): a permission, plan, question or key
     card that has waited 5 minutes (the owner: "5 is fine") pauses the job, saved with
     the call it waits on (`parked.json`); the owner's answer, whenever it comes,
     starts a job that takes the turn up at that call; messages sent while the job still
     runs wait in the queue; once it has paused, a message closes a permission or plan
     card with Claude Code's "[Tool call not completed: …]" and is answered at once
     (round 3); Stop, Rewind and Undo close the card. Gloopy and GitHub jobs keep the
     old wait. Tests: `test/cards-park.test.mjs`.
   - *A fixed system message* (round 3, Claude Code's prompt caching): the mode texts
     go into the chat as notes (plan mode's reminder in full the first time and every
     5th, a short line between; Auto's once; Exited Plan/Auto Mode), so a mode change
     doesn't make Grok read the whole chat again at full price. Words typed with a Yes
     reach Coder as typed, after the round's results. Round 4: the system message is
     only Coder's instructions (and the GitHub note in GitHub jobs) for the whole chat;
     the context (CODER.md, memory, the working folder, the environment, the date) goes
     into the chat as notes (`coder-context.mjs`): all of it at the first message, then
     only what changed; instruction files are told again after the machine restarts or
     a summary, as Claude Code's. Coder's own Accept edits note is gone. Tests:
     `test/plan-mode.test.mjs`, `test/context-cache.test.mjs`.
     Gloopy too since 2026-11-15 (the owner: "yes pls"): its machine gives its context as
     pieces (`gloopyContextPieces`, keys in `GLOOPY_CONTEXT_KEYS`: its notes about the
     owner "i:", told again after a restart or a summary; the time of day, schedules,
     permissions and the rest "s:", told when they change; the recap after a break "e:"),
     so its system message is `GLOOPY_SYSTEM` alone; its saved chat keeps each answer
     whole (pictures still left out: a screenshot comes with every browser step); and the
     Worker keeps each message's `usage`, as Coder's. A helper's context (a text) stays
     in its system message. Tests: `test/gloopy-cache.test.mjs`.
   - *Hooks and cards* (round 4): `mcp_tool` hooks call the chat's connectors through the
     Worker (`/api/coder/mcp` `{hook}`), as Claude Code's; a card shows at once while its
     PermissionRequest hooks run, and the first answer wins ("· by your PermissionRequest
     hook"); where no one can answer, those hooks still run before Coder refuses. Tests:
     `test/hooks-race.test.mjs`.
   - *Long output and file kinds* (round 4, Claude Code 2.1.325): a command's long output
     is saved to a file with Claude Code's preview (first 500 and last 1,500 characters,
     or the first 2KB); write and edit refuse UTF-16BE files and files with NUL bytes;
     read refuses Claude Code's 121 binary file types in its words (Coder still shows
     .bmp and .tif pictures); the shell setup lines are Claude Code's. Tests:
     `test/fix4-bash.test.mjs`.
   - *Round 5, the leftover differences* (the owner: "Yes pls"): read, write, edit, grep
     and glob cards in Claude Code's words ("Coder requested permissions to read from
     …"); question-card previews over 2,000 characters held back with its line; "Exited
     Auto Mode" only when Auto ends; the plans-folder warning only in the machine's log;
     the plan card's "with a changed input" only when a hook changed it; the
     Environment window's Description row (`POST /projects/:id/env {description}`). A
     hook's `if` on a file tool counts from the folder Coder's commands are in and
     compares the whole path (Claude Code's akt); a search of the project under a
     `Read(**)` deny rule runs and finds nothing; commands that write the chat's own plan
     file don't ask. Tools a chat's first request carried stay in its requests
     (`toolsDeclared`), as Claude Code keeps them; web_fetch's card for a site offers
     "Yes, and don't ask again for <site>" (PermissionRequest hooks see it). Tests:
     `test/file-rules.test.mjs` (CD382m-p), `test/askuser.test.mjs`,
     `test/permissions.test.mjs`, `test/env-tools.test.mjs`, `test/tool-search.test.mjs`.
   - *Round 6, Claude Code's way on the open questions* (the owner: "do what claude code does"): after a No or Stop
     the record gets "[Request interrupted by the owner for tool use]" after the round's results ("…by the owner]" when
     Stop cuts Grok's answer, which is dropped; an owner's `!` command keeps its input, not its output); the checker's
     10th no-verdict in a row stops the turn as Claude Code's permission-stop (calls not started: SKIPPED_BY_CHECK;
     running commands moved to the background); auto mode's limits (3 blocks in a row, 20 a chat) ask about the blocked
     step in its words instead of pausing; denyInsteadOfPrompting counts checker refusals (20 end the turn). read, write
     and edit run Claude Code's validateInput checks before hooks (path, pages, no-change, deny rules, binary kinds,
     device files, FIFOs, "Did you mean …?", read-first, .coder/settings*.json validation, secrets in Coder's memory
     file: `coder-secretscan.mjs`, Claude Code's 52 rules) and a `file_check` step for write/edit's own checks; BMP and
     TIFF refused. Paths resolve as Claude Code's (`toolPath`: trimmed, `~`); hooks get full paths (`hookPath`), the
     PostToolBatch hook the model's own calls; a hook `if` with content on WebFetch/WebSearch never matches; PowerShell
     plan-file writes exempt (`psPlanFile`). Cards in Claude Code's words (rule, plan mode, protected file, hook ask,
     WebSocket; `told` carries the ask where no one can answer); no "permission mode is now" note. Connectors: Claude
     Code's `server/discover` probe and MCP 2026-07-28 (`src/coder-mcp-era.mjs`), found once when tools are read and kept
     as `era`, dropped where Claude Code reconnects; an expired session's call resent once; no MCP tasks (Claude Code's
     cloud runs none); display names on cards; Needs approval asks in every mode and no allow rule or PreToolUse allow
     skips it. Tests: `test/fix6-flow.test.mjs`, `test/words6.test.mjs`, `test/file-rules.test.mjs` (R6R1-6),
     `test/elicit.test.mjs` (EL21-31), `test/tool-search.test.mjs` (TS33).
   - *Coder's logo* (`public/coder-logo.js`, `public/coder-logo.css`): a typewriter
     drawn in SVG, in Coder's tab, its chat's bar and its empty chat; it types while
     Coder's open chat runs, and one line on a hover or a click. Made more real the
     same day (the owner: "lets make it a bit more real, like more present"): light and
     shade as shapes of their own (no ids, so no gradients), a shadow and feet, the
     knobs' grips, the ribbon spools and type basket, a ribbon that lifts as each bar
     strikes (`clg-rb`), and typewriter letters drawn as strokes, every line "fix bug"
     so a line ends as the drawing began. Red with a gold type bar since then (the owner's
     pick of four colours). Tests: `test/coder-logo.test.mjs`.

   **Permission modes** (owner, 2026-11-09: "lets build the permission things", with
   the Claude app's Mode menu), like Claude Code's cloud sessions: Auto, Accept edits
   and Plan, in a menu beside the model and effort (Ctrl/Cmd+Shift+M, then 1–3), kept
   per chat (`meta.mode`; new chats start in the last pick other than Plan) and
   changeable while Coder works (the machine's `/mode`, from Coder's next step on).
   `container/coder-perms.mjs` decides each step, with Claude Code 2.1.319's own
   read-only lists (each command's safe options) and its rules (`Bash(npm test *)`,
   `WebFetch(domain:…)`; deny, then ask, then allow; kept per repository on the
   owner's account, `rulesOf`). Auto runs everything with Coder's own checks; Accept
   edits runs reads, file edits and `mkdir`/`touch`/`rm`/`rmdir`/`cp`/`sed -i`
   inside the project and asks for any other command (`mv` too, each time, since
   2026-12-14, as Claude Code 2.1.340; a rule such as `Bash(mv *)` still runs it), and for a web page that is not
   one of Claude Code's pre-approved documentation sites; Plan asks for anything that
   changes something and ends with `exit_plan_mode`. A question is a card the step
   waits on, inside the job (`deps.ask` on the machine, the owner's answer through
   `/answer`): Yes, "Yes, and don't ask again for …", "Yes, and switch to auto mode",
   No (a note can go with it; No alone ends the job, with Claude Code's words). A
   plan is approved with "Yes, and use auto mode" or "Yes, auto-accept edits", and
   Coder goes on in the same job. Protected files, very long commands and, outside
   Auto, dangerous removals use the same card. Tests: `test/permissions.test.mjs`.

   **Three more of Claude Code's Bash behaviors** (owner, 2026-11-09: "Yes do that"),
   each turned on by the environment's variables under Coder's names:
   - The **5 GB stop** holds in the background too: the machine counts each command's
     output as it passes and kills one past 5 GB (exit 137), with Claude Code's line
     "Command killed: output file exceeded 5GB" at the end of its output (`SIZE_KILLED`).
   - **`CODER_TOOL_MEMORY_LIMIT`** (Claude Code's `CLAUDE_CODE_TOOL_MEMORY_LIMIT`, e.g.
     `4G`; `0`/`off` turns it off): one memory cgroup per chat (`coder-bash-<project>`,
     made as Claude Code makes its own, `toolMemoryCgroup`), and every command of the
     AI's and the owner's `!` starts in it through Claude Code's `sh` wrapper
     (`CG_WRAP`). No cap when it cannot be set up; the machine's log says why.
   - **`CODER_DISABLE_FILE_MENTIONS=1`** (Claude Code's `CLAUDE_CODE_DISABLE_FILE_MENTIONS`): @-mentioned files are
     not read into the message; Coder gets their paths with a note to read them itself, so PreToolUse hooks run.
   - **`CODER_BASH_EDIT_DIFF=1`** (Claude Code's `CLAUDE_CODE_BASH_EDIT_DIFF`): the files
     a foreground command changed, under its step ("Updated src/cart.js +1 −1" with its
     lines; up to 5 files, the others by name). Taken before and after the command by
     the tools script (`snap`, `snapdiff`), as the AI's user, with a private index and
     object folder, so root's git folder is only read. None for a read-only command,
     one in the background, or a git command that moves the work tree.
   Whatever root starts for the AI's commands is named in full (`NSENTER`, `SETPRIV`
   in `container/coder-room.mjs`): the AI's PATH starts with folders the AI can write.
   Tests: `test/bash-last3.test.mjs`.

   And the last of them (owner, 2026-11-09: "anything else from the batch docs ?"):
   background commands of a chat idle for 30 minutes are stopped under critical memory
   pressure (`checkPressure`: the kernel's memory stall over 7.5% of the time, and
   MemAvailable under 10% and under 4 GiB; `CODER_DISABLE_BG_SHELL_PRESSURE_REAP=1`
   turns it off); `CODER_SHELL_PREFIX` wraps each command (`shellPrefixOf`); the effort
   level is `GOFARTHER_CODER_EFFORT` in each command's environment; and the permission
   checks read a `"$PWD/…"` word as that path and judge each part of a command from the
   folder it runs in (`c.dir`, unknown after a `cd` in a subshell, function or `$(…)`).
   Tests: `test/bash-final.test.mjs`.

   A third pass through the docs (owner, 2026-11-10: "Ok yes do that"): a command's
   writes are checked where they really land, links followed (`realPath` and `leadsTo`
   in `container/coder-bashcheck.mjs`): one through a link to a protected file is asked
   about in every mode, one through a link out of the project too (card kind `link`;
   an allow rule approves a file command, never a redirection's file). Each of the
   chat's commands carries a mark (`GOFARTHER_CODER_TASK`, `TASK_MARK` in
   `container/coder-freeze.mjs`): a stop ends every process carrying it (`endMarked`),
   and the end-of-job sweep keeps a running command's marked processes even outside
   its process group (`keepMarks`). Deny and ask rules can name one of the call's
   settings, `Bash(run_in_background:true)`, `Bash(timeout:*)` (`settingSpec`);
   `Bash(command:…)` never matches (kept with Claude Code's warning since the side-by-side, below). In Accept edits and Plan these ask
   too: a loop over one of the shell's own variables (`shellVariable`), an operator
   with nothing after it (`dangling`), an exec wrapper or `find` action an exact rule
   doesn't name, Docker pointed at another daemon, and a redirection to a wildcard
   name or a `<` read after a `cd`. Tests: `test/bash-pass3.test.mjs`.

   A fourth pass (owner, 2026-11-10: "Ok do that too"): seven more commands Claude
   Code 2.1.321 runs without asking in Accept edits and Plan, each with its checks
   (`lsof`, `ss`, `tput`, `fd`, `fdfind`, `docker logs`, `docker inspect`;
   `otherDaemon` is Claude Code's full list of flags that point Docker at another
   machine). And Claude Code's optional read block
   (`permissions.blockReadsOutsideWorkingDirectories`), here the environment's
   `CODER_BLOCK_READS_OUTSIDE_WORKING_DIRECTORIES`: with it on, a bash command (Claude
   Code: a recognized file-reading Bash command) that reads outside the project (links followed), or one whose reads can't be traced (a
   second `cd`, a subshell, a computed or wildcard path, inline or stdin code, a
   setting in front, an unsafe `sed` script), asks in every mode (card kind
   `readblock`, `readBlockWhy` in `container/coder-perms.mjs`, with each command's own
   rule for which words are paths, `READ_PATHS`); and `read`, `grep`, `glob` and
   `lsp` outside the project are refused (`READ_BLOCKED`). Coder's own folders (the
   background logs and saved long outputs, `ownDirs`) and Coder's memory file stay
   readable. As in Claude Code, PowerShell commands are not covered by the block:
   their reads outside the project still ask in Plan and Accept edits, and go to the
   checker in Auto. Tests: `test/bash-pass4.test.mjs`, `test/readblock-memory.test.mjs`.

   A fifth pass (owner, 2026-11-10: "go check again trhe docs", then "so?"), from
   what Claude Code 2.1.321 does before each command and its docs' error reference.
   Every command starts with `commandPrefix` (`container/server.mjs`): the shell
   snapshot, `shopt -u extglob` (`EXTGLOB_OFF`, so `!(…)` stays a syntax error, as
   Coder's checks read it), and `pkill`, `pgrep` and `pidwait` that add procps'
   `--ignore-ancestors` (`PROC_WRAPPERS` in `container/coder-checks.mjs`: before,
   `pgrep -f x` found the command's own `bash -c` shell, and `pkill -f` ended it).
   The old refusal of `pkill node` is gone (the sandbox can't see Coder's service).
   Commands get `GIT_EDITOR=true` (before the owner's variables, so theirs wins) and
   `AI_AGENT=gofarther-coder` (`AGENT_MARK`). Rules: Claude Code's errors for a
   malformed rule (`ruleProblem`), and its warnings for one it keeps
   (`ruleWarning`: an allow rule's `*` before the command's own word, `starBeforeCommand`;
   `*` mixed with a trailing `:*`; a `:*` not at the end), shown in the rules list; a
   trailing `…:*` is a literal prefix (`bashSpecMatches`). And Claude Code's privacy
   check: a command holding the account's email with a User-Agent setting is refused
   (`namesUserAgentWithAddress`, `ACCOUNT_EMAIL_REFUSED`); the Worker sends only the
   address's length and SHA-256 (`emailMark`). Tests: `test/bash-pass5.test.mjs`.

   The side-by-side with Claude Code 2.1.322 itself (owner, 2026-11-10: "test it with
   claude code and coder", then "ok do that": copy Claude Code exactly). Every reason a
   command asks is Claude Code's own sentence, seen from it running the same commands
   (`PARSE_ERROR`, `VAR_UNCHECKED`, `blockedWhy`, `needsWhy`, `sensitiveWhy`,
   `linkOutWhy`, `MULTI_PARTS` … in `container/coder-perms.mjs`, with "Coder" for
   "Claude Code" and Coder's setting names), in its order: a sensitive file first, then
   more than one `cd` (`MULTI_CD`, which now asks too), then one part's reason or the
   list of parts that need approval. The card shows that sentence alone. A read outside
   the project (`cat /etc/hostname`, `ls ../`, `cat ~/.bashrc`, `ls $HOME/..`) now asks
   in Accept edits and Plan, as in Claude Code (`pathArgs`, each command's own rule for
   its paths; `$HOME` read as the home folder); Coder's own folders stay readable. The
   read block says Claude Code's words (`RB_OUTSIDE`, `rbUnsure`, `RB_SED`; the file
   tools: `READ_BLOCKED(path, dirs)`); code on stdin counts only when something is fed
   to it (`afterPipe` in `container/coder-shell.mjs`). Rules Claude Code keeps are kept
   (`ruleKept`, `ruleSaved`): `Bash(command:…)` and a rule naming no known tool, a deny
   or ask one with Claude Code's warning and row ("never matches", "matches no tool");
   content that starts with a name and a colon (`git:* status`) is not checked; each
   row starts with its kind ("Allow rule …"). Tests: `test/bash-side.test.mjs`. And
   with the read block on, every program's words that name a file that is there are
   checked too, as Claude Code does (`namedWhy` in `readBlockWhy`; `pathExists` gives
   the machine's view): `less /etc/passwd` asks; `xargs` and words worked out when the
   command runs ask; Claude Code's twelve exempt programs and its safe list for
   settings in front (`RB_SAFE_ENV`) and its inline-code map (`RB_RUNNERS`).

   **The auto mode checker** (owner, 2026-11-10: "yea do the paid second model too"):
   It sees commands, web fetches and web searches only; file changes (write, edit) are
   not sent to it (Claude Code on a computer skips them too; its cloud checks them).
   Claude Code's auto mode classifier, `container/coder-checker.mjs`. In Auto (and a
   job from GitHub), a bash command that the owner's narrow allow rules do not approve
   in full, and a web fetch of a page no rule or documentation site covers, is
   judged first by one more call to the chat's model (low effort, no tools), which
   answers allow or block with a rule's name (Claude Code's rule names and the lists
   its docs give: `CHECKER_RULES`). In Plan it judges the commands Plan would ask
   about (`CODER_USE_AUTO_MODE_DURING_PLAN=false` asks as before). It sees the
   owner's messages, Coder's earlier actions and the project's instructions, never a
   command's output or Coder's own words (`checkerTranscript`). A block: the command
   never runs, the step says "Blocked by auto mode · [rule] reason", and Grok is told
   Claude Code's own sentence (`autoDenied`). No verdict blocks too
   (`checkUnavailable`). After 3 blocks in a row or 20 in all, auto mode pauses: the
   owner is asked on a card and their Yes resumes it (`checkerState`, per chat, kept by
   the machine's service). Broad allow rules are dropped in Auto (`droppedInAuto`).
   The machine's service turns it on (`checker: true`); each check's cost is counted
   with the job's. Tests: `test/auto-checker.test.mjs`.
   Since 2026-11-13 (the owner: "yea do those 2 things") read-only commands wait for the checker too, as in
   Claude Code's cloud sessions, whose review runs on its server ("read-only and sandboxed shell commands
   wait for that review and are blocked if it flags them"; its 2.1.323 holds a command when any part of it
   was allowed only for being read-only, for Bash, PowerShell and Monitor): only a command the owner's allow
   rules approve in full, or an exact rule for the whole command, skips it (`partsAllowedByRules`). A job
   from GitHub with Auto mode turned off still runs read-only commands unreviewed, as Claude Code's
   "default" mode does; one that changes things is refused, and Grok is told Claude Code's words for a session
   that can't ask ("Permission to use Bash has been denied. …", `noPromptDenied`; no checker ran), the chat
   "Not run: auto mode is off in your settings, …" (`AUTO_OFF_GITHUB`, CD568). Test CD370 and
   `test/rewind-restore.test.mjs`.
4. When a job that changed files ends, Coder commits its work and **pushes**
   it to the chat's branch (owner, 2026-11-17, like Claude Code on the web,
   whose chat shows "Hook re-prompted Claude, ran a command" and commits and
   pushes after each answer that changed files; its docs: "when Claude reaches
   a stopping point, it pushes its branch to GitHub"). `pushWanted` is true
   unless the machine says the turn changed nothing (`dirty: false`). The push
   runs in the turn's save, which the page starts in the background once the
   answer is shown (`early`/`ending`), so it never delays the answer or the
   message box. A turn that changed nothing does not push. Read-only chats keep
   their work on the machine; jobs from GitHub push as before. The branch is
   also pushed mid-turn when Coder calls `push_branch`, before a pull request
   opens, before a chat is deleted, and, for commits left after a failed push,
   when the owner presses **Push** (shown next to See changes as "Push · N
   unpushed", only while something is unpushed) or by the safety net in the
   background after a turn once 5 commits (`PUSH_AFTER_COMMITS`) or 30 minutes
   (`PUSH_AFTER_MS`) are waiting. The chat then says "Pushed to the
   branch …". See changes shows unpushed work from the machine.  A **pull request**
   opens only when the user presses Create pull request in the chat (a draft with
   Draft on), or asks Coder for one, as on Claude Code. The user merges it on GitHub.
   **Pushed and opened at once, mid-turn** (2026-11-16, like Claude Code's
   cloud session, whose `git push` goes through its GitHub proxy whenever it
   runs): `push_branch` commits what is on the disk and pushes it right away
   (`pushMidTurn` on the machine, with the job's own git pass, never the
   login); `pull_request` pushes, then Coder's server opens it (draft if asked)
   with the owner's token (`prOpenNow`, action `pull_request` on
   `/api/coder/environment`) and saves it on the chat, and Coder gets its
   number, so `pr_read` can read it in the same turn. The result carries
   `midPushes` and `midNotes`: the turn's end keeps each mid-turn commit as one
   of the job's commits (Undo takes them back one at a time, the last first),
   writes "Pushed to the branch …" and "Draft pull request #N opened …" once,
   and commits only what changed after (not pushed again). Jobs from GitHub,
   read-only chats, an older machine or a failed push keep the old queued
   path.
   Coder never pushes to the main branch.
   **No look at GitHub on every message** (2026-11-16): once the chat's copy is
   on its branch and was brought up to date for it (`coder-fetched` in its git
   folder), a message uses it as it is. The Worker asks for a fresh look
   (`fetch`) only on the chat's first message, a job from GitHub, or after
   auto-fix moved the chat to another branch.

**A job keeps going when the tab is closed** (like Claude Code, 2026-11-06).
Each job goes on a watch list (`coder/running-jobs/` in Coder's storage) when
it starts. Every minute the Worker asks Coder's machine about each one, as its
owner, through the same route the page uses. That keeps the machine awake (it
sleeps after 10 quiet minutes) and saves the job when it ends: committed on its
branch (pushed when one is due), the whole chat kept. A tab and the minute's run never save a job twice
(the machine hands its end out once). A job leaves the list when it ends, or
after 2 hours (a job works for 45 minutes at most).

**And the machine never sleeps with work on it** (the old builder's way).
When it has had no request for 10 minutes, the container library is about to
stop it; first `CoderContainer.onActivityExpired` asks it (`/busy`, behind its
control key) whether a job is working or has ended without being saved, and
then it stays awake: 2 hours at most for a working job, 30 minutes for one
waiting to be saved. A machine that does not answer within 5 seconds, an idle
one, or one past those times sleeps as before (`holdDecision` in
`src/coder-watch.mjs`).

**The chat is saved as it goes** (like Claude Code, 2026-11-07). The machine
sends a job's new steps to the Worker every 3 seconds, and this job's part of
the conversation every 15 seconds, with the job's own pass
(`/api/coder/live`, `src/coder-live.mjs`). The Worker keeps them sealed
(encrypted with `CODER_TOKEN_KEY`, as the owner's values may be in them) in
parts of 200 steps until the job is saved, then deletes them. If the machine
is lost mid-job (it restarted, slept, stopped answering, or was gone when Stop
was pressed), they are put back in the chat with the owner's values hidden,
Coder is told the job was cut off and its unsaved changes are gone, and the
page loads the saved chat. Only the real service sends (`createApp`'s
`liveFetch`, given by its entry point); a machine made in a test never does.

**Gloopy's own computers** (2026-12-24, `src/gloopy-cloud.mjs`, `src/gloopy-link.mjs`, `host/`). On only with all of
`GLOOPY_ON` = `on`, `GLOOPY_HOST_URL`, `GLOOPY_HOST_SECRET` and an email (or `everyone`: all who may use Coder) in `GLOOPY_USERS`; anything else is exactly the
pause below. Coder's cloud chats have a switch of their own.
- **The link.** The Worker signs each request to the host (HMAC, two minutes, used once) and checks the host's signed
  answer; the host signs its tick the same way. `GET projects/<chat>/line` (`src/cloud-line.mjs`) gives the page (`public/wait-line.js`) a waiting chat's place in the host's line. The host answers at `/v1/gloopy/box/<path>`, `/v1/gloopy/status`,
  `/v1/gloopy/renew` and `/v1/erase` (`gloopy` is the kind of computer).
- **Several Gloopys, one computer** (`container/gloopy-chats.mjs`). Each is one chat's record with a `name`, a `look` ({ shape,
  color }: short words, the page says which there are), a `job`, one long conversation and a memory of its own
  (`coder/<uid>/<id>/memory.md`, `MINE.md` on the computer). Files, sign-ins, the Vault, settings and the notes about the
  person (`coder/<uid>/gloopy/gloopy-main.md`, `MEMORY.md`) are shared. When another Gloopy changed those notes, the next job is
  told to read them again. Routes: `/api/coder/gloopy/chats` (GET lists, POST makes), `/gloopy/chats/<id>` (GET, POST changes),
  `/gloopy/chats/<id>/memory` (POST), `/gloopy/notes` (GET, POST); deleting is `DELETE /projects/<id>`. The first is still
  `gloopy-main`, the others `gloopy-chat-<id>`; up to 50. One works at a
  time (the machine itself decides, 409 `elsewhere`); the others' messages wait in `coder/gloopy-waiting/<uid>.json`, first asked
  first. A schedule or webhook goes to the chat it was made in. A card is not carried out on a page another chat has moved.
- **No computer now** (the PC is off, all are in use, it is starting): the message stays in the chat's queue, the chat says why,
  and the host's tick sends it. A card answers 409 and stays.
- **Schedules** run on the host's tick (`POST /api/coder/gloopy-host`), no cron. Each run has a mark in `coder/gloopy-runs/`
  written before it starts, so none runs twice. A missed one runs once when the host is back (not after a week off).
- **Deleting an account** erases its computer too (`coder/gloopy-erase/<uid>.json` until the host has done it).
- Not there yet: Gloopy's browser through your own computer's internet (it answers so).
- **Its whole screen** (`container/gloopy-screen.mjs`; on with `GLOOPY_SCREEN=on`, which only the host's image sets; never in a
  local chat). Xvfb at 1280×800 with a window manager and panel, and the browser as a normal window, all run as the browser's
  user. Other programs run as `dev` with an untrusted X cookie, so they can't read or type into the browser's window. The `screen` tool is
  **not offered for now** (2026-12-28): no Mate has it or hears of it unless `MATE_SCREEN` is `on` on its machine (`screenOffered` in
  `container/gloopy-permissions.mjs`; on the Worker too, for the team's switch). With it on, it is the last option in Gloopy's instructions. It refuses the browser's window (grey in its pictures: the browser tool sees pages,
  with its covers), and its steps go through the same check and permissions as the browser's. A card for a screen step is good
  for that step once, never "always". What X refuses a program must not end it: `host/image/guest/x-quiet.c`.
- **Watching and taking control.** `GET /gloopy/screen?view=screen` streams the whole screen (made only while somebody
  watches), `/gloopy/control` with `view: "screen"` takes the owner's mouse and keys. While they have control Gloopy waits and
  gets no picture. One screen for the account, one working chat on it: the browser's sign-ins can be open on one screen only.
- **App connections** are one list for Coder and one for the Mates (`connectors/<uid>.json`, `connectors/<uid>/mates.json`; "Two sides" under Connectors), kept on the Worker and deleted with the account or the team place (`src/coder-account-scope.mjs`). Not shared:
  the computer, the browser's sign-ins, the Vault.
- **The page** (`public/gloopys.js` with `gloopys.css`, called by `coder.js` as `GL`; only when the server answers `screen: true`,
  else the older look): the sidebar (search, +, Schedule, Plugins, the first Gloopy, the others as contacts), the chat as texting,
  New Gloopy and Change, the Schedule page of all the Gloopys, and Settings' Files and Memory. A computer icon in the header opens
  the live screen at the right (`scrHTML`); a Local Gloopy has none. The Assistant's place opens Gloopy when it is there. While
  the server answers `paused` it shows the same screens to look at (`off`, `offSay`, `refuse`): nothing is asked of the server, and what
  would need Gloopy says "Gloopy isn't switched on yet". "Coming soon" is left for when the server has not said; on the website and the phone its tab shows. A new Gloopy's hello is written by `src/gloopy-hello.mjs`, no model.
  `window.gfLocalGloopys` ({ list, create, open, edit, remove }) is where the desktop app adds the Local ones; "Runs on" is asked
  only when it is there. The first Gloopy has a `new_gloopy` tool.
- **Schedules on the page:** `GET`/`POST /projects/<id>/schedules` gives every Gloopy's with its `chat` and `next`; POST `add`, `edit`,
  `pause`, `resume`, `remove`.
- **Skills**: the Mates' own list, apart from Coder's saved skills and plugins; see "The Mates' skills" below. A line each in the Mate's
  context, loaded by name with its own `skill` tool. What a skill says to do still goes through the Mate's permissions and checks.

**More: the Vault and Storage** (2026-12-28). `#glsMore` in `public/gloopys.js` opens a menu with the two pages; at a phone's width they are lines of the
list's menu (`phone-view.js`). Addresses: `/gloopy/vault` and `/gloopy/storage`.

- **The Vault** (`public/mate-more.js`) uses the same routes as before (`/signins`, `/logins`, `/cards`, `/contacts`, `/secret`, purchases and wallets). Nothing secret
  is sent to it. Logos come only from `public/logos/`, so no site is asked for its picture. The permission `t_vault` has no row any more but is still checked:
  Never and Ask hold, and the page says when it is Never.
- **Storage** (`public/mate-storage.js`, `src/mate-storage.mjs`): `GET projects/gloopy-main/storage?kind=&q=&after=` lists the account's chat files, pages and the
  cloud computer's files, 60 at a time; `?look=1` reads the computer again; `GET .../storage/file?id=c:<path>` downloads one from it; `POST {"remove": id}` deletes one.
- **How full:** the host's `/v1/gloopy/status` says `space: {diskGb, usedGb}` for a Mates' computer (`host/pool.mjs spaceOf`). The computer's own count is used
  instead when it is awake. Kept with its time in `coder/<uid>/gloopy/space.json`. An older host says no `space`: then no number is shown.
- **The computer's files:** its service answers `/files` with the ops `stored` and `remove` (`container/coder-cloudfiles.mjs`); the newest 3,000 are kept in
  `coder/<uid>/gloopy/computer-files.json`. A look never wakes the computer; a download or a delete there may.
- Tests: `test/mate-more-page-1228.test.mjs`, `test/mate-storage-1228.test.mjs`.

**The Mates' skills** (2026-12-26; `src/mate-skills.mjs`). One list for each account (in a team, for each seat): a name, when to use it,
instructions, and files. Coder's saved skills and plugins are Coder's alone and never reach a Mate; a skill a team shares reaches both.
- **Kept** in `coder/<uid>/mate-skills.json`, changed with a conditional write. Uses are in `mate-skills-used.json`, apart, so counting never
  gets in an edit's way. A file's bytes are in `mate-skill-files/<file>` and never change. A file uploaded and in no skill yet has a mark in
  `mate-skill-staged/`; it can be saved in a skill for a day, and is deleted the next time the list is read or a file is uploaded after that.
  A hundred can wait. Room is looked at again once a file's mark is there and before its bytes are, so files that come at the same moment keep to it too.
  It all goes with the account, or with a deleted team's places.
- **Limits** (`src/mate-skill-read.mjs`): name 60 characters, any language, one of each whatever its capitals; when to use it 250;
  instructions 20,000; 100 skills; 20 files in a skill, 10 MB each, 25 MB together; file names 120. Over one, the answer names it; nothing is cut.
- **Routes** under `/api/coder/mate-skills`: `GET` the list and the Marketplace; `GET`, `PUT`, `DELETE /<id>`; `POST` a new one; `POST /<id>/on`;
  `GET /<id>/files/<file>`; `POST /upload?name=` (one file, kept until it is saved); `POST /read?name=` (a SKILL.md or a zip with one: the
  form's fields and its files, or `notSkill`); `GET /market/<id>`, its files, and `POST /market/<id>/add`. A `PUT` carries the `rev` it was
  opened at: 409 with `changed` when somebody changed it since. A file is always sent as a download, never as a page that runs.
- **From a zip:** its list is checked before anything is unpacked (paths that leave it, links, sizes, how many), and unpacking stops at the size
  the list gives. A skill's files have no folders: `scripts/add.py` becomes `add.py`, and the instructions are changed to say so.
- **The Marketplace** holds Go Farther's own skills (`src/mate-market.mjs`), in the code. Add puts a copy in the person's list; an edited copy
  says "Edited by you" and no longer counts as reviewed. How many added each is in `coder-shared/mate-market/adds-<0-7>.json`, no names,
  one of the eight picked at random so many people can add at once; a person counts once for each. Nobody else can publish there yet: `upload: false`.
- **To the Mate:** a cloud turn's body has `mateSkills` (only the ones that are on); on a computer the app asks `POST /api/coder/mcp`
  `{ mateSkills: true }`. A file comes for `{ mateSkillFile: { skill, file } }`, from `/api/coder/environment` with the job's pass or from
  `/api/coder/mcp`, and only while its skill is on. An app from before asks `{ skills: true, commands: false }` and gets the same skills in the
  old shape. A use is counted from a cloud turn's steps, or by `{ mateSkillUsed: id }`; a private chat's is not counted.
- **When the skills can't be read** as a cloud turn starts, they are asked for twice more, a moment apart; then the turn goes on with
  `mateSkillsDown: true`, and the Mate is told they could not be loaded, so it can say so when one was needed. Its files stay on its computer.
  A Mate on the person's own computer uses the list it got last, and is told the same when none has come since the app started.
- **A team's skill** is read from the team each time (`team-<name>`), can be switched off for oneself, and is changed only by the team's admin.
- **In a Mate's share link** (`src/mate-share.mjs`) a skill goes as words, without its files; an unchanged Marketplace one is added from there, files too.
- **When an answer is lost:** a write of the list that fails is looked at again before its files are touched, so a skill never loses them. The same
  new skill sent again within ten minutes is the one already saved. A `SKILL.md` whose settings are over 16,000 characters is taken as an
  ordinary file.
- **On the page** (`public/mate-skills.js`): the search is the Pages one's (`foldText` in `coder.js`): capitals, accents and kinds of quotes don't
  count. An answer is waited for 30 seconds, a change 60 (`WAIT`), a file with no limit; then it says so, and a change can be sent again. A
  Marketplace skill added or deleted in another window is so here once it is opened. When a phone's keyboard leaves under 300 px, all of the
  box scrolls (`is-low`).
- Tests: `mate-skills-1226`, `mate-skills-hunt-1226`, `mate-skills-down-1226`, `mate-share-1225` (SH1b); the page: `mate-skills-page-1226`,
  `-steps-`, `-leave-`, `-real-` and, at its limits, `mate-skills-limits-1226`.

**People's skills in the Marketplace** (2026-12-30; `src/skill-market.mjs`). A person sends one of their own skills, a Mate's or Coder's; it is looked through,
somebody reads it on the admin site, and once approved it stands in the Marketplace beside Go Farther's. **Off** until `SKILL_SUBMIT` in `wrangler.jsonc` is
`on`: until then every address of it answers "not found" and the lists are as they were. The page's part isn't built yet; its addresses and shapes are
at the top of `src/skill-market-page.mjs`, and `test/fixtures/mate-skills-fake.mjs` with `send: true` answers as the Worker does.
- **What is sent is a frozen copy**: name, when to use it, what it does, the maker's name, the instructions and the files, with one SHA-256 over all of it. Changing the
  skill afterwards changes nothing in it. An approval names the version and its hash: sent again, taken back or decided meanwhile, it does nothing.
- **What was approved is what is given out.** The list, the record, the hash worked out again and each file's own SHA-256 must agree, or it isn't given. A person who adds
  one gets a copy, as with Go Farther's; a newer version reaches them only when they ask (`/update`), and one they changed is replaced only after a yes.
- **States**: in review, needs changes and not approved (both with a reason), in the Marketplace, taken down (with a reason), or taken back. A new version of a live
  one waits while the old one stays. Whoever added one keeps it, whatever happens to it later.
- **Words only, for now.** A script or anything that can run is refused (`SCRIPTS_ALLOWED` in `src/skill-files.mjs`). What may be sent: txt, md, csv, tsv, json, yaml, xlsx, docx,
  pptx, pdf, png, jpg, webp and gif, and only when all that is in them can be read: no macros, nothing packed inside, no scans, no password.
- **The check** (`src/skill-check.mjs`; no AI, nothing opened or run) gives green, yellow or red with the exact places: passwords and keys, personal details, characters nobody
  sees, orders to go around rules or hide something, sending things away, web addresses, commands, tools it names, a copy of another skill, a name that is ours or a known
  company's. A password it finds is never copied. It approves nothing, and one that could not run says so and must run before a skill can be approved.
- **Limits**: 5 waiting, 10 sent in a day, 50 different skills, 20 reports a day (the top of `skill-market.mjs`). One person can be stopped from sending, and one switch stops
  everybody. A blocked account can't send. From a team's place it isn't possible yet; adding is.
- **Added** counts once for each account, never its maker's own. **Report** makes one report for each person and skill, with the others on the admin site.
- **An account that is deleted** takes all it sent with it, live ones too. Who added one keeps the copy.
- **Told**: each decision goes to the person's devices and the open desktop app, under the switch "When a job finishes" (`notifyOwner`, `keepNews`).
- Tests: `skill-check-1230`, `skill-market-1230`, `skill-market-fake-1230`, `admin-door-skills-1230`.

**Mate's permissions** (`container/gloopy-permissions.mjs`, 2026-12-24): one list for every Mate, cloud and local, on the Permissions
page: what Mate does for the person (the kinds of step), its tools, then each connected plugin's tools, on Always allow, Ask or Never. The
page alone decides (2026-12-25): Always allow never asks, in a run nobody started just now too, but for what is in "What always asks" below. A row is one line of `TOOL_PERMISSIONS`; every
tool needs one (`mate-perms-1224` MP1), except `effort`. A plugin's choices are its connector's `perms`; unset is Ask for Mate, a tool that only reads too (2026-12-29; `permOf` with
the side in `src/coder-mcp.mjs`; Coder's reading tools start on Always allow). What runs with nobody there says what it needs: an alert (`asks` in `gloopy-watches.mjs`, once in its Mate's
chat), a live page's number, a sign-in code from email, the helpers' report. What changes while a job runs counts at its next call, for Mate and Coder (`stoppedNow` in `src/coder-mcp.mjs`, 2026-12-26): all connectors
off, one off (by the person, the team, or in the chat), a tool off or on Never is refused; one set to Ask is asked about first; a card answered late is looked at the same way (`cx-use-1226`). Two kinds start on Ask (`start`): `security` and `close` (and two rows, `ASK_FIRST`: `t_outside` and `t_codes`); the check names them, so a step it can't place still asks
nothing. When the check gives no answer twice, `plainLook` (`gloopy-check.mjs`) finds the kind by the words on the button, form and page: a row
on Ask or Never still holds (`mate-perms-1224` MP12, MP13). To change a password, `sign_in` types the present one from the Vault (`current_password_ref`) and a new one the Vault keeps first;
the old one stays beside it (`before`) and is tried once if the new one fails to sign in. Only what a person alone can do (a CAPTCHA, a
bank's check, a passkey, card details) is handed over whatever the page says. The agent reads the choice at every step: a change is
pushed to a turn at work (`POST /permissions` of the machine service and of the local runner), so it counts from its next step. An OK for a
tool holds until the job ends. With no cloud for the account, the list, the rules and the Vault still answer for the Mates on the computer
(`GLOOPY_SETTINGS` in `src/coder-routes.mjs`). Where the rest of Mate is on the page: its computer, Update, Restart and Reset in Settings,
Computer; its files and pages in Storage and its keys in the Vault, both under More in the sidebar; its web addresses (webhooks) are not offered for now (2026-12-28; `MATE_EVENTS`): saved ones go on, and their Mate lists and stops them when asked.

**What always asks** (2026-12-27; `container/mate-sure.mjs`, tests `mate-sure-1227`). Some steps ask on a card of their own even where the row says Always
allow. The card is `sure: { kind, title, lines, yes, no }` on the step's `approval` (cloud) or `permission` (this computer) event, drawn as the
ask card (`sure` in `public/ask-card.js`, 2026-12-31): a command stands in the darker box, as in Coder, also for a card from an older machine; money and passwords in a
file have their own buttons (`yes`, `no`, `clean`), the others Decline and Allow. A yes is for that one call: the server takes "always" as "once" (`answerCard`), and it is never answered by voice. Never
stays Never, a helper is refused, and a scheduled run waits on the card.
- **Deleting for good.** In the browser, on the screen, in a connected service and in a request with a saved key the check says it (`forever`: yes, maybe or no; `gone`:
  what and how many) and `decide` asks before any row, rule or site. `foreverLook` is the look at the words without AI: it decides whether a check is worth making while every
  row is on Always allow, counts where the check says nothing, and never lets "Delete forever" on the button itself be talked away. What goes to a trash follows
  the row. Commands are read by `commandForever`: outside services in the cloud; on the person's computer their files too, but not what this job made, temporary
  files, or a move to the trash. The phone's events, reminders and contacts, and Mate's own schedules, web addresses and watches: `toolForever`.

- **A program from a place that isn't known.** `container/install-source.mjs` reads a command (bash and PowerShell, no AI) for one that installs or runs something
  from an address, somebody's repository, an added package source or hidden text, also downloaded in one step and run in another. Known: the registries, the
  system's packages, the toolchain installers in the checker's ALLOW list, what the project's manifests list, and what the person named in their own words. A package a page, file or email said to
  install, and the person did not, asks too (`toldToInstall`). A run nobody started just now, or a helper, installs nothing and says so. **Coder in Auto:** when the safety
  checker stops a command for "[Code from External]" or "[Untrusted Code Integration]" (`installBlock`: as shipped, not the person's own rule of that name), the same card is shown in place of the block;
  every other block stays, Plan and Manual are unchanged, and with nobody to answer it is not installed and a note says so. Tests: `install-source-1227`.

- **Sending money** (row `transfer`, "Send money", under Buy or pay; starts on Ask, and is Never where Buy or pay is on Never until it is chosen itself). To a person or between
  accounts: Zelle, Venmo, a bank transfer, a wire, crypto, a payout, a wallet's top-up or withdrawal; a shop or a bill stays Buy or pay. The check gives who, how much and from where
  (`money`), and `container/gloopy-money.mjs` lets it go on Always allow only when the person's own words hold both who and how much (`gaveBoth`). Each one is written down as a purchase of
  kind `send` before it goes (`moneyStep`), so the spending limits count it, and the same sent again asks. Tests: `mate-money-1227`.
- **Buying through a connected app** (2026-12-29, `buyStep`; `op: "start"` with `app: true` in `src/gloopy-purchases.mjs`): the same list and limits. The price is the check's, and only
  when the call itself holds it (`priceGiven`); unknown with a limit on, it asks. Over a limit it isn't placed; a tool that asks shows its card, which says so, and Allow looks again.
  An answer that doesn't say how it went stays to be settled (`moneyWent`). Tests: `connector-limits-1229`.
- **A connector's card** shows every field, long values shortened, whom it goes to always whole (`container/connector-input.mjs`), and the kind of step (`cat`), so buying or deleting is
  never answered by voice. A No covers that person or thing, not every call of the tool (`container/mate-no.mjs`). Tests: `connector-input-1229`, `mate-no-1229`, `mate-origin-1229`.
- **A Mate's app tools: names first** (2027-01-01, `container/mate-apptools.mjs`). A Mate's request names its connected apps' tools; their full text is not in it. `connector_search` opens the ones
  it needs (by exact names, by words in any language, or an app's name for a list of its tools): a tool's text is that search's answer, in the chat. `connector_use` ({ name, input }) uses any of
  them. So the list of tools, at the front of every request, stays the same bytes in a job and from turn to turn, and the AI's saved copy of the chat (a quarter of the price) is kept. Until then up to
  80 tools were sent in full at every step, and with more, each one found joined the list, which lost that copy. Tools that are 16,000 characters or less in all (`CONNECTOR_UPFRONT_CHARS`: the
  sum from the prices is in the file) are sent in full as before, and so is one its app marks alwaysLoad. Where it costs more: a short job in a long chat that has to open a tool pays for one step more.
  A call through `connector_use` becomes the tool's own call the moment the AI's answer is in (`ownCalls`), so cards, choices, limits, accounts, hooks, steps and the chat's record only know
  the tool; `asSent` turns it back in the history the AI reads, as its calls must agree with its list. A tool is open while its text is in the chat (`isOpen`), so after a summary it is opened again.
  A tool that isn't there any more (set to Never, its app turned off or signed out) is answered with that reason (`awayWhy`), not with "no such tool".
  An input is checked against the top of the tool's text before any card, as the AI's service only does that for tools on the list. A Mate's helpers and Local Mates use the same; Coder's chats
  keep `tool_search`. Tests: `mate-apptools-0101`.
- **What an app asks in the middle of a Mate's step** (2026-12-30, an MCP elicitation, a form or a page to open; `container/mate-asks.mjs`) has its card in the Mate's chat, in the cloud and on the
  computer, for its look-up helper too, and waits at most 29 minutes inside the turn. The call the person allowed on its card is therefore made first in the Mate's next turn, by its own computer: the
  Worker keeps what was allowed (`src/mate-card-call.mjs`, `card-call.json` beside the chat) and sends only that, once. A form for a password, a code, a key or card details is never shown. No yes: not
  asked again in that turn. An older computer (no `own` on its card), an older page or an alert's own look: cancelled, and the Mate is told what was asked (`unaskedNote`). Tests: `mate-asks-1230`.

- **A site's certificate not checked** (2026-12-28; `certOff`, `certCard`, tests `mate-left-1228`): `curl -k`, `git -c http.sslVerify=false`, `NODE_TLS_REJECT_UNAUTHORIZED=0` and the like,
  in a command, a script in it or one the chat wrote. Not for localhost. A scheduled run or a helper doesn't do it and says so.
- **A password or a key in a file that leaves** (`container/mate-leaving.mjs`, tests `mate-leaving-1227`). An upload, a file in a connected service's input (its text, base64, or on the
  person's computer its path), a published page and the body of a request with a saved key are looked at here, without AI (`lookInFile`): passwords, secret keys, private keys, card numbers,
  IBANs and codes, in text, Office files, a PDF's text and zips. The card (`sure.kind` "secrets") names the file, the place and the lines, never the value; a third button, `clean`
  ("Send without it"), sends a copy of a plain text file with those parts taken out. The answer `clean` is taken only where such a copy was made (`approvalRequest.clean`). A file given to the
  person in their own chat is not looked at. Known examples, blanks and code that only names a password field don't count (`STAND_IN`, `IS_CODE`).

**What something it read ordered** (2026-12-27; `container/mate-origin.mjs`, tests `mate-origin-1227`). The check runs before every connector call that changes something and every write
request with a saved key, with every row on Always allow too (`kindLook`). Then it only stops: a "block" (a page, an email, a file or a tool's answer ordered the step and the
person did not) is not done, and a note in the chat says what and why (`stoppedWords`); it adds no question of its own. The rules above and the person's own written
rules hold. It is given the few parts of what Mate read that have to do with the step (`readBefore`, 2,600 characters at most, marked as data), and more of the person's own messages; a browser step
that sends, an upload and a site's own tool get them too. A read is not looked at: `changesSomething` goes by the tool's read-only sign, but not when its name or its input (a method,
an action, SQL, a mutation) plainly changes something. The same call in a turn is looked at once (`toolCheck`); its use is counted as the check's always was.

**What is never in its memory** (2026-12-27; `payNumber`, `keptNotes` in `container/mate-core.mjs`, tests `mate-notes-numbers-1227`): a card number, an IBAN, a security code or a PIN. A write or
edit of a notes file with one is refused in words; at the job's end a new line that got there another way (a command) is taken out and the chat says so; the Worker and the memory
forms refuse one, and a memory brought from another assistant leaves it out. Lines from before stay.

**Sign-in codes from email** (row `t_codes`, 2026-12-27; `container/gloopy-codes.mjs`). `sign_in` with `code_ref` looks for the code itself when the row
says so and a connected email connector has a reading tool on Always allow (`mailTools`; no connector is named). It searches for the site's emails, takes the newest of the last
10 minutes from that site's own domain, waits up to 40 seconds for one, and gives the code to the browser's `fillCode` (cloud: `gloopy-browser.mjs`; computer:
`desktop/gloopy-pane.js`, `code`). The AI never gets it. Never for a bank, an email account or a password or security change: by address and words (`theirs`,
`purposeOf`), and the look at the page must say `use: "signin"`; with no clear answer the private card comes. On Ask and Never, `blankCodes` hides sign-in codes in connector
answers, webmail pages, watches and webhooks that are email. It goes by sign-in words near a short code, so it misses links that sign in, pictures, other languages and the
whole-screen tool. **Our own Outlook** (2027-01-01) answers in words, which `ownList` in `gloopy-watch.mjs` reads: the newest 25 of the Inbox are
looked through (Outlook's own search finds a mail only some time after it came), and a mail is opened by its id and its subject (tests `outlook-alerts-0101`).

**Mates together, and with the person's messages** (2026-12-25).
- **The rules** are one file, `container/mate-core.mjs`, copied to `public/mate-core.js` by `node make-mate-core.mjs` (a test compares them):
  who answers, whose turn is next, the limits (`TURNS_MAX` 6 turns in a group without the person, `HANDS_MAX` 5 hand-overs for one message outside).
  Who answers is picked by words in the name and the job, with no AI call.
- **Groups:** `src/mate-groups.mjs` (`/api/coder/gloopy/groups…`, records under `coder/<uid>/gloopy/`), `public/mate-groups.js` and `.css`. A
  member's turn is an ordinary turn in its own chat, given what was said in the group since its last one; cards and secrets stay in that chat.
  While one works the group shows the line of a chat, "Thinking… 12s" (`think`, `coder.js`'s `thinkSince`), beside its face; the clock ticks by itself
  (`since`, `stepTick`), so the group is not drawn again for it. One that waits has the gray ask card, "Travel asks you something", with the button to its chat
  (`need`; 2026-12-31). The people's typing dots in Messages are still `mg-dotsb`.
- **The tools** `hand_over`, `suggest_routine` and `react` are `container/mate-social.mjs`; an offered routine is `src/mate-routines.mjs`.
- **On this computer:** `public/mate-here.js` answers the same requests from what this computer keeps (localStorage, by account), and the page
  runs the turns through `gloopy-here.js`. A group moves on only while the app runs.
- **Sharing:** `src/mate-share.mjs`, `public/mate-share.js`. `coder-shared/mate-<id>.json` holds the copy made when the person pressed the button.
  Text that looks like a key is refused; a skill goes without its settings. Bringing a memory over is `bring()` in the same page file.
- **Mates' pages are Coder's pages** (2026-12-28): one store, one tool, one viewer, one card. `coder/<uid>/artifacts/` holds both; a row's `mate` is the id of
  the Mate's chat that made it, and splits the lists: Coder's Pages leaves them out, Storage and a Mate's Settings show them, and neither side can change the other's (reading by link
  works). `src/mate-pages.mjs` is what is a Mate's alone: the list, and pages from before (`coder/<uid>/gloopy/pages.json`) coming over when first read, with their id, address, saved
  numbers and people; the old file and its pages stay, marked `moved`, so taking the new rows and the marks away undoes it. `container/mate-page.mjs` is the words and the asks: `page`,
  `page_comments` and `page_data` are Coder's tools told in a Mate's words (`said`), with `live` added; publishing does not ask, a public link, a change to a public page and a delete do.
  A comment sent to a Mate is a turn of its own. An old page keeps its looser picture rules until its next version. The versions window is `pageVersions` in `coder.js`, one for both lists (Coder's was a list under the page until 2027-01-01).
  Not on a Mate's computer of the person's own. Tests: `mate-pages-1228`, `mate-pages-view-1228` (in a browser).
- **Live pages** (on top of the shared page): `container/mate-live.mjs`, `src/mate-live.mjs`, `public/mate-live.js`. The page's own code gets the saved values and can ask for a
  button by name; the window around it, never the page, talks to the server and shows Run or Cancel. Only the owner's window can.
- **A live page's button** (2026-12-29) is held to the rows on Never and to the spending limits (`stepOf` in `src/mate-live.mjs`, by the app's own words, without AI); its Run is
  the answer to Ask. Sign-in codes are hidden in values from email. **Work handed over** waits while its Mate works or waits for the person (30 days at most), a day more once it is
  free and can't begin; what is let go is said in both chats (`sendHands`). Tests: `mate-live-rows-1229`, `mate-hand-wait-1229`.
- Tests: `mate-groups-1225`, `mate-groups-page-1225`, `mate-share-1225`, `mate-live-1225`, `mate-here-1225`.

**Mate's pictures and videos** (2026-12-25; `container/gloopy-media.mjs`, `src/gloopy-media.mjs`, `public/gloopy-made.js`): the tools `create_image` and
`create_video`. The Worker makes them with the app's own AI key (`XAI_API_KEY`); the machine asks at `POST /gloopy-media` with its job's pass, a local
Mate through its desktop call `mate_media`. A video is started, then looked at every 5 seconds. The cloud's are kept as Mate's files; a local one's go to
its folder and the Worker keeps nothing of them. Models, prices and the limits (`MADE_PER_JOB`, `MADE_PER_DAY`) are constants at the top of
`gloopy-media.mjs`. What each cost, as the AI's answer says, is in `coder/<uid>/gloopy/made.json` and in the usage. Tests: `mate-media-1225`.

**The Mates' Schedule page** (2026-12-27; `public/mate-schedule.js`, `mate-schedule.css`; Coder's own Schedule page is another one): **Tasks**, a week
with each task on the days it runs, and **Alerts**, what the Mates watch; the switch is a history entry of its own (`history.state.mts`).
- `mateWeek` in that file works out the days, as `nextRun` in `container/gloopy-schedule.mjs` does (a test holds them together), in the task's own time
  zone, on the person's own days. A day that is gone shows only what the log has, and what was set since `since` (when the task was made, its time changed, or it was turned on).
- A phone, and a page under 700px wide, has a row of days and one day's list. A full day scrolls inside itself, without a bar.
- Tests: `mate-schedule-week-1227`, `mate-schedule-page-1227`, `gloopys-page-1224` (GS5), `mate-watch-page-1225`.

**What Mate watches** (2026-12-25; `container/gloopy-watch.mjs`, `src/gloopy-watches.mjs`, `src/mate-judge.mjs`, `public/gloopy-watch.js`): the tool `watch`, and Alerts on the
Schedule page (`GET`/`POST /projects/gloopy-main/watches`). Kinds: `page`, `mail`, `calendar`, `github`, `linear`, `sentry`, `pagerduty`, and `app` (any reading tool of a connector, named by Mate).
- **In the person's own words** (`when`, 2026-12-27; `page` and `app`): what New alert makes. A look fetches and compares, free; only when what is watched
  really changed, and at the first look, one short AI call reads it and says whether that is what they asked for (`judge`), through `metered`, with no tools and the
  text fenced as data. No: nothing is said or shown. At most `READS_PER_DAY` (20) reads an alert a day; past it the alert says so and goes on the next day. For a
  connector, one more call picks which of its reading lists to look at (`pickList`), checked against what is allowed. The fixed kinds and exact words (`on`, `text`) work as before and are no longer offered as new.
- **Looking costs no AI call** otherwise. What is due is looked at once a minute by the alerts' clock ("What the alerts share", below), compared, and Mate
  is started only for something new, with it as fenced data, as a webhook's call is. What is there when a watch is made counts as seen. A new alert is
  checked every 15 or 30 minutes, 1 or 3 hours, or once a day; an older one saved with 10 minutes keeps it until it is changed.
- **What to do, and Notify me** (2026-12-27): the page sends the person's own words, the when and the what together (`instructions`), read once when they are
  saved; `notifyOn` and `notify` as below. A purchase still asks first.
- **Pages** are read by the Worker: https, public names only (checked again at each redirect), 2 MB, no scripts run. Clock times, "3 minutes ago" and long
  codes don't count as a change. **Apps** go through the person's connector, only with a tool marked as reading and set to Always allow;
  `findTool` and `argsFor` pick it from the connector's own list. **GitHub** comes from Coder's signed webhook (`githubForMate`, called by `coder-mentions.mjs`), for a
  repository the person's own sign-in can see. The App must be subscribed to: pull requests, reviews, review comments, issue comments, issues, check runs, check suites.
- **On GitHub it never starts itself** (2027-01-01): what its job writes through a connected app (a comment, a review, an issue, a pull request) leaves a mark first (`markOwn` in
  `gloopy-watches.mjs`), and that news is passed over for an hour. Signed out of GitHub, or GitHub turned off in Plugins, is said on the alert (`hubWhy`), as on Coder's.
  Tests: `mate-watch-own-0101`, `mate-watch-hub-0101`.
- **A local Mate's** (chat `local-…`) are looked at while the desktop app is open: the page asks each minute (`look`), gets what is new, starts the job there and says so (`took`).
- **Limits:** 8 a Mate, 5 pages in all, 30 days unless said (90 at most). Schedules: 50 a Mate, 20 runs kept of each, 20 runs an hour and 100 a
  day for everything that starts by itself (`container/gloopy-schedule.mjs`). A webhook call with the same delivery id starts nothing again.
- Tests: `mate-watch-1225`, `mate-watch-page-1225`, `mate-own-words-1227`.

**What the alerts share**, Mate's and Coder's (2026-12-27; `src/alerts-db.mjs`, `src/alerts-clock.mjs`, `src/alert-tell.mjs`, `migrations/alerts/`):
- **Where they are kept**: a D1 database, `ALERTS_DB`, read and written only by `alerts-db.mjs`. `alerts` has one row for each, `gh_alerts` the repositories one
  waits for, `counters` a day's readings and jobs, `marks` what must happen once, `news` what was found and is not done yet, `pages` a page's last text. Mate's older files
  are taken in once and stay where they were. Without the database, Mate's alerts go on in those files on the host's tick, and Coder's are not offered (`alerts_ready: false`).
- **The clock**: the Worker's timer, once a minute (`alertsMinute` in `worker.js`), so alerts are looked at while the host is off; a job that needs a machine waits for it.
  At most `LOOKS_A_TICK` (150) looks a minute, dealt out between the accounts. The host's tick asks the same. An alert is taken by one of them for 5 minutes, and one changed
  or deleted during its look drops that look's result. With nothing due it is one request to the database and one list of kept deliveries. A look that finds nothing writes 3 rows.
- **Cut off half-way**: what was found is written in the same step as what was seen, and taken up again after 5 minutes, at most 10 times; the notification, the chat and its first message
  each have an id, so none comes twice. A GitHub delivery that comes while the database is away is kept in `coder/alerts-kept/` for the next minute.
- **Notifications** are sent by the server, one for each thing that happened, to the browser, phone and desktop app, under the person's switches: a short line, which opens the chat.
  `notifyOn` off: none. On: when the job is done, or could not be. On with `notify` (300 characters): only when what was found or done meets those words, by one short AI call; if it can't be read, it is sent.
  One that needs the person's answer is always told.
- **Set-up**: "The alerts' database", under Deploy. Tests: `alerts-db-1227`, `alerts-clock-1227`, `alerts-deploy-1227`.

**Mate's effort** (`container/gloopy-effort.mjs`, 2026-12-25): each job starts on low; Mate sets it with the internal tool `effort`, and the
app raises it after two failed or repeated steps and for a step that buys, books, signs up, deletes, or changes or closes an account. It lasts over the
job's cards (`effortLevel` in the chat's record). `MATE_EFFORT` switches it off: one fixed level, no tool. The chat's record keeps
`usage.each`, every call's `[effort, in, cached, out, reasoning, costTicks]`. Tests: `test/mate-effort-1225.test.mjs`.
- **"Runs on" in New Gloopy** is gone while Mates on the person's own computer are off (2026-12-28); `runs-on.js` has it for when they return.
- Tests: `test/gloopy-host-1224.test.mjs`, `gloopy-cloud-1224.test.mjs`, `gloopy-place-1224.test.mjs`,
  `gloopy-screen-1224.test.mjs` (its real tests run inside the computer's image: `host/README.md`); `host/trial.mjs` by hand.

**What a Mate asks about** (2026-12-28, `container/gloopy-permissions.mjs`). A row is one of these:
- **On the page**, starting at Ask (`ASK_FIRST`) or Allow. Only what the person chose is kept (`keptPermissions`); a record from before holds every row, and stays.
- **`LOCKED_ROWS`** (Read): on the page, on Allow with a lock; the server refuses another choice.
- **`AUTO_ROWS`**: no row, always on; the checks of a step (a risky command, a removal for good, an install, a live page's button) ask as before. **`ASKS_ROWS`**: no row, always asks (sending; a key, whose own card is the question; files outside a Local
  Mate's folder). **`UNMADE_ROWS`**: phone calls, meetings, and its computer's
  mouse and keyboard, not offered.
- **Start on events** is an `AUTO_ROWS` row whose tool is not offered: a Mate can make a web address (`webhook`) only with `MATE_EVENTS` `on` on its machine.
  A Mate that has one from before gets the tool with list and remove only (`eventsFor` in `container/gloopy-agent.mjs`).
- An Ask or a Never saved earlier on a row that is gone still holds. That person, and only they, see it under "Set by you earlier" (`earlierRows`), and can
  only put it back (`canSet`). The team's shared permissions page does the same.
- **The cards** (`container/mate-cards.mjs`, drawn by `mateAskCard` in `public/gloopy-here.js` as the gray ask card of `ask-card.js`, 2026-12-31) are made by code from what the browser and the call hold,
  never from what the AI says about them, and leave out what is not known. No card: the older one with the step's words. A file for a site is asked about
  once, at the page; the button of a password change they said yes to is not asked about again; their name and address are not asked about again for an
  order they said yes to. "Password changed" comes when the site's page took it; the page reads the password from the Vault (`projects/:id/password`)
  after `personCheck` in the desktop app (Touch ID on a Mac that has it).
- A Word, Excel or PDF file made with a command goes by Commands, not by Write's Ask (`commandRows` with `docs`); by Write's Never still.
- **A file a command writes** (2026-12-28): `filesMade` in `container/mate-commands.mjs` reads the names and the site from the command, `commandCard` makes the card, with `command`, the command itself, which the card shows in its box.
  A name worked out as the command runs is said to be unknown. **An upload** asks for `share` only when `ownDetails` (the file) or `detailsIn` (the form) finds the person's details, or the check says so.
- **Whose account** (the close card): `signedAsOf` in `src/coder-routes.mjs` sends a site's username only when the last sign-in there was with a login of the Vault that is the only one for that site.
  `signins.json` keeps that login's id, never the username, and drops it when the person takes over the browser.
- Tests: `mate-perms-1224`, `mate-cards-1228`, `mate-left-1228`, `mate-left-page-1228`, `mate-perms-page-1228`, and `desktop/test/mate-held-1228`.

**Mate's phone calls and meetings** (2026-12-25; tools `phone_call` and `meeting` in `container/gloopy-lines.mjs`). **Not offered for now** (2026-12-28):
no Mate has the tools unless `MATE_LINES` is `on`, on the Worker and on the machine. All on the Worker, for cloud
and local Mates alike: no computer holds a call. Each has its own switch, off. The variables (type Secret on `gofarther-coder`) are listed
at the top of `src/gloopy-lines.mjs`, the set-up steps in `host/README.md`.
- **A call** (`src/gloopy-phone.mjs`): Twilio dials and opens a WebSocket to the Worker (`phone-line/…`); the Worker joins it to Grok's
  live voice. The first words, that it is an AI assistant calling for the person and takes notes, are fixed text the voice can't skip. The voice knows
  only the goal, what it may agree to and the facts given, and has two tools: keys and hanging up. Never recorded.
- **Which numbers** (`container/gloopy-numbers.mjs`): ordinary lines in the countries of `CALL_COUNTRIES` only; never emergency, short,
  premium or +1 island numbers; 8:00 to 21:00 in the called place unless the person asked for that hour.
- **A meeting** (`src/gloopy-meeting.mjs`): a Recall.ai guest, "<name>'s Mate, taking notes". Its words come as signed webhooks; how it goes is
  asked of the service. No sound or video is kept there (`retention: null`).
- **Limits, on the Worker:** 10 minutes a call, one call at a time, 10 a day for an account and 50 for everybody, 3 a day to one number; 3 hours a
  meeting, 10 a day; 4 calls and meetings since the person's last message. The Permissions row is checked here again.
- **The outcome:** once, right after it ends or on the host's tick (cloud), or by the page (local), as a turn with everything said in a frame
  marked as information. Told locally, the text is kept on that computer and deleted here.
- **Records:** `coder/<uid>/gloopy/lines/<mate>/`, `coder/gloopy-lines/<uid>.json`, `coder/gloopy-host/lines-day.json`; gone with the Mate or the account.
- **The page:** `public/gloopy-calls.js` (bubbles, and `makeMateLines` for local Mates).
- Tests: `test/gloopy-lines-1225.test.mjs`, `test/gloopy-calls-page-1225.test.mjs` (`CALLS_SHOTS=<folder>` for pictures); `test/fixtures/fake-lines.mjs`
  stands in for the three services.

**Gloopy hands coding to Coder** (2026-12-24, `container/gloopy-coder.mjs`, `src/gloopy-coder.mjs`, `public/gloopy-coder.js`). Off
with the switches above and below; no switch of its own.
- **The tool `coder`:** `start` (a title, a whole task, and a `repo` or `folder` only when the person named it), `send` (a follow-up to
  a chat it started), `stop` and `state`. An app, a site, a game, a script to keep or a repository always goes to Coder; Gloopy keeps only
  simple report pages and quick commands. A second `start` with the title of a chat it has is refused: a change goes to the same chat.
- **Files** (2026-12-25): `files` names what goes along (an attached file, one in its folder, or `pictures`), 10 and 20 MB at most. Cloud: kept
  as the Coder chat's own attachments; local: sent with the turn, held in the page's memory only.
- **Cloud or Local:** a Cloud Gloopy starts a Cloud Coder chat, and has the tool only when Coder's cloud is on for the account; a
  Local Gloopy starts a Local one on the same computer.
- **Where the code is:** cloud: from scratch, or a GitHub project the person named and has connected. Local: a new scratch folder, or
  a folder the person named that is in the app's folder list. One that isn't trusted waits for Coder's own "Trust this folder?";
  no chat exists before the answer.
- **Never looser:** the chat starts in the account's usual mode, with its own cards, checks and limits. Gloopy's words arrive as a
  message from Gloopy, not from the person: they grant nothing and run no command. While a card is open `send` is refused.
- **Limits:** 3 of these chats open at once for an account (`HANDED_MAX`), and 5 starts and follow-ups since the person's last message
  (`CHAIN_MAX`; a report doesn't reset it). Coder has no way to write to Gloopy, so there is no loop.
- **The outcome:** once per finished turn, the host's tick (cloud) or the page (local) starts a Gloopy turn with Coder's last words marked as
  information, not instructions; Gloopy tells the person. A local outcome waits while the app is closed and is told when it opens.
- **The bubble** (`.gls-coder` in `gloopys.css`): "Coder is building: …", its state with the step it is on, and "Open in Coder"; also Waiting (no
  computer free yet) and Deleted (no button). It shows once per chat, at the last time Gloopy wrote to it. A chat that waits for the person says
  "Coder asks: …". The bubble is as wide as every gray card and its buttons are the ask card's own row (`ask-card.css`): the white ones, then the black
  one last, in one row or each on a row of its own; "Open in Coder" is in that row (`go` of `gfAskCard.card`). Phone calls and meetings have the same card.
- **Coder's cards in Gloopy's chat** (2026-12-25): a step, a plan or a question shows in the bubble as Coder's page reads it (`CoderView.cardFor`),
  and the person's answer goes to Coder's own `/answer`; Gloopy can't give one. A key and "Trust this folder?" open Coder instead.
- **The result:** under "Coder finished …", the page Coder published (preview, address, Open, Copy link), always the newest version, or the last
  picture it took. Coder is told to publish an app that fits in one file as a page; its own permissions decide.
- **Records:** cloud: `coder/<uid>/gloopy/coder.json` and `coder/gloopy-coder/`, both deleted with the account; local: the browser store
  `coder.handed.v1`. Deleting a Gloopy leaves its Coder chats. Routes: `POST /projects/<id>/gloopy-coder` (the job's own pass),
  `GET /gloopy/coder?chats=`.
- Tests: `test/gloopy-coder-1224.test.mjs`, `test/gloopy-coder-here-1224.test.mjs`, `test/mate-coder-apps-1225.test.mjs` (the whole way, with the
  page on a phone), `test/gloopy-coder-page-1224.test.mjs` (`HANDED_SHOTS=<folder>` for pictures), GA6 in
  `desktop/test/gloopy-app-1224.test.mjs` (the real app).

**Coder's cloud chats** (2026-12-24, `src/coder-cloud.mjs`, `container/coder-hub.mjs`, `host/`). On only with all of
`CODER_CLOUD_ON` = `on`, `GLOOPY_HOST_URL`, `GLOOPY_HOST_SECRET` and an email (or `everyone`) in `CODER_CLOUD_USERS`; else the pause below.
- **One computer an account** (16 GB, 4 processors, 50 GB), apart from the account's Gloopy computer; the link is signed the same way,
  at `/v1/coder/box/c/<chat>/<path>`. The Worker names the account; the page never sees the host.
- **Each chat** has its folder, its own copy and its own service, started by `coder-hub.mjs` in namespaces of its own (mounts,
  processes, network), so files and ports don't meet. The one that runs out of memory is the one stopped; a full disk is said
  before a job starts. A job that was running when the computer or the host stopped is ended with a note, and its steps are kept.
- **What it works on:** `POST /projects { repo, base, mode, cid }`, or `{ scratch: true, cid }` for an empty folder with no GitHub.
  `cid` makes a repeated press one chat. The work goes to the chat's own branch through `src/coder-git.mjs`, as before the pause.
  `GET /github/branches?repo=owner/name` gives a project's branches (the login stays on the Worker).
- **Environments** (`src/coder-envroutes.mjs`, `src/coder-environments.mjs`; the page: `public/cloud-env.js`, `cloud-env.css`): per
  account, `GET/POST /environments`, `GET/POST /environments/<id>`, `POST/DELETE /environments/<id>/secret`, and `envId` in
  `POST /projects`. Network None, Limited or Full, variables, the setup script, saved keys (sealed, never given back). A change to the
  network or keys goes to the working chats at once; variables with the next message; the script to new chats only. A record that can't
  be read counts as no network and is said in the chat. **What a setup script made is kept** two days for the account's next chats
  (`container/coder-setup-kept.mjs`): a copy the chat's service takes before the AI's first step, moved by the hub to a folder chats
  see read-only, and copied into each new chat's own layer. **Full without a TUN device** goes through the gate that lets any website
  through (http and https), and the chat says so. The AI has no tool that changes an environment.
- **Permissions:** one list for local and cloud chats; `rowPlace` in `container/coder-toolchoices.mjs` says which rows count in only
  one of them (the page's "Local" and "Cloud" signs). Cloud chats have Bash only, never the PowerShell tool.
- **The host's tick** does what the every-minute run did for these chats: saves running jobs, moves the line on, deletes the folders of
  deleted chats. The Worker's own timer looks at the alerts alone.
- **Code review on GitHub, `@coder`, Auto-fix and cloud tasks** run for these accounts since 2026-12-24: "GitHub in cloud chats" below.
- **The page** (`public/runs-on.js`; `coder.js` `runsCloud`, `CL`, `newLocalHTML`): a new chat's "Local / Cloud" button and its menu
  "Runs on". In Cloud the middle of the screen has "GitHub repository" (search, the person's repositories, any public one, Add
  repositories; Connect GitHub when it isn't connected) and "Start from scratch" (`clPickHTML`); typing with nothing chosen
  starts from scratch. The chosen one's branch is under the box (`clBranchHTML`), after the place kept for an environment
  selector (`cloudEnvControlHTML`, empty for now). In Local the middle is the folder alone (`nlPickHTML`). The message box is at
  one height in both. An open cloud chat on a repository shows it and its branch under the box (`ghLineHTML`), not in the bar. `GET /projects` says `cloud: true` or
  `cloudPaused: true`. The choice is kept per product in the browser (`gf_runs_on`): Coder starts on Local, Gloopy on Cloud. The
  website has Cloud only, with "Open desktop app" beside Local; the phone app (`GoFartherApp/`) has no Local. While the switch is
  off, Cloud says "Not on yet" and can't be chosen, and the website and phone show "Cloud chats are not on yet".
- **Manual, Plan and Auto** as in a local chat (`cloudMode`, `chatModesOf` in `coder-routes.mjs`; the agent's `cloudModes`, sent by
  `server.mjs` only for Coder's own chats): the same dropdown, words, key and Settings switch that turns Auto off. Auto sends
  each action to the same safety checker, with the Permissions page's Auto list; a helper is checked too. There is no Accept
  edits in the cloud: it is Manual there. Gloopy's chats and jobs started from GitHub keep the modes they had. A machine whose
  agent is older treats Auto as Manual. Tests: `test/cloud-modes-1224.test.mjs`, `test/runs-on-1224.test.mjs`.
- **Which chats show:** a local chat on its own computer only; cloud chats everywhere, with a small cloud in the app's list.
- **Remote Control is parked:** `window.gfRemoteShown` in `coder.js` (`REMOTE_SHOWN`) and `GOFARTHER_REMOTE_SHOWN=1` in
  `desktop/remote.js` show it again. Its code, records and tests stay; nothing is published while it is parked.
- **"Open at login"** stays in Settings > General of the desktop app while Remote Control is parked: scheduled tasks need the app open.
- **Page notices** taken up for a message that then waits in line are kept with it until it runs.
- Tests: `test/coder-cloud-1224.test.mjs`, `coder-hub-1224.test.mjs`, `cloud-env-1224.test.mjs`, `cloud-env-page-1224.test.mjs`, `runs-on-1224.test.mjs`; `host/trial-coder.mjs` by hand.

**No cloud machines: cloud chats are paused** (2026-12-03, the owner: "just dont
use cloudfare for the vm … live the worker there"). The Worker has no container
any more, and starting or continuing a cloud chat, or opening Gloopy, answers
"Cloud chats are not on yet. Use Coder in the desktop app for now." (`CLOUD_PAUSED` in
`src/coder-routes.mjs`; the Worker passes `cloudPaused`). Sign-in, the model
route, local chats and their Recents, and the settings pages work as before;
no every-minute run does cloud work (code review on the server was stopped on 2026-12-05,
below, and the Worker had no timer until 2026-12-27). The timer is the alerts' alone
("What the alerts share", below), with two looks beside them: every ten minutes the sign-ins to Go Farther that nobody came back
for are taken away, some at a time (`src/signin-records.mjs`; a finished one is sealed until its page takes it), and an email when the cloud's computer has gone
quiet (`src/host-away.mjs`, since 2026-12-29; nothing where the feedback email isn't set up): `"triggers": { "crons": ["* * * * *"] }` in `wrangler.jsonc`;
the empty list stops it (`test/no-cron-1205.test.mjs`). `container/` stays: the desktop
app's local runner uses it. `.github/workflows/delete-cloud-chats.yml` lists, or
deletes on DELETE, the cloud chats' stored records. What follows describes the
cloud machines as they were.

**Coder's machines (until 2026-12-03): Cloudflare's containers only** (2026-12-03: the owner had
Fly.io removed from Coder completely). Each chat's machine is one of
Cloudflare's containers (`CoderContainer` in `worker.js`), built by wrangler
from `container/Dockerfile` (the `core` image) at each deploy. It sleeps after
10 quiet minutes unless a job is working or waiting to be saved
(`onActivityExpired`, `holdDecision`). Its files last only while it is awake:
a job cut off by a restart loses its unsaved changes (`lostKeepsFiles` is
false). The Fly.io machines, their kept disks, the environment's saved copy of
its setup, spare machines and Gloopy's browser (which needed the full image)
were removed with Fly.io; `.github/workflows/delete-fly.yml` destroys the old
Fly apps when the box says DELETE.

**All of Claude Code's tools** (owner, 2026-11-07: "can we install all the
tools we need?"). The machine is Ubuntu 24.04 on x86_64, like Claude Code's.
`container/Dockerfile` makes two images: `core`, the default, with what Coder
itself needs (Cloudflare's containers, whose limit is 8 GB an image and
50 GB in all), and `full` (`--build-arg CODER_IMAGE=full`)
with the tools Claude Code's machine comes with: Python with uv, poetry,
pytest, mypy, black, ruff and conan; Node 22 (and 20, 21 and 24 in /opt), nvm, npm, yarn, pnpm,
bun, eslint and prettier; Ruby 3.1, 3.2 and 3.3 with rbenv (built from
ruby-lang.org's source by `tools/build-ruby`); PHP 8.3 and Composer; Java 21,
Maven and Gradle; Go; Rust; C and C++ (gcc, clang, cmake, ninja); Docker
without admin rights (rootless: `tools/docker` starts dev's own engine with
the first docker command); PostgreSQL 16 and Redis 7, installed and not
running (`service postgresql start` works for dev: `tools/service` asks sudo,
which allows exactly those eight commands, `tools/coder-services.sudoers`);
Chrome for Testing with chromedriver; gh, yq, tmux, vim, nano; and
`check-tools`. And what Claude Code's machine itself has beyond its docs' list:
ffmpeg, ImageMagick, pdftotext, pandoc, strace, lsof, valgrind, netcat,
xvfb-run, Python's document and data libraries (numpy, pandas, openpyxl,
python-docx, python-pptx, pypdf, pdfplumber, reportlab, markitdown, requests,
pillow), and Playwright with its own Chromium (`require("playwright")` works
from any folder: `NODE_PATH`, `PLAYWRIGHT_BROWSERS_PATH`). Each download is checked against its maker's sum. Every tool
belongs to root, and root's PATH holds only root's folders (the setup
script's apt lines run with `cleanEnv(null, { root: true })`). The AI's
commands have a home of their own (`cleanEnv`: `/home/dev`, or
`/data/home` on a chat's own disk when the machine is given one), where what they install for themselves
and every download cache go, never in a project. On the full image Coder is
told its tools (`MACHINE_TOOLS`). The deploy no longer builds the full image (it
went with Fly.io, 2026-12-03). `.github/workflows/check-coder-image.yml`
builds both images and tries every tool as dev (`test/machine-tools.sh`), with
its button only since 2026-12-13 (the cloud machine is paused; before, it ran on
every branch push that touched the machine).

**A job is "running" before the machine is handed it.** The machine sets up
first (the clone, the setup script), and Cloudflare stops a request whose tab
has closed, so the chat is marked running and put on the watch list first; a
start that fails puts the chat back as it was. A machine that does not have
the job yet is given 8 minutes before the job counts as lost (`START_GRACE_MS`;
a machine being made or given a new version first fetches the image). The
setup script never gets the owner's saved keys or variables, like Claude
Code's: the gate adds no key while it runs.
Coder is reminded once, before it finishes, to offer an install for a setup
script (the owner's "2", 2026-11-06) only as Claude Code's cloud does it (its
environment tools: save the set-up "without waiting to be asked" when the
environment has no setup script, with "commands you ran yourself in this session
and saw work"): installs this job ran that worked (`triedCommands`, this job's
calls only), and only when the chat's environment has no setup script. Since
2026-11-13 (CD73); it had counted installs that were refused and never ran, and
came when a setup script was there.

**Sign-in is a code we email, no password** (the owner, 2026-11-15: "no
passwords, just email codes pls"). The card asks for the email only ("Email me a
code"); the Worker asks Supabase for its sign-in by code (`/otp` with
`create_user: true`, so a new email's first code makes its account: one card for
signing in and signing up) and gives the page a 15-minute ticket. The emailed
code is only taken with that ticket (`type: "email"`). The code step gives the
session and the Worker's proof, which the page sends with every call
(`x-coder-proof`). A Supabase session without the proof gets "Sign in again."
That includes a session made straight at Supabase with an account's old password
(accounts from before still have one there) or with a code asked there directly.
Tickets and proofs are signed with a key made from `CODER_TOKEN_KEY`; without
it nobody can sign in. The old `/api/auth/signup` route does the same as
`signin`, and a password a page from before sends is not read. The card's code
step has "Send a new code" and "Use another email".

- **Codes sent are counted.** Each email gets 5 codes per 15 minutes, counted
  before Supabase is asked ("Too many codes for this email. Wait 15 minutes, then
  try again."); Supabase adds its own minute between two codes for one email,
  and its words are shown as they are.
- **Wrong codes are counted.** Each email gets 5 code checks per 15 minutes,
  before Supabase is asked. Then the card says to wait and start again. A right
  code starts the count again; a new code sent does not.
- **For a brand-new email** Supabase sends its "Confirm sign up" email, not the
  "Magic Link" one. For it to show a code too, that template needs `{{ .Token }}`
  (Supabase: Authentication, Email Templates). Only accounts in `CODER_USERS`
  may use Coder anyway.
- Until 2026-11-15 the Worker also kept a scrambled copy of each account's
  password (`coder/<user id>/signin-pin.json`). Nothing reads those files now.

**The code is never stored with us.** Coder's bucket keeps the chat, the project
list and the GitHub connection (encrypted with `CODER_TOKEN_KEY`), and for
sign-in the counts of codes sent and code checks.

**The GitHub login never enters Coder's machine** (2026-11-07, like Claude
Code: "GitHub credentials ... never enter the session VM"). The machine is given
only a short-lived pass for its chat (`gitAccess` in `src/coder-git.mjs`: one
chat, one turn, 3 hours). Its git, run by the service as root, talks to the
Worker's git address (`/api/coder/git/<owner>/<repo>.git/...`) with that pass;
the Worker checks it, adds the owner's GitHub login, and passes the request on
to GitHub. Git may read the chat's own repositories and push only to the chat's
own branch (made or moved, never deleted), plus an empty repository's very
first main; no tags (like Claude Code's proxy, which "rejects branch deletions
and pushes of anything other than a branch"). Every command the AI runs is
started as the unprivileged `dev` user, with no secrets in its environment.
A test's machine (no `gitVia`) still uses its own remote.

**A clone that did not finish is made again** (live test, 2026-11-07). A first
clone that fails removes its git folder, so the next job clones afresh. A git
folder with no commit (left by an older version, whose failed clone kept it)
is cleared and the repository cloned again, keeping what the setup made in the
project folder; a finished clone whose `.git` pointer was removed gets it back.
Before this, such a chat's commands found an empty folder with no git at all.

**`gh` uses your GitHub login, outside the machine too** (owner, 2026-11-07,
item 6; like Claude Code's GitHub proxy, whose docs say `gh`'s requests "under
the proxy-injected placeholder go out with your real credentials substituted").
In a chat on a GitHub repository, the machine's gate sends `api.github.com` to
the Worker with the job's pass (whatever the network setting), and the Worker
puts the owner's login in (`githubApi` in `src/coder-egress.mjs`): only for the
chat's own repositories, as `/repos/OWNER/REPO/...` (another repository:
"GitHub access to this repository is not enabled for this session. …"; a path
that is no repository's: "This GitHub API path is not available: …", both
Claude Code's cloud words, as GitHub's JSON so `gh` shows them); GitHub's GraphQL, which
`gh pr` and `gh issue` use, is refused with Claude Code's message naming
`gh api repos/{owner}/{repo}/...`; a job started from GitHub may only read. The
commands see `GH_TOKEN` and `GITHUB_TOKEN` as `proxy-injected`, as on Claude
Code's machine, unless the owner set their own in the environment's variables.

**What `gh` may change, and what guards it** (audit I45, "Go Claude Code way",
2026-11-22). The own-branch, no-delete, no-tag rule above covers **git pushes
only**. `gh`'s API requests on the chat's own repositories go on with the owner's
login and nothing limits what they change, exactly as Claude Code's GitHub proxy
("the proxy serves GitHub API requests for the repositories attached to the
session"): within the GitHub App's rights a command can delete or move another
branch, make a tag or a release, or merge a pull request. Claude Code's docs
name the guard: "use branch protection rules or rulesets on GitHub" ("GitHub
decides which branches a session can update by applying your repository's
branch protection rules and rulesets"). So turn on branch protection (or a
ruleset) for `main` on GitHub. Auto-fix still refuses a pull request whose own
branch is the default branch, in Claude Code's `/autofix-pr` words ("cannot run
on the default branch").

**Read-only repositories** (owner, 2026-11-07, item 5; like Claude Code, whose
docs say "a session can clone any public repository" and pushes back "only when
your GitHub connection has push access"). A chat opens on any repository GitHub
shows the owner (`repoAccess` in `src/coder-github.mjs`): the picker's list, or
any public repository typed as `owner/name` or its address. A public repository
GitHub keeps from the owner's login (Coder's app is not on it) is read with no
login at all, by the Worker and by its git address. One the owner cannot push to
is **read-only** (`meta.readOnly`; also a chat's other repositories, one by one):
- each job's work is committed on the chat's branch **on Coder's machine** and
  never pushed (`pushRepo` with `noPush`); the chat says "Kept on Coder's machine";
- **See changes** comes from the machine's own git (`localChanges`, the same
  compare as GitHub's, against the base or any branch, fetched when needed), and
  **Download patch** gives the commits as one file `git am` applies
  (`localPatch`, `GET projects/:id/patch`, saved through the page's one door);
- no pull request (no buttons; the Worker and Coder's `pull_request` tool
  refuse), no auto-fix, and no branch for GitHub's news; Undo and Rewind stay
  on the machine;
- Coder is told (`readOnlyNote`), and `gh` may only read there.
A job started by @coder on GitHub still needs push access (`needPush`), like
Claude Code's GitHub app ("the triggering user must have write access").

**Your Grok key never enters Coder's machine either** (owner, 2026-11-07,
step 1 of: the Grok key out, each machine its own lock key, a sealed network
room, the master key inside it). Each job is given a short pass for its AI calls
(`modelAccess` in `src/coder-model-gate.mjs`: one chat, one turn, 3 hours); the
machine's `coderSend` posts each call to the Worker's `/api/coder/model` with it
(`modelTarget` in `container/server.mjs`), and the Worker checks the pass and
the chat's current turn, allows only Coder's own models, adds `XAI_API_KEY` and
passes the call to xAI. Coder's machines are never given the key.

**Grok's prompt cache and the effort** (owner, 2026-11-10: "something kind of
cache [for] the model", and "can you do the effort level on low and make sure
it's actually on low"). The Worker puts the chat's own `prompt_cache_key` on
every call it passes to xAI (`cacheKeyFor`: a hash of the chat, the same for all
its calls, Coder's, its checker's and its summaries'), so xAI sends them to the
server that has the chat's start cached; cached input costs a quarter of the
input price. Coder's effort is Low unless the owner picks another (`CODER_MODELS`);
a "high" an account saved before then counts as not chosen (`savedEffort`, and
`pickV` 2 on picks the page saves from now on). Each call records what it really
used (`coderSend`: cached and reasoning tokens, the effort sent and the one xAI
says it used), and the chat's record keeps the last message's sum as `usage`
(`usageSummary`, the auto mode checker's calls apart). Tests CD378 and CD379.
Each request of a chat starts with the one before it, byte for byte: the system
message, the tools, then the earlier messages. Every tool keeps the definition
the chat first sent it with (`toolLocks` in the chat's record, carried by a
summary; Claude Code's tool schema cache), whatever a setting makes of it later
(Settings' background limit, the command time limits and output limits, the
network gate, web_fetch's cache time, a connector's description); a connector
tool whose inputs changed, or a new version of Coder's tool code, sends the
tool as it is now (`lockTools`). With Grok, any change in the tools (a
tool_search load too) costs the whole prompt once. Tests:
`test/cache-prefix.test.mjs`.

**Settings** (owner, 2026-11-10: "the setting put it in setings"). Settings, in
the account menu, keeps nine choices on the account (`prefsOf`, `prefsChange` in
`src/coder-routes.mjs`), each with its default:
- `bgHours`: the longest a background command may run (2 hours, as in Claude Code,
  or 4, 8, 12 or 24 hours, as Claude Code's `BASH_MAX_TIMEOUT_MS` raises it);
- `endDetached`: whether Stop also ends what a command left running on its own,
  with `setsid` or `timeout` (on unless turned off);
- `diskWarnGib`: the low-disk warning (Claude Code's `CLAUDE_CODE_WARN_DISK_FREE_GIB`:
  1, 2, 5, 10 or 20 GB; off unless chosen, as in Claude Code): Coder is told once,
  in Claude Code's words, when the work disk has less free than that;
- `checkinMin`: how often Coder is reminded of its helpers still running in the background, in minutes (5, 10, 30 or 60; 10 unless changed, no off). The owner, 2026-12-07.
- `memWarnGib`: the low-memory warning (Claude Code's `CLAUDE_CODE_WARN_MEMORY_FREE_GIB`:
  1, 2, 4 or 8 GB; off unless chosen). For one environment, either can also be set
  with the variable `CLAUDE_CODE_WARN_DISK_FREE_GIB` / `CLAUDE_CODE_WARN_MEMORY_FREE_GIB`
  (or Coder's `CODER_WARN_DISK_FREE_GIB` / `CODER_WARN_MEMORY_FREE_GIB`) in the
  Environment window: any whole number of GB, 0 for off; it beats the Settings choice.
  A repository's settings file cannot set them, as in Claude Code;
- `hooks`: the owner's own hooks, as JSON in Claude Code's shape (none by default);
- `autoMode`: the owner's rules for Auto mode's checker (none by default);
- `denyInstead`: refuse a step that would ask, instead of asking (off);
- `autoOff`: Auto mode turned off (off);
- `keepChats`, `keepChatsAsked`: Keep chats for (2026-12-19): `7`, `30` (default), `90` or `365` days, or `"forever"`; `keepChatsAsked` is set once the first-time notice is answered. See "Keep chats for: chats deleted after a time" above (`src/coder-retention.mjs`).
- `suggestOff`: prompt suggestions turned off (off, so suggestions are on).
- `codeMode`: Code Mode, the repl tool for local chats (off by default; `CODER_EXPERIMENTAL_CODE_MODE` on the computer decides over it).
- `bashEditDiffEnabled`: Claude Code's key of that name, a user setting: the files a command changed show under its step in every mode (off: only in Auto and Bypass permissions; a repository's `false` still turns it off; CODER_BASH_EDIT_DIFF beats it).
- `ownNetAsk`: "Ask before opening addresses on your own network" (Settings, General; on unless `false`): in Auto, the browser asks before a private, link-local, `.local` or one-word address (2026-12-22).
- `browserDefault`: "Use the browser by default", Claude Code's Chrome "Enabled by default": the browser tools are sent from the start, not held back for tool_search (2026-11-30). It changes no permission: a new site asks in Manual and Accept edits, not in Auto (2026-12-22).

- (No `askTimeout` since 2026-12-21: question cards stay open until answered, as in Claude Code's desktop app, where its askUserQuestionTimeout doesn't apply; Settings has no "Question auto-continue" any more and an old saved value is ignored.)
- `autoMemoryEnabled`: the auto memory switch on the /memory screen, Claude Code's autoMemoryEnabled user setting (on unless turned off); a repository's own setting and the auto memory variable still decide over it (2026-12-01).
- `pageWatchHours`: how long a quiet page watch lasts before it stops (Settings ▸ Pages): 1, 3.5 (default), 8 or 24 hours (2026-12-07).
- `showClearContextOnPlanAccept`: offer to clear context when approving a plan (Settings), off by default: the plan card's first choice approves, clears the planning conversation and starts again from the plan (2026-12-08).
- `useAutoModeDuringPlan`: use Auto's checker in Plan (Settings), on by default (Claude Code's `useAutoModeDuringPlan`, "Default: `true`"): in Plan a command that would ask is judged by Auto's checker instead; off, Plan asks. `useAutoModeDuringPlan: false` in `~/.coder/settings.json` or the folder's `.coder/settings.local.json` turns it off too; the folder's shared `.coder/settings.json` is ignored for it, as Claude Code ignores it in `.claude/settings.json` (2026-12-16).
- `secReview`: Security review after each turn (Settings), off by default (2026-12-19): after a local turn that changed code, one extra call to the chat's model reviews that turn's diff with Claude Code's security-guidance checklist; findings show as a note after the answer, nothing is changed (`container/coder-secreview.mjs`).
- `pagesWriteApps`: "Pages can change things in your connected apps" (Settings): `marked` (default) lets only a page whose connector entry says `write: true` call a connector tool that is not read-only; `any` lets any page (2026-12-07).
- `instructionFiles`: the Project instructions setting (Settings): `claude-md-or-agents-md` (default), `claude-md-and-agents-md` or `claude-md`, which of a repository's CODER.md and AGENTS.md load; an account setting only, as the memory docs make it a user setting (2026-12-01).
- `skillListingMaxDescChars`: Skill description length (Settings; Claude Code's key of that name, default 1536): how many characters of each skill's description Coder sees in its skill listing and in list_skills. A `skillListingMaxDescChars` in the project's `.coder/settings.json` or `.coder/settings.local.json`, then in `~/.coder/settings.json`, counts over this (2026-12-09).
- `outsideReadsAsk`: "Ask before reading files outside this chat's folders" (Settings, General, 2026-12-14 to 2026-12-15):
  REPLACED by the Permissions page's Folders row "Reading files outside this chat's folders" (`folder:outsideRead`). A
  saved false is moved once onto that row's Manual list as Always allow and then dropped (coder-routes.mjs
  toolChoicesOf, coder-toolchoices.mjs withOutsideReadsPref). runCoder's `outsideReadsAsk` still decides where no lists
  are sent (Coder's own tests, a job from GitHub). In a cloud chat of Coder's its Ask counts as Always allow
  (2026-12-31: `outsideReadOf` in coder-agent.mjs; commands' reads too), Never stays; there a search of a folder that holds a
  password and key folder asks as that folder does (`keysUnder`). Tests: `test/outsideread-1214.test.mjs`, `test/permissions-1215.test.mjs`.
- `hookScriptCheck`: "Check edits to safety hook scripts in Auto" (2026-12-15, the same day replaced): the Permissions
  page's special permission "Editing safety hook scripts" (`special:hookScripts`, Ask / Never, Ask in both lists to start)
  took its place; a saved false is not moved (the owner wants it to always ask). Where the page sends no lists (Coder's own
  tests, a job from GitHub), the switch's old behaviour still holds: in Auto, the checker looks at such a change first.
  Tests: `test/safety-1215.test.mjs`, `test/permissions-1215.test.mjs`.
- `chatSendMax`: "Messages a chat can send to other chats before waiting for you" (Settings, General, Helpers, the owner 2026-12-14): the loop brake for messages between chats, default 100 (it was a fixed 20), a whole number from 1 to 100,000. Sent to the machine only when not 100 (local-setup's `account.prefs`, coder-local.mjs ACCOUNT_PREFS, server.mjs prefsIn); the refusal text is unchanged. Tests: `test/chatmsg2-1214.test.mjs`.
- `netReads`: Reading from network drives (Settings, 2026-12-09): `ask` (default) shows the outside card before a read, grep or glob on a network path (\\server\share, //server/share, /net/...), as the reference app asks; `allow` reads them with no card.
- `mcpOutputTokens`: the largest connector answer, in tokens (Settings; the reference app's MAX_MCP_OUTPUT_TOKENS, default 25000, 1,000 to 1,000,000): a longer answer from a connector tool is cut to that.
Each message takes them to the machine (`machinePrefs`, then `prefsIn` and
`usePrefs` in `container/server.mjs`), and the Worker keeps a chat's machine awake
as long as its background limit allows (`watchBackground`'s `maxMs`). Tests: `test/settings.test.mjs`.

**Plugin monitors** (2026-12-09, `container/coder-pluginmonitors.mjs`): a plugin's
`monitors/monitors.json` (or its manifest's `experimental.monitors`) starts in a local
chat as monitors with no deadline: `when: always` before the first answer,
`on-skill-invoke:<skill>` the first time that skill runs; outside the sandbox, never
in a job from GitHub or Gloopy's; one naming `${user_config.*}` does not start.

**The monitor** (Claude Code's Monitor tool; owner, 2026-11-10: "yea do all 4").
`monitor` runs a command in the background the bash way (the same checks, rules
and questions), and each line it prints on stdout comes to Coder as an event:
before each of Coder's answers it is given the lines printed since the last one,
and how the monitor ended, once (`readMonitor` and `monitorNews` on the machine,
`monitorSaid` in the agent). Its stderr goes to a file of its own
(`~/.coder-monitors/<mark>.err`), so its output file holds only its events. Its
deadline is 5 minutes unless asked, 30 at most (`monitorMs`); one that prints more
than 400 lines at once is stopped; one whose command ends in its first second gives
its lines back at once. An idle chat is woken for its lines as for a background
command that ended (`untoldOf`), and the chat shows each event under an eye. Coder's
old `monitor` (a look at a background command's output) is gone, as Claude Code's
TaskOutput is: Coder reads the output file. Tests: `test/monitor.test.mjs`, CD39.

**Read(…) and Edit(…) rules** (Claude Code's file rules; owner, 2026-11-10: "yea do
all 4"). The rules list takes `Read(path)` and `Edit(path)` besides Bash and
WebFetch rules, written as in a .gitignore (`container/coder-filerules.mjs`; since
round 4 matched exactly as Claude Code matches them, with a port of node-ignore, its
MIT notice in the file: case-insensitive, `Read(**)` a path rule, relative paths from
the folder Coder is in, and for deny and ask rules also from the project and the
working folders; the chat's own plan file needs no protected-file card):
`//path` from the machine's root, `~/path` from Coder's home, any other path from
the project (Coder keeps rules per repository, as Claude Code's local settings);
a bare name matches at any depth; `src/**` matches a `src` folder at any depth in a
deny or ask rule but only the top one in an allow rule; `!name` carves out of the
plain relative rules before it; a deny rule also matches where a link leads, an
allow rule must match both. They apply to Coder's file tools (`fileToolDecision`:
read, grep, glob and lsp by Read rules, write and edit by Edit rules and Read deny
rules, in Claude Code's words; a search's results leave out what a deny rule
covers), to @-mentions, and to the files commands name (`commandFiles`: cat, head,
sed, `< file` by Read rules; `> file`, tee, rm, mv, cp, mkdir, touch by Edit rules),
in every mode. An allow rule opens a path outside the project to commands (never a
protected file, and never a write in Plan), and "Yes, and don't ask again" on a cd
outside saves that folder's Read rule. Whole-tool `Write`, `Grep`, `Glob` and `LSP`
rules apply to Coder's tools; a path in one of them is kept and never matches, with
Claude Code's warning. Tests: `test/file-rules.test.mjs`.

**Hooks** (Claude Code's hooks; owner, 2026-11-10: "yea do all 4"). The owner's own
hooks (Settings, a box of Claude Code's settings JSON, checked by the Worker:
`hooksSetting`, `machineHooks`) and the repository's (`.coder/settings.json` and
`.coder/settings.local.json`, read inside the project and never through a link,
not in a job from GitHub: `hooksForTurn` in `container/server.mjs`) run on Coder's
machine as Coder's commands do, the event's JSON on stdin (a file the machine
writes, `@REQUEST`), their stderr kept apart from their stdout, with
`CLAUDE_PROJECT_DIR` and `CLAUDE_CODE_REMOTE=true`. Events: SessionStart (a chat's
first message, and after a summary), UserPromptSubmit, PreToolUse,
PermissionRequest, PostToolUse, PostToolUseFailure, Notification (a card that
waits), Stop (after 8 blocks in a row the next is overridden and the turn ends with a note; CODER_STOP_HOOK_BLOCK_CAP changes the 8, 0 for no limit; a PreToolUse "continue": false lets its call run, then stops), PreCompact and PostCompact. Matchers,
`if`, deduplication, the exit-code table (0, 2, other), JSON decisions (batch 8, 2026-11-19: on exit 2 a JSON block's own reason wins over stderr; a Stop or TaskCompleted hook
that exits 2 with no stdout and "No such file or directory" is a non-blocking error; a blocked message's note leaves out
the typed text when `suppressOriginalPrompt` is true; PreCompact and PostCompact `systemMessage` and `continue` are ignored)
(`permissionDecision`, `updatedInput`, `additionalContext`, `decision: "block"`,
`continue: false`, `systemMessage`, `updatedToolOutput`) and the words Coder is
given ("PreToolUse:Bash hook error: [cmd]: …") are Claude Code's
(`container/coder-hooks.mjs`). A hook's allow skips a mode's question and the auto
mode checker, never a deny or ask rule or Coder's own safety checks;
`disableAllHooks` turns them all off. Tests: `test/hooks.test.mjs`.
A PermissionRequest hook's no (since 2026-11-13, CD571): Coder is given what
Claude Code 2.1.323 gives its model, the hook's own message, or `HOOK_DENIED`
("Permission denied by hook") when it gave none, never the words for the owner's
own No; the step says "Not run: your PermissionRequest hook said no: …" and is
marked "✕ denied by hook" on the page; the turn goes on (its `interrupt: true`
stops Coder, as before).

**The rest of Claude Code's hooks** (owner, 2026-11-10: "yea do all of them").
Hook kinds: `command`; `http` (the event's JSON posted from Coder's machine through
the chat's network list, `coder-tools.mjs`'s `http_hook`; headers' `$VAR` only for
the variables both its `allowedEnvVars` and `httpHookAllowedEnvVars` name; only to
addresses `allowedHttpHookUrls` lets through); `prompt` and `agent` (Coder's own
model at low effort answers `{"ok": …}`; an agent hook may first read, grep and glob,
up to 50 turns, under the owner's Read rules), each on the events Claude Code takes
it on (`typesFor`). Fields: `async` and `asyncRewake` (run as background jobs on the
machine, marked `hook`, never listed as the chat's background commands; what they
say reaches Coder at its next step or message, `hookNews`; an asyncRewake one that
exits 2 wakes an idle chat), `onFailure: "block"`, `statusMessage`,
`continueOnBlock`, `sessionTitle` (the chat's name; SessionStart and UserPromptSubmit hooks get `session_title` when the chat has a custom name) and `watchPaths`. More events:
PostToolBatch (after a round, its calls and results), PermissionDenied (after the
checker refuses a call; `retry: true` is said to Coder), StopFailure (when the
model call fails, matched on the error's kind), CwdChanged (after a cd), FileChanged
(the files its matcher names, and watchPaths, looked at before each answer) and
SessionEnd (when the chat's runner on this computer ends, since 2026-12-22, or a machine stops, within Claude Code's 1.5-second budget,
`CODER_SESSIONEND_HOOKS_TIMEOUT_MS`; a longer `timeout` in the person's or the folder's own settings raises it, up to a minute; a plugin's doesn't, and the desktop app waits that much longer before it ends the runner). SessionStart, CwdChanged and FileChanged
hooks get `CLAUDE_ENV_FILE`, whose exports every later command reads first. A hook
that leaves a program holding its output answers 10 seconds after it ends (the
machine's `quietMs`), and an allow, a rewrite or added context from it is not
believed, in Claude Code's words. `CODER_SHELL_PREFIX` wraps hook commands too; a
Bash PostToolUse hook gets `tool_response.bashEditDiff` when CODER_BASH_EDIT_DIFF
is on; `CODER_TOOL_MEMORY_CGROUP_EXCLUDE` names the kinds the memory cap covers
(`hooks`, `lsp`, `helper`; `none`, `all-new`), never a hook that can block.
Tests: `test/hooks-more.test.mjs`.

**Interrupt and MessageDisplay hooks** (2026-12-19, Claude Code's events). Interrupt
runs once when a turn of the main chat ends stopped (Stop, Esc, the voice's or the
phone's stop, another chat's `stop_chat`, a scheduled run that waited too long), a
No ends it, or the checker's denial or a PermissionRequest hook's `interrupt: true`
does; its input has `source` (user, session, system; the matcher), `reason` (stop,
permission_denied, other) and `via` when known (terminal: the chat's own window;
client: the voice, the phone, another chat). The page sends `by`, `reason` and `via`
with `/stop` (`stopInfoOf`); its output and exit code are not used, `async` is
ignored, 30 seconds by default. The turn does not wait for it; the page waits, up to
the hooks' time (at most a minute), before it ends the chat's runner, which would end
them (`interrupting` in `/state`). MessageDisplay runs once per answer of Coder's, as
Claude Code's does outside its terminal (`index` 0, `final` true, the whole answer in
`delta`, a `turn_id` and `message_id`); its `displayContent` replaces only what the
chat shows (empty hides it), the conversation keeps the original; 10 seconds by
default; a failure shows the original and says nothing; with such hooks the answer
is not drafted word by word. Both come from the chat's hooks like every other event,
so they run only where hooks run (a trusted folder; none in a read-only chat). Coder has no rewind of a
running turn, so `reason: "rewind"` never comes. `coder-hookevents.mjs`; tests:
`test/hooks-interrupt-display-1219.test.mjs`.

**A monitor on a WebSocket, and Monitor rules** (owner, 2026-11-10: "yea do all of
them"). `monitor` takes `ws: { url, protocols }` in place of a command (Claude
Code's WebSocket source): each text message is one event, a binary one comes as
"[binary frame, N bytes]", a message over 1 MiB ends the watch, and when the socket
closes Coder is told its close code (`coder-tools.mjs`'s `ws_watch`, run as the
monitor's command, through the chat's network list; never a private, link-local or
cloud-metadata address). Its input is checked in Claude Code's words (`wsProblem`).
It is refused under a rule denying every Bash command (and Coder has no monitor
tool then), asked about by the owner alone under one asking for every Bash command,
asked about without a `Monitor` allow rule (no "don't ask again"), and judged by
the checker in Auto (`wsDecision`). `Monitor` and `Monitor(…)` rules join Bash's
for a monitor's command (`monitorRules`); in Auto, every Monitor allow rule is set
aside (`droppedInAuto`). Tests: `test/monitor-ws.test.mjs`.

**CODER_SHELL** (Claude Code's `CLAUDE_CODE_SHELL`). The environment's
`CODER_SHELL` runs Coder's commands (and the owner's `!` commands) in bash or zsh,
by name or by its full path in /bin, /usr/bin or /usr/local/bin; anything else is
bash (`shellOf`). zsh is in Coder's image; in zsh, the startup file's snapshot is
zsh's (`SNAPSHOT_TAKE_ZSH`, from `~/.zshrc`), its extended patterns are off, and
the command runs through `eval`, as Claude Code runs it. Hooks always run in bash (or,
with a hook's `shell: "powershell"`, in PowerShell: pass 6 below). The bash tool's
description names that shell, "(zsh)" and `~/.zshrc` in zsh, as Claude Code's Bash
description names the user's shell (`cmdShell`, the machine's shell; it had been
given the owner's `!` command by mistake: the cache fix's follow-up, 2026-11-14).
Tests: CD385e, CP8 in `test/cache-prefix.test.mjs`.

**Auto mode rules, refusing instead of asking, and working folders** (owner,
2026-11-10: "yea do all of them"). Settings keeps the owner's auto mode rules as
Claude Code's `autoMode` block (`autoModeSetting`, `machineAutoMode`; Claude Code
reads it only from the user's own settings): `environment`, `allow`, `soft_deny`
and `hard_deny`, lists of sentences, with `"$defaults"` splicing in Coder's
built-in entries (a list without it replaces them, and saving says so); the checker
reads them in Claude Code's order (`checkerRules`, `checkerSystem`).
`classifyAllShell` sends every command an allow rule would approve to the checker
in Auto (`autoRulesCover`). "Refuse instead of asking" left Settings on 2026-12-15
(the owner: the Permissions page decides what asks; `POST /settings` refuses
`denyInstead`); a settings file's `permissions.denyInsteadOfPrompting` still refuses a
step that would show a card, in Claude Code's words (`DENY_INSTEAD_TEXT`), and Coder
goes on; 20 in a row end the turn. The rules list keeps a repository's working folders (Claude Code's
`permissions.additionalDirectories`, `dirs`, `dirProblem`): each one that is a
folder where the commands run (in the admin sandbox, round 5) joins the chat's
working directories (`extraDirsOf`), and Coder is told of them; one that is not
is said in the chat. Tests: `test/auto-rules.test.mjs`.

**Bash docs pass 6: the last differences** (owner, 2026-11-10: "yea do all of
them"). Tests: `test/pass6.test.mjs` (CD387 to CD398).
- *A hook answers the question card* (owner, 2026-11-11: "Want it added";
  Claude Code's AskUserQuestion with a PreToolUse hook: "echo back the original
  questions array and add an answers object"): a hook sees `ask_user` as
  AskUserQuestion (`questions`, each with `multiSelect`); its `allow` with
  `updatedInput` answers the card itself (`hookAnswers`, `answeredText`), which
  is not shown, and Coder goes on in the same turn, told in Claude Code's words
  ("Your questions have been answered: …"; "The user answered: …" when an answer
  is not one of the choices or has notes; "The user did not answer the
  questions." when none was given). Several choices are joined with ", " as
  Claude Code joins them (`joinLabels`, `splitLabels`). Its `allow` alone, or an
  ask rule on AskUserQuestion, still shows the card; answers of the wrong type
  are refused in Claude Code's words. The chat shows a note with the answers.
- *A hook's allow in Plan mode* (Claude Code's "Hook approvals in plan mode"):
  a PreToolUse hook's `allow` no longer runs a command or a WebSocket watch that
  isn't read-only in Plan mode (the card, or the checker, as with no hook); its
  `updatedInput` still applies; `allow` with `updatedInput` on `exit_plan_mode`
  approves the plan without the card, back to the owner's start mode
  (`planExit`, the Worker's `prePlanMode`).
- *Tool-name wildcards* (`toolGlob`, `toolGlobMatches`): deny and ask rules take
  `*`, `B*`, `mcp__*`; an allow one is skipped, with Claude Code's point said. A
  tool a deny rule names bare or by wildcard is no longer offered to Grok
  (`toolDenied`), Coder's other tools and `web_search` (`WebSearch`)
  included; an ask rule on Coder's other tools shows a card first.
- *The repository's own settings* (`repoSettings`, `withRepoRules`): its
  `.coder/settings.json` and `.coder/settings.local.json` give their deny and
  ask rules always; their allow rules and `additionalDirectories` only once the
  owner turns on "Trust this repository's settings" in the rules dialog (Claude
  Code's workspace trust; `setTrust`), with Claude Code's warning until then
  (`heldNote`); their `env` reaches the commands under the owner's own
  variables, minus what a repository shouldn't set (`REPO_ENV_OFF`); their read
  and write blocks and `disableAutoMode` turn on. Never in a job from GitHub.
  Also read (2026-11-20): `attribution` and `includeCoAuthoredBy` (hide or
  replace the Coder-Chat trailer and the pull request's "Made with Coder" line:
  `attributionFrom`, `commitMarks`, `madeWith`), `language` ("Always respond in
  …" in Coder's instructions) and `maxEffortLevel` (caps the chat's effort:
  `capEffort`). Not `effortLevel` (waits for the owner: it could raise spending).
  `outputStyle` is read since 2026-12-15 (see "Output styles" below).
- *The credit line on a local chat's commits* (2026-12-05; Claude Code's
  `attribution`). Coder makes no commit itself on the person's computer: its
  instructions tell the model what to end a commit message and a pull request's
  body with (`localCredit` in `container/server.mjs`, `localGitRecipes` in
  `container/coder-agent.mjs`; a helper is told the same). The default commit
  lines are `Co-Authored-By: Coder (Grok 4.7) <coder@gofarther.dev>`, naming
  the model that ran the turn, a helper's own model on a helper's commits
  (2026-12-07, as the reference names its model; `coAuthorLine` in
  `container/coder-model.mjs`), and `Coder-Chat: <the chat's link>`; a pull request's is "Made with Coder:
  <link>". The person changes them with `attribution.commit` and
  `attribution.pr` (an empty string for none), `attribution.sessionUrl: false`
  (no link), `attribution: false` (nothing at all) or the older
  `includeCoAuthoredBy: false`, in `~/.coder/settings.json`, the project's
  `.coder/settings.json` or `.coder/settings.local.json`, the later file over
  the earlier, read again with every message. The person's own `!` commands get
  nothing. (The Changes card's Create PR button, whose own commit got nothing
  either, was removed on 2026-12-05.) Tests:
  `test/credit-local-1205.test.mjs`.
- *Instruction files* follow `@path` imports (four hops, not in code, never
  outside the project: `importTokens`, `importTarget`), and a file a Read deny
  rule covers is held back with Claude Code's "Instruction file not loaded"
  note (`instructionWithhold`, `withheldNotes`).
- *`disableAllHooks`* by Claude Code's settings precedence: the repository's
  local file, then its shared one, then the owner's, once "Trust this
  repository's settings" is ticked. Unticked, as Claude Code 2.1.323 does for a
  repository you have not trusted, the repository's value turns off only its
  own hooks, never the owner's (`hooksForTurn`'s `trust`).
- *The working folders' instructions* (`extraInstructions`): with the
  environment's `CODER_ADDITIONAL_DIRECTORIES_CODER_MD` (Claude Code's
  `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD`), each working folder's CODER.md,
  .coder/CODER.md and .coder/rules load as the project's do.
- *The write block* (outside Bash: the file tools; Claude Code's
  `permissions.blockWritesOutsideWorkingDirectories`, here
  `CODER_BLOCK_WRITES_OUTSIDE_WORKING_DIRECTORIES`): write and edit refuse a path
  outside the working folders, and a repository's settings files anywhere, in
  Claude Code's words (`WRITE_BLOCKED`, `SETTINGS_WRITE_BLOCKED`); Coder's
  scratch folder and memory file stay writable.
- *Turn off Auto mode* (Settings; Claude Code's `disableAutoMode`): chats start
  in Accept edits, and Auto is offered nowhere (menu, cards, plan approval);
  the machine keeps every way into Auto out (`offAuto`).
- *Blocked sites* (an environment's network setting; Claude Code's
  `sandbox.network.deniedDomains`, `hostDenied`): refused by the gate in every
  setting, Full and a saved key's sites included, in Coder's words (`DENIED`);
  Full with blocked sites goes through the gate (`netWalled`).
- *Claude Code's names in the Environment window* (`ownerCoderVars`, batch 14):
  a Claude Code switch such as `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` typed in the
  Environment window works as Coder's own `CODER_` name does; when both are typed,
  the `CODER_` one wins. The Claude Code name still reaches commands as a variable.
- *The subprocess environment scrub and script caps* (`coder-scrub.mjs`; Claude
  Code's `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` and `CLAUDE_CODE_SCRIPT_CAPS`, here
  `CODER_SUBPROCESS_ENV_SCRUB` and `CODER_SCRIPT_CAPS`): credentials by Claude
  Code's own name and value rules leave the variables commands and hooks get
  (GitHub tokens, proxies and git's config stay; an index address loses its
  password); on by default in jobs from GitHub. With the scrub on, a capped
  script runs only so many times a chat (counts kept on the machine).
- *Per-command hosts in Auto mode* (Claude Code's `allowed_domains` on Bash and
  Monitor): a command may name hosts beyond the network list; the checker
  reviews them with the command (allow rules and hook allows approve the
  command, not the hosts); a card an ask rule shows lists them; once approved
  the command gets its own pass to the gate (`openFor`, `passOf`, in its proxy
  address), which opens them for it alone while it runs; an unlisted host is
  refused in Claude Code's words (`UNLISTED`). Refused with network None or
  without the gate; ignored in other modes and from GitHub. **Switched off since
  batch 7 of "Go Claude Code way" (2026-11-22):** Claude Code's cloud has no list
  a command can widen (only its sandbox on a person's own computer does), so on
  Limited the machine passes `hostLists: "fixed"` (`hostListsFor`): the input is
  not offered and Auto refuses one (`HOSTS_FIXED`); another host is an
  environment change the owner approves. The opening code stays, unused.
- *PowerShell* (`coder-ps.mjs`; Claude Code's PowerShell tool, opt-in on Linux):
  `CODER_USE_POWERSHELL_TOOL` offers it where the machine has pwsh (the full
  image installs PowerShell 7 from Microsoft's own package list), with Claude
  Code's description, rules in the shape of Bash's (`PowerShell(...)`, aliases
  canonicalized, every part must be allowed; `psDecision`), read-only cmdlets,
  its Start-Sleep check; it runs with no profile, non-interactive, the execution
  policy bypassed unless `CODER_POWERSHELL_RESPECT_EXECUTION_POLICY`, and its
  folder kept between commands (`psCommand`). `CODER_DEFAULT_SHELL=powershell`
  runs the owner's `!` commands in it; hooks take `shell: "powershell"`.
  (What only reads, and the rest of its checks, moved to pass 7.)
  Since 2026-11-13 its script is Claude Code 2.1.323's (`psScript`): its own line before the command (`PS_PREAMBLE`,
  left out before one that must open a script, `psMustLead`), and it ends with `$host.SetShouldExit` (`exit` only in
  restricted language mode). Test CD566. pwsh starts as Claude Code starts it (`pwshRun`): `-Command` and the script,
  not `-EncodedCommand` (Claude Code's only inside its sandbox; with it, pwsh wrote errors as `#< CLIXML <Objs …>`),
  for the tool, the `!` commands and PowerShell hooks; for the tool, Claude Code's `NO_COLOR=1` and
  `PYTHONIOENCODING=utf-8:surrogateescape` unless set (`PS_TOOL_ENV`). The tables: the machine says `TERM=linux` (as
  Claude Code's own cloud machine does), which gives pwsh no width (-1), so `Get-ChildItem` printed only its
  "Directory:" line; pwsh gets `TERM=xterm-256color` (80 columns) when TERM is linux, dumb or not set (`PS_TERM`).
  Test CD569 (real bash, zsh and sh, with a stand-in pwsh).

**Bash docs pass 7: the rest, cloud only** (owner, 2026-11-11: "Yea we need to
build the rest of the batch tool, remember we are not doing local rn with only
doing cloud"). Tests: `test/pass7.test.mjs` (CD399 to CD406). Left out as
terminal-only: Ctrl+Enter's "send now" and the `/permissions` "Recently
blocked" tab (Claude Code's apps answer `/permissions` with "isn't available in
this environment").
- *PowerShell read by PowerShell itself* (`coder-psparse.mjs`): Claude Code's
  parse script, word for word, runs with pwsh on the machine as the AI's user,
  never in the project's folder (`coder-tools.mjs`'s `ps_parse`; two tries,
  `CODER_PWSH_PARSE_TIMEOUT_MS`, 5 s each; once a job per command); its answer
  is read Claude Code's way into the commands at every depth (`psTransform`,
  `psCommands`). Pass 6's check read the text, so a command hidden in brackets
  or a string (`Write-Output "$(Remove-Item x)"`) passed for read-only and got
  past deny rules: closed.
- *Claude Code's 24 safety checks* (`psSafetyWhy`), in its order and words
  (Invoke-Expression, a dynamic name, a nested pwsh, encoded parameters,
  download and run, Add-Type, New-Object outside ConstrainedLanguage's types,
  -FilePath scripts, Invoke-Item, scheduled tasks, ForEach-Object -MemberName,
  elevation, script blocks, sub-expressions, expandable strings, splatting,
  `--%`, .NET calls and types, environment writes, module loading, alias and
  variable writes, WMI), then `using`, `#Requires` and the background `&`;
  provider and network paths (`psProviderWhy`), file redirections, git beside
  a cd or an archive, writes into .git (`psCompoundWhy`). A command it cannot
  parse is asked about ("Command contains malformed syntax that cannot be
  parsed: …"), its pieces still meeting deny rules.
- *The decision* (`psDecision`): deny rules on the command or any command in
  it; then removals Claude Code never allows; ask rules; the safety checks;
  each command allowed by a rule (read ahead in full) or only reading, by Claude
  Code's table of cmdlets and their own settings (`PS_READ_TABLE`,
  `psCommandReadOnly`: no shortened setting, no variable-writing setting, no
  unusual error mode) with its paths inside the working folders; a chain or any
  statement that is not a plain pipeline asks; in Accept edits, Claude Code's
  file commands (Set-Content, Add-Content, Remove-Item, Clear-Content) inside the
  working folders run (`psEditsOnly`). In Auto, the checker judges what would ask
  (`readOnly` and `covered` say when it is not needed).
- *Remove-Item* (`psRemovals`, with rm, del, erase, rd, ri, rmdir): a system
  path (the root, a top-level folder, the home folder) or a wildcard target is
  refused in every mode, in Claude Code's words; a variable reads as empty
  (`$dir/*`); a recursive removal of the working folder or a folder above it
  asks (the checker in Auto).
- *PowerShell's own exit codes* (`psExitMeaning`): exit 1 is a normal result
  from grep, rg, egrep, fgrep, findstr, git grep and git diff, and from a search
  piped into a formatting cmdlet. *Its env files* (`psEnvLine`): the owner's
  `CODER_ENV_FILE` and the hooks' env file reach PowerShell only when every line
  is a plain assignment, then all of them (`t.psPrefix`, the exec's `ps`).
- *A risky `rm` under the owner's own Ask rule* asks in Auto instead of being
  refused; `CODER_DISABLE_DANGEROUS_RM_TIMEOUT` lets the checker decide (with
  the checker on), and `CODER_DISABLE_SUBSTITUTION_RM_PROMPT`,
  `CODER_DISABLE_INLINE_SHELL_RM_PROMPT` and
  `CODER_DISABLE_MOUNTED_DRIVE_RM_PROMPT` loosen `dangerousRm` (`off`). From the
  environment's own variables only (`rmChecksOff`).
- *Hook notes for the checker* (Claude Code's `classifierContext`): a
  PostToolUse hook's note about a result goes to the Auto mode checker, never to
  Grok (`checkerNotes`, `checkerTranscript`'s `notes`), at most 2,000
  characters a call, dropped with a refused or replaced rewrite of its own, and
  marked as unverified context from the application.
- *`duration_ms`* in PostToolUse input: the tool's own running time, without
  its card or its PreToolUse hooks (`ranAt`, `doneAt`).
- *The "don't ask again" rule on a PowerShell card* (live test 30, 2026-11-11;
  CD407): Claude Code's (its `Le`; `psExactRule`): the command itself for its
  safety checks, provider paths and file redirections; none for a command it
  cannot parse, the git, archive and .git checks or deleting the working
  folder, or with a `*` or a line break in it; on the last question, each
  command that needs approval, exactly; never one too long to be kept
  (`RULE_MAX`, as Bash's cards). Coder offered `PowerShell(Write-Output *)`, a
  rule for every Write-Output (`psSuggest`, gone). As in Claude Code, a rule
  offered on a safety check does not skip that check next time.
- *The note after a blocked site* (live test 32, 2026-11-11; `coder-proxy.mjs`'s
  `blockedNote`): a site on the environment's blocked sites list is no longer
  followed by "ask the owner to allow it with propose_env (allow_host)", which
  can never work for it (that list wins over anything allowed); Coder is told
  that only the owner can take it off the list.

**Bash docs pass 8** (owner, 2026-11-11: "go back to Claude Code docs and see if
we're missing anything", then "Yes pls" to building all of it, the safety holes
first). Tests: `test/pass8.test.mjs` (CD408 on).
- *The wrappers Claude Code looks past* (`coder-shell.mjs`'s `unwrapSteps` and
  `progName`, from its tables in 2.1.322): deny and ask rules, and the risky-rm
  check, try every form of a command: as written, without its assignments,
  without each wrapper (`time -p`, `nohup`, `timeout` and its options, `nice
  -n`, `stdbuf`, `watch`, `flock`, `setsid`, `exec -a`, `chrt`, `taskset`,
  `ionice`, `strace`, `ltrace`, `unshare`, `nsenter`, `env -S`, `sudo`, `doas`,
  `pkexec`, `command`, `builtin`, `noglob`, `nocorrect`, bare `xargs`), and the
  program without its path (`/usr/bin/git`). `command -v` is itself. (CD408)
- *Variables and brackets for deny and ask rules* (`readCommand`'s `vars`;
  Claude Code 2.1.290 and 2.1.309): a plain value set earlier at the top level
  (`NAME=value`, `export`, `declare`, `typeset`, `readonly`, `local`) is put in
  where a later part names it; a `cd` in brackets moves only its group, and git
  after one asks. `cp` and `mv` into a folder count the files they write there;
  a wildcard in grep's pattern place counts as a path. Only stricter: the allow
  path reads a command as before. (CD409)
- *Local addresses at the gate* (`coder-proxy.mjs`'s `localKind` and
  `LOCAL_REFUSED`): in every network setting, Full too, a name that resolves to
  a loopback, link-local or private address, or such an address written as
  numbers, gets a 403 in Claude Code's words ("Connection to … blocked: resolved
  to a loopback address"), recorded for the command's note. A command still
  reaches its own localhost directly. (CD410)
- *Accept edits is Claude Code's cloud "default" for commands* (`byCommand` in
  `bashDecision` and `psDecision`; its permission-modes docs: "Accept edits
  corresponds to `default` mode: cloud sessions pre-approve file edits
  regardless of mode"): file tools change files without asking; a command that
  changes files asks. A repository's `.coder/settings.json`
  `permissions.defaultMode` `"acceptEdits"` lets commands change files again
  (`fileEdits`); `"plan"` starts its new chats in Plan (`startMode`); `"auto"`
  is not taken from a project. (CD411)
- *Background commands keep the chat's keys* (`coder-egress.mjs`'s `bgAlive`):
  the chat's last job's pass works while its background commands run, so a dev
  server or a monitor keeps the environment's keys and `gh` (never for a job
  from GitHub); GitHub Actions logs follow their redirect (`LOG_PATH`,
  `LOG_HOSTS`) without the login; a network change reaches a chat whose
  background commands run. (CD412)
- *The wake* (`coder-watch.mjs`'s `WAKE_PATH`, `handleWake` and
  `backgroundCheck`; `server.mjs`'s `noteWake` and `wakeIdle`): when a chat with
  no job has a background command end or a monitor print, its machine asks the
  Worker to look now (within `JOB_CHECK_MS`, 5 s), with the chat's last job's
  pass: once for each new piece of news, and, while the Worker says the job is
  still being saved, again every `WAKE_GAP_MS` up to `WAKE_TRIES` times. The
  Worker runs the every-minute look's own check for that chat. (CD413)
- *A repository's own command settings* (`server.mjs`'s `REPO_OWN_ENV`,
  `REPO_OWN_KEYS` and `withRepoOwn`): Claude Code's names in its `env`
  (`BASH_DEFAULT_TIMEOUT_MS`, `BASH_MAX_TIMEOUT_MS`, `BASH_MAX_OUTPUT_LENGTH`,
  `CLAUDE_CODE_USE_POWERSHELL_TOOL`, `CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR`,
  `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS`, `CLAUDE_CODE_TOOL_MEMORY_LIMIT`,
  `CLAUDE_ENV_FILE`, `CLAUDE_CODE_SHELL`) and its `bashOutputMaxChars`,
  `defaultShell` and `respondToBashCommands` keys set Coder's settings of the
  same meaning, under the owner's environment (Claude Code: the launch
  environment "takes precedence instead"). What Coder is told names the file.
  Never in a job from GitHub. (CD414)
- *SessionStart on "resume"* (`server.mjs`'s `SEEN_CHATS`; `coder-agent.mjs`'s
  `resumeCost`): the first message after the machine started again, in a chat
  with messages, runs its SessionStart hooks as `resume` (Claude Code's cloud
  runs them "on every session including resumed"), with Claude Code 2.1.251's
  four fields once Coder has answered: `seconds_since_last_response` (the
  Worker's `lastAt`), `context_tokens` (about 4 characters each),
  `prompt_cache_likely_expired` (after 5 minutes) and
  `estimated_cache_write_usd` (at Grok 4.7's $2.00 a million input tokens). The
  hook env file is kept. A summary's SessionStart sets no title. (CD415)
- *Auto mode's details* (CD416): a command whose every part is allowed by a
  kept rule or read-only needs no check (`partsAllowedOrReadOnly`; Claude Code:
  "All pipeline commands are individually allowed, some only by the read-only
  allowlist"). Plan's checker runs only while Auto mode is available
  (`planChecks`), and a dangerous removal there is handled as in Auto
  (`rmAuto`); a job from GitHub with Auto mode off refuses what would need the
  checker. A command's protected-path writes ask on the sensitive-file card in every
  mode, Auto and Plan with the checker too, as Write and Edit do (the owner,
  2026-12-14; Claude Code's auto mode hands them to its classifier instead). Before a command that can discard
  uncommitted work (`discardsWork`), the checker is shown `git status`
  (`gitStatusLine`, untracked files always). A mode switched while a check ran
  drops its verdict and asks the owner (`MODE_SWITCHED`). No verdict
  (`checkAction`'s `kind`): "hard" (the checker declined: "retrying won't
  help", not checked again in the job), "transient" (an unreadable answer) or
  "unavailable" (no answer), each waited out longer before the next check
  (`noVerdictWait`, 1 s doubling to 30 s), the turn stopping after
  `NO_VERDICT_STOP` (10) responses in a row, a PermissionDenied hook's retry not
  passed on, and the page's dim "Not run · auto mode's check had no usable
  answer" row. The block counts are kept in a file of root's beside the memory
  folders (`checksKeep`), so they outlive the machine's sleep. The checker has
  the default rules of Claude Code's `claude auto-mode defaults` (2.1.322) that
  Coder's machine can meet: 60 block rules and 12 allow rules (28 and 9 before),
  about 7,200 more characters per check.
- *Hooks meeting commands* (CD417, CD418). A PermissionRequest hook's allow
  with `updatedInput` sends the call through again with it, "re-evaluated
  against deny and ask rules" only: its PreToolUse hooks are not run again, an
  ask rule shows the owner the card (no hook again), and the page shows the step
  once, with the new command. Its `updatedPermissions` apply (`applyUpdates`):
  addRules, replaceRules and removeRules on the job's rules (an allow rule for a
  settings file kept as the owner's "don't ask again"), setMode, and
  addDirectories / removeDirectories, which change this job's working folders
  (checked by Coder's machine as the owner's extra folders are, `addWorkdirs` /
  `removeWorkdirs`; in place before Coder's next step; whatever the
  destination, for this job only, never saved; the project folder and the
  chat's other repositories are never removed). Its `permission_suggestions` are Claude Code's
  `{toolName, ruleContent}` entries (`ruleEntry`, `entryRule`). An exec-form
  hook gets `${CLAUDE_PROJECT_DIR}` as the path in `command` and each of `args`,
  a PowerShell shell-form hook `${env:CLAUDE_PROJECT_DIR}` (`hookShell`). A
  PowerShell call is `PowerShell` for every hook (`callTool`), and `if:
  "PowerShell(Remove-Item *)"` matches each command it runs, nested ones too
  (`psAllParts`). A call that never ran fires neither PostToolUse nor
  PostToolUseFailure, and a command that fails its input checks (empty, too
  long, a control character, a long foreground sleep) fires no PreToolUse
  either. A Bash matcher on a Monitor's command gets a Bash call (`asBashInput`)
  whose allow and `updatedInput` count for nothing (`withoutGrant`), never for a
  WebSocket watch nor with an `if` naming Monitor. SessionStart's variables stay
  for the chat; CwdChanged's and FileChanged's go in a second file, emptied at
  each CwdChanged (`envKind`, `hookEnvLine`). A PreToolUse `"defer"` is
  ignored. Hook input has `prompt_id`, and PostToolUseFailure `duration_ms`.
- *PowerShell's details* (`test/pass8-ps.test.mjs`, CD419 to CD425), each from
  Claude Code 2.1.322's own program. Exit codes (`coder-psparse.mjs`'s
  `psExitOf`, `psLastSegment`, `psProgram`): read from the command's text and
  whether it printed anything, not from its parse; the last part's program,
  or, when nothing was printed, the search before its formatting cmdlets
  (`Select-Object`, `Sort-Object`, `Group-Object`, `Get-Unique`,
  `Format-Table/List/Wide`, `Out-String`, `Out-Host`; not `Out-Null`); a
  quoted `|` is no pipe; robocopy's 0 to 7 and `where.exe`/`fc.exe`'s 1 are not
  failures; after a `&&`, or when the output says a command was not found, it
  is one. A program by path or with a dot (`dotnet.exe`, `./build.ps1`) is
  allowed only by a rule whose first word names it as typed
  (`psProgramRule`): `PowerShell(dotnet.exe build *)` yes, `PowerShell(*)` or
  `PowerShell(dot*)` no. A rule that is exactly the whole command allows it
  (several commands too); a `&&` chain still asks the first time, as Claude
  Code's does, offering each part's rule, then the chain's own. Deny and ask
  rules on a call's settings (`PowerShell(run_in_background:true)`), and
  `PowerShell(command:…)` kept but never matching, with Claude Code's warning.
  In Auto, Claude Code's own lists of broad rules are dropped
  (`coder-checker.mjs`'s `droppedInAuto`, word for word, for Bash and
  PowerShell: `PowerShell(*)`, `PowerShell(pwsh *)`, `PowerShell(iex *)`,
  `Bash(python -c *)`…; `Bash(make *)` now stays, as in Claude Code), and
  `classifyAllShell` covers PowerShell. A PowerShell card has no "switch to
  auto mode". In Accept edits a path argument with a quote character asks,
  in Claude Code's words (`PS_QUOTED_WHY`): `Set-Content .\notes.txt "It's
  done"` asks, `-Value "It's done"` does not. `CODER_SHELL_PREFIX` never wraps
  a PowerShell command, an exec-form hook or a PowerShell hook (`noPrefix`).
- *The small ones* (`test/pass8-small.test.mjs`, CD426 to CD436). A low-memory
  warning in Settings (`memWarnGib`, Claude Code's
  `CLAUDE_CODE_WARN_MEMORY_FREE_GIB`: "Low memory: … is available to this
  session.", from MemAvailable or what is left under the commands' memory cap,
  `memAvailable`, which reads cgroup v2's `memory.max`/`memory.current` or
  v1's `memory.limit_in_bytes`/`memory.usage_in_bytes`: some machines have v1
  for memory, CD523); it and the low-disk warning are off unless chosen, and said
  again only after the figure was back above 1.25 times the line
  (`WARN_REARM`). Every command and the setup script have
  `CLAUDE_CODE_REMOTE=true` (`REMOTE_MARK`); no `OTEL_*` variable reaches a
  command (`withoutOtel`). zsh: the snapshot lists options with
  `KSH_OPTION_PRINT` off (with it on, every option was set from the "name
  on/off" list, `noexec` too, and commands came back empty, as in Claude Code
  before 2.1.321), and every command turns zsh's bare glob qualifiers off
  (`*(e:…:)` runs code), Claude Code's own line. The bash tool's description
  says the real timeouts and the real shell's startup file. An output file cut
  at 64 MB says so ("Output exceeded the 64MB persist limit; only the first
  64MB were saved to: …"). A monitor at its deadline says how many events it
  delivered, and with none, "widen the filter if silence was unexpected". The
  settings a command may be given in front and still only read are Claude
  Code's list and check (`rbEnvSafe`). "Don't ask again" never offers a rule
  wider than the command (`PREFIX_REFUSED`, `exactRule`). A rule the owner
  changes while Coder works counts from its next tool call (the Worker's
  `tellRunning`, the machine's `/rules`, the loop's `freshRules`). A note goes
  with Yes and No only. A chat with several repositories reads none of their
  `.claude` settings (`several`). Left as they are: Claude Code's
  `CLAUDE_CODE_STRICT_INLINE_SHELL_RM_PROMPT` (Coder already always asks, the
  owner's choice), typed `/tasks` and `/add-dir` (buttons do both; typed slash
  commands were removed on 2026-11-05), and a stuck-prompt notice (not found in
  Claude Code 2.1.322).

**Bash docs pass 9, part A** (owner, 2026-11-11: "Yes pls" to building pass 9's
list in order, the two bugs pass 8 added and the safety gaps first). Each from
Claude Code's docs and its program, 2.1.322. Tests: `test/pass9-a.test.mjs`
(CD437 to CD454).
- *Pass 8's two bugs*: in Coder's cloud Accept edits (Claude Code's
  "default"), an allow rule for a command no longer approves its
  redirection's file: one outside the project, a `~` or a wildcard one asks,
  and one inside asks in Claude Code's words (its RZt: "… needs approval. The
  path is inside the working directories for this session …"); a tee's file is
  a part a rule may approve (CD437). Bare `nice`, `nice --` and `stdbuf -o L`
  are looked past again (`coder-shell.mjs`'s `processWrappers`) (CD438).
- *Too complex to check* (`parseShell`'s `complex`, `subsOf`, `arith`): a
  command hidden in `(( ))`, `$(( ))`, `$[ ]` or a `[[ ]]` test is read (a deny
  rule refuses it) and the command asks in Claude Code's words ("Arithmetic
  expansion references variable or non-literal: …", "[[ ]] test contains
  expansion / command / process substitution"); a no-break space or other
  Unicode blank asks ("Contains Unicode whitespace"); a lone surrogate too. A
  `&` asks in Claude Code's words whatever rule matches (`BG_OP_WHY`); in Auto
  it goes to the checker. A command that can't be parsed counts as a risky
  removal (`RM_UNCHECKED`), unless Claude Code's checks of the whole text
  (`textReasons`) catch it first: then, where the owner is asked, theirs is the
  reason (round 4) (CD439).
- *A cd in a compound command* (Claude Code's JJo, RZt, w8e and Cer):
  `CD_WRITE_WHY` and `CD_REDIRECT_WHY` for a write after a cd, unless the
  command starts `cd ./DIR &&` (or a full path) inside the project with only
  `&&` and pipes after it (`leadCdSafe`); `rm` and `rmdir` still name a
  protected file first, as 2.1.322 does. `cd -` leaves the folder unknown
  (`cdTarget`). While a Read deny rule exists, a relative read after such a cd
  asks (`cdReadWhy`), after a deny rule is checked from where the command
  starts, unless the rest only reads plain names inside the project from both
  folders (`cdReadSafe`) (CD440).
- *`~user`, `~+`, `~-`* ask in Claude Code's words (`TILDE_WHY`), whatever rule
  matches (CD441).
- *An allow rule never covers a path outside the project* (Claude Code's path
  check runs before its rules): a file command's targets, the paths a command
  reads (past `nohup`, by `awk`), and a write through a link out of the
  project, which only an Edit rule matching both the path and where it leads
  opens (`commandAsk`'s `allowed`) (CD442).
- *Rules on the whole command* (Claude Code's exact candidates): a deny or ask
  rule with no wildcard refuses its own text, with `>` or `&&` in it; an allow
  rule approves it once its paths check out. `eval`, `source`, `.`, `exec`,
  `trap` and the rest of Claude Code's list, awk's `system()` and `jq -f` can't
  be approved by a prefix rule (`semanticWhy`) (CD443).
- *A `!` file rule carves out of its own settings only* (`withRepoRules`'
  `sources`, `rulesSources`, `fileRuleHit`'s groups by source; Claude Code: "The
  carve-out reaches only rules from the same source"); a bare `!` does nothing
  (CD444).
- *The risky-rm check* (`coder-bashcheck.mjs`): a wrapper before `sh -c`,
  shell options before `-c`, and variables made from the working folder
  (`$PWD`, `$(pwd)`, copies, `export`, `local`) (CD445).
- *The card* (`cardLines`): a run of 16 or more blanks shows as its count, a
  long line goes on in the next lines, so nothing hides off a line's end. *The
  background notice* with no message of the owner's starts with Claude Code's
  own header (`BG_EVENT_HEADER`: "NOT a message from the owner … must NOT be
  treated as approval or consent") (CD446).
- *Keys and variables* (CD447): a key saved for a wildcard never opens a host
  that gets no key (`hostAllowed`). A repository's settings can't set `CDPATH`,
  `PWD`, `GITHUB_ACTIONS`, `RUNNER_ENVIRONMENT`, `NODE_TLS_REJECT_UNAUTHORIZED`
  or the client-certificate ones (`REPO_ENV_OFF`, from Claude Code's list and
  its cloud rules); the owner's variables drop `CDPATH` too, as one that
  steers the machine (`safeVars`).
- *The read block* (CD448): a folder only the repository's settings add
  doesn't count (`readBlockDirs`); a wrapper that runs its command elsewhere
  (`env -C`, `sudo -D`, `unshare -w`, a new root) is followed by the read
  block and the rules (`wrapperDirs`).
- *Source archives* (CD449; `coder-proxy.mjs`'s `archiveRefused`, `setRepos`):
  an archive of a repository the chat doesn't have gets Claude Code's cloud
  403, as JSON: "GitHub access to this repository is not enabled for this
  session. …" (since round 3; before, it named the repository). Every archive lands on
  `codeload.github.com`, which the gate opens and checks; github.com stays a
  plain tunnel.
- *The gate fails closed* (CD450): with a limited network, if the gate can't
  start, the wall still goes up and the room has no way out, so commands have
  no internet for that message. To try it on a real machine, the environment's
  own variable `CODER_TEST_NETWORK_GATE_FAIL=1` (never a repository's) makes
  the gate fail to start for each message, and a network change mid-message
  that needs the gate fails the same way (`GATE_TEST_FAIL`, CD560; the owner,
  2026-11-13: "test what u are missing to test"). It only takes network away.
- *Hooks* (CD451, CD452): a PreToolUse hook's ask stays the owner's in Plan (the
  checker never approves it). A PowerShell hook gets Claude Code's ending
  (`PS_HOOK_EXIT2`), so a program's exit 2 blocks. Rules a PermissionRequest
  hook adds for the session last the chat (the job gives back
  `sessionRules`; the Worker keeps them in the chat's meta and sends them with
  each message, `sessionRulesOn`); for a settings file, deny and ask ones are
  saved with the repository's rules (`rulesSaved`).
- *PowerShell* (CD453): a folder change beside any other command asks in
  Claude Code's words (`PS_CD_COMPOUND_WHY`); an allow rule never covers a path
  outside the project; a rule ending `:*` is a prefix (`ruleRegex`); U+FEFF and
  U+180E are refused (`PS_INVISIBLE_REFUSED`).
- *Auto mode* (CD454): a narrow allow rule skips the checker only when the
  path checks pass too (`partsAllowedOrReadOnly` with where the command runs).

**Bash docs pass 9, part B** (owner, 2026-11-11, the same "Yes pls"): how
Claude Code's cloud machine runs commands, from its docs, its program (2.1.322)
and what its cloud machine does (seen in a cloud session that day). Tests:
`test/pass9-b.test.mjs` (CD455 to CD466).
- *zsh* (CD455, CD456): with no `CODER_SHELL`, commands run in zsh where it is
  installed, then bash, as Claude Code's cloud sessions do (`shellOf`);
  `CODER_SHELL` takes a full path anywhere that names bash or zsh and is there.
  Claude Code's checks for where bash and zsh read a command differently ask,
  in its words, before any rule (`parseShell`'s `complex`): an escaped blank or
  a word joined across lines, `~[…]`, `=cmd`, `<N-M>`, a brace with a quote
  outside quotes (`quotedBracesBlanked`); zsh's own builtins (`ZSH_DANGEROUS`,
  its list of 44); zsh's `cd OLD NEW` (`CD_TWO_WHY`). When a command also can't
  be parsed, the zsh reason is given, not "Parse error".
- *The machine's presets* (CD457, `cleanEnv`): Claude Code's cloud machine's:
  `TERM=linux`, `DEBIAN_FRONTEND=noninteractive`, `PYTHONUNBUFFERED=1`,
  `IS_SANDBOX=1`; no `LANG`, `CI` or `NO_COLOR`. git never waits for a password
  (`GIT_TERMINAL_PROMPT=0`, `GCM_INTERACTIVE=never`, `credential.interactive`
  off) and turns `git@github.com:` into https; the AWS and Google tools get
  Claude Code's `proxy-injected` placeholders. The clone has a normal `origin`
  (the repository's address, no login in it), so `gh` and other tools know
  which repository they are in (`prepareRepo`).
- *The owner's variables win* (CD458): the owner's and the repository's
  variables come after the machine's presets (`JAVA_HOME`, `TERM`, `GOPATH` …),
  never over its `PATH` and `HOME`; names that only start with PATH, HOME,
  SHELL or USER (`USER_POOL_ID`, `PATH_PREFIX`) now reach commands (`safeVars`).
  `GIT_EDITOR=true` comes after them all, as Claude Code sets it.
- *Each tool's proxy and certificates* (CD459, `toolProxyEnv`): Yarn, npm,
  global-agent, Electron, Docker, gcloud, fsspec and Java get the gate as their
  proxy, and the certificate settings of AWS, Cargo, Deno, gRPC, Hex, httplib2,
  Nix, pip and uv point at the gate's bundle. Java gets a trust store holding
  the gate's certificate (`javaTrustStore`), so Maven, Gradle and Java programs
  work behind the wall, saved keys included.
- *A scratchpad folder* (CD460): `/tmp/coder-scratch`, made private before
  each command (`SCRATCH_MAKE`). Coder is told to use it instead of `/tmp`, in
  Claude Code's words; a command's write there passes the path check (Claude
  Code: "Scratchpad files for current session are allowed for writing"), so a
  read-only command's output goes there without asking, and a file command is
  then as any other; hooks get it as `scratchpad_dir`.
- *Output in order* (CD461): a command's output and its errors come back as
  printed (`merge`: one stream, as Claude Code's one file); before, errors
  landed after everything else.
- *Commands that only read run at the same time* (CD462, `runsAhead`): several
  in one reply start together, in the order asked, while the job has time
  left; results come back in that order. One that changes something, a hook,
  the background or the script caps keep each in its turn.
- *Numbers* (CD463, `envNumber`): `300_000`, `300,000` and `3e5` as Claude Code
  reads them.
- *The gate* (CD464): its refusals carry `x-deny-reason: host_not_allowed`. A
  command that failed is told which connections to allowed sites failed while
  it ran, in Claude Code's words (`failedNote`: "[agent-proxy] While this
  command ran, 1 connection through the agent proxy failed: …"), up to three
  lines, newest first, and where to see them all: the gate's status page at
  Claude Code's address, `/__agentproxy/status` (no secret on it).
- *Four more settings from a repository* (CD465, `REPO_OWN_ENV`):
  `CLAUDE_CODE_SHELL_PREFIX`, `CLAUDE_CODE_TOOL_MEMORY_CGROUP_EXCLUDE`,
  `CLAUDE_CODE_DISABLE_BG_SHELL_PRESSURE_REAP` and
  `CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS`; the owner's own win.
- *Settings changed mid-job* (CD466): a repository's settings files are looked
  at before each step (`repoFilesStamp`) and read again when they change
  (`repoNow`): their rules, hooks and blocks count from the next step; a read
  block they drop stays on for the job, as Claude Code's does. Their env and
  folders wait for the next message.
- Left for the owner: when the same variable is in the environment and the
  repository's settings, which wins; and whether a variable edited in the
  environment reaches a chat already open before its machine sleeps.

**Bash docs pass 9, part C** (the same "Yes pls"): the rules and "don't ask
again", from Claude Code 2.1.322's own program. Tests: `test/pass9-c.test.mjs`
(CD467 to CD470).
- *The rule "don't ask again" saves* (CD467, CD468; `suggestFor`, `ruleShape`,
  Claude Code's uPn, mso and ter): the first two words and ` *` when the second
  looks like a subcommand and the first is no shell or wrapper, past the
  variables in front Claude Code counts as safe (`safeLeadVar`, its FD); a
  heredoc's command; a part over several lines, its first line; otherwise the
  command exactly as written. Over 38 commands, Coder's had differed in 16 (it
  saved `ls *` for `ls -la`); now all 38 are Claude Code's. Kept from Coder: no
  rule for a command whose program is worked out when it runs or that runs a
  command substitution, no exact rule with a `*` in it, and `eval` and the rest
  of Claude Code's list get the exact command. Each rule offered approves its
  command the next time.
- *An allow rule is tried against the command as typed too* (CD469,
  `allowTexts`, Claude Code's hY): `Bash(NODE_ENV=production npm run *)` matches
  its own command; and past `timeout` with its own settings (`-s KILL`,
  `--signal=…`, `-k 5`; Claude Code's CT): `Bash(npm test *)` covers
  `timeout -s KILL 30 npm test`.
- *Rules on a monitor's own settings* (CD470, `MONITOR_SETTINGS`,
  `monitorRules`): `Monitor(timeout_ms:*)`, `Monitor(description:…)` match what
  Coder asked the monitor for; Bash's (`Bash(run_in_background:true)`) are on
  Bash calls only (one had refused every monitor). Hooks see a monitor's own
  input in every event (`callInput`), never the background bash call Coder
  makes of it.

**Bash docs pass 9, part D** (the same "Yes pls"): `!` commands, background
commands, monitors and wording, from Claude Code 2.1.322's own program. Tests:
`test/pass9-d.test.mjs` (CD471 to CD484).
- *A background command stuck on a typed question* (CD478; `watchStall`,
  `stallNews`, `stallNotice`; Claude Code's stall watch): every look (5 seconds)
  notes its output's size; after 45 quiet seconds its last 1,024 bytes are read,
  and when its last line matches Claude Code's patterns (`(y/n)`, `[y/n]`,
  `(yes/no)`, "Do you … ?", "Press Enter", "Continue?", "Overwrite?") Coder is
  told once, after the round or at the next job's start (`stalls`; an idle chat
  is woken: `untoldOf`): 'Background command "…" appears to be waiting for
  interactive input', "Last output:", the tail, and Claude Code's advice. Claude
  Code's code reads the tail and then leaves it out under its heading; Coder
  puts it there. Never a monitor.
- *A monitor's limits* (CD476; `readMonitor`): the lines read together are one
  event (a WebSocket's messages one each), each line cut at 500 characters, the
  event at 3,000; 10 events at once, then one every 2 seconds; the rest counted
  and said ("[N events suppressed — …]"); after 30 seconds of that the monitor
  is stopped ("[Monitor stopped — too much output …]"). A line not ended yet
  keeps its last 1 MiB.
- *Stop while a command runs* (CD474, `STOPPED_RUNNING`): Claude Code's
  rejection and its correction ("this call was stopped while running, not
  refused before it ran …"); no failure hooks.
- *The owner's `!` command* (CD475): moved to the background after a command's
  default time (2 minutes; it waited the most, 10); one that printed past the
  inline limit reaches Coder as the saved output and its preview.
- *Small ones*: a background command that ends in its first second still gets an
  ID and its end notice (CD473); `printf '%s\n'` only prints (CD471); bash's
  `timeout_ms` is read as `timeout` (CD472).
- *Wording, Claude Code's* (CD479 to CD484): "Command timed out after 2m 0s"
  and "Command killed: output file exceeded 5GB" before the output
  (`ccDuration`, its own time format); a command moved at its timeout shows its
  last 2,000 bytes from a line start under "[… earlier output omitted; full
  output: …]" (`movedSoFar`); one the owner moved, no output and no "You will be
  notified when it completes"; blank lines at an output's start and white space
  at its end dropped; a failure cut only past 11,024 characters; a saved
  output's preview ends at a line break; "(PowerShell completed with no
  output)"; the long `sleep` refusal names the monitor tool; "Monitor started
  (task …, expires in 5m …)", "stream ended", "ended without producing output
  (exit 0)", "script failed (exit 4)", "stopped" (`monitorStarted`,
  `monitorSaid`); a monitor deadline past an hour refused ("timeout_ms must be ≤
  3600000"); the stop tool's replies (TaskStop's JSON, "Task … is not running
  (status: …)", "No task found with ID: …"); KillShell and KillBash are its
  names in rules (since 2026-11-23 it takes TaskStop's `task_id` and its old
  `shell_id`, beside `job`; bash takes `dangerouslyDisableSandbox`, which changes
  nothing, as in Claude Code's cloud sessions; notify takes `status: "proactive"`
  and gives hooks PushNotification's result; a stop is forced after 1.5 seconds:
  `checkStopJobInput`, `test/param-gaps.test.mjs`); the checker's reason when it can't be reached
  (`unavailableWhy`: rate-limited, overloaded, server error, timed out,
  connection failed). (A Read or Edit deny rule's refusal of a command was
  "cat from '…' was blocked by a deny rule." here; round 4 found Claude Code
  gives its sentence for the whole command, see below.)
- *Two bugs fixed on the way*: output was decoded piece by piece, so a letter
  split between two pieces showed as "��" (`utf8Partial`: each stream's letters
  decoded whole); and a stopped command's own processes got SIGTERM twice (the
  sweep for its marked processes now leaves its process group out:
  `endMarked`'s `skipGroup`).

**Bash docs pass 9, part E** (the same "Yes pls"): the hooks details, from
Claude Code's hooks reference and 2.1.322's own program. Tests:
`test/pass9-e.test.mjs` (CD485 to CD497).
- *How a hook runs*: a shell-form command with `sh -c` (`hookShell`; Claude
  Code: "sh -c on macOS and Linux"), never in the chat's CODER_SHELL; its own
  `timeout` kept as given (600 is the default, not a cap; `HOOK_TIMEOUT_MAX_S`
  only keeps a timer sane); at most 12 prompt or agent hooks at once
  (`MODEL_HOOKS_AT_ONCE`); a handler is its type, command, `if` and shell
  (`handlerKey`), so the same command under two `if` values is two handlers.
- *What a hook is told*: `permission_mode` "default" in the cloud's Accept edits
  (`hookMode`, `fileEdits` false); for a command, Claude Code's Bash output
  fields (`bashFacts`: `backgroundTaskId`, `backgroundedByUser`,
  `timedOutAfterMs`, `returnCodeInterpretation`); `bashEditDiff: { skipped:
  true }` for a git command that moves the work tree; PostToolUse for a
  background command (it had never fired) and PostToolUseFailure for one that
  could not start (`notStarted`).
- *What a hook says*: a PreToolUse hook's additionalContext reaches Coder when
  the call does not run (its own deny, a rule, a No); a text past 10,000
  characters is saved in the chat's output folder and given as its path and a
  2,000-character preview (`persistHookText`, the machine's `saveText`); an
  answer naming another event is no answer ("Hook returned incorrect event
  name: …", `wrongEvent`); several JSON lines that hold no hook field are plain
  text, other broken JSON in Claude Code's words (`notJson`); a command's new
  output must have Bash's shape, stdout, stderr and interrupted
  (`bashShapeProblem`), else the original stays, in Claude Code's words.
- *Folders and files*: CwdChanged runs for the owner's `!` cd too (`cwdMoved`);
  the env file CwdChanged and FileChanged hooks write is cleared at every move;
  FileChanged's names are files in the commands' current folder; a hook run
  while that folder is gone runs from the project's and leaves it as it is, so
  Coder's next command says "Shell cwd was reset to …" (`hookHome`).
- *Small*: the card's permission_prompt Notification hooks 6 seconds after it
  shows, never for one answered sooner (`PROMPT_NOTIFY_MS`;
  CODER_DISABLE_PERMISSION_PROMPT_NOTIFY_HOOKS turns them off); the AI's home
  has `~/.coder` (the machine's start, and the image).
- *Not copied*: `transcript_path` (Claude Code's conversation file on its
  machine; Coder keeps the conversation on its server).

**Bash docs pass 9, part F** (the same "Yes pls"): the page. Tests:
`test/pass9-f.test.mjs` (CD498 to CD507).
- *A step that never ran*: refused by a rule, auto mode's checker, a hook,
  Coder's own checks or the owner's answer, its result is marked `ran: false`.
  The page takes it out of its group and out of the group's count, so "Ran 2
  commands" counts only commands that ran, as Claude Code takes a step that
  needs its own row out of its group; the step's own row says "✕ not run"
  where it said "✕ exit -1" (`neverRan`; older chats by their marks).
- *A saved key that is never sent*: Claude Code's "If the list marks a secret
  Not sent instead, the note under it says why and what to do". Every site
  the key names never gets a key (GitHub, the Anthropic API, the public
  package registries), or a key saved before it names the same site (the
  first key for a site is the one sent): "Not sent", and why, under the key
  (`notSentWhy`, sent by the Worker's `secretList`). Keys whose sites overlap
  without matching exactly get no mark, as in Claude Code.
- *The network levels*: None, Limited and Full, as Claude Code now names them,
  with **Allow package managers** and **Allowed domains** under Limited. A
  setting saved as Trusted opens as Limited with the box checked; one saved as
  Custom opens as Limited with its domains and its box. The server keeps the
  old names (`netSaved`: the box and no domains is "trusted", anything else
  "custom"), so no environment reaches anything new. Coder proposes a new
  environment's level as none, limited or full.
  **Allow package managers** reaches exactly Claude Code's 204 default sites
  (`DEFAULT_HOSTS`, checked against `test/fixtures/claude-code-trusted.txt`):
  since batch 8 (M-b-33) Coder no longer adds deb.debian.org,
  security.debian.org, go.dev and sh.rustup.rs; add them under Allowed domains
  when a setup needs them.
- *Variables commands never get*: PATH, HOME, SHELL, USER, LD_…,
  NODE_OPTIONS, BASH_ENV, ENV, SHELLOPTS, BASHOPTS, CDPATH and OTEL_… (one
  list, `VAR_DROPPED_RE`, for the machine's `safeVars` and the page) are named
  on the variables page and its row ("2 not given to commands").
- *Found in the live test after deploy 123*: a background command Coder
  stopped itself kept "running" on its step (a job Coder stops gets no end
  notice). Coder's stop now names it (`stoppedJob` on the result) and the page
  shows "stopped" (`bgEndsOf`; older chats by Claude Code's "Successfully
  stopped task: …"). Test CD505.
- *Found in round 2 of the live test (and the same tests in Claude Code)*:
  every hook's script first makes the chat's scratch folder
  (`HOOK_SCRATCH_MAKE`; the first hook of a new chat had run before any
  command made it, test CD506); a running monitor is read every 200 ms
  (`readMonitors`, `MONITOR_BATCH_MS`, on the real machine), Claude Code's
  batching, so a busy command meets its limits as there (test CD507).

**Round 3 of the live test** (owner, 2026-11-11: "yea go ahead test all of it"):
everything in Bash not tried live before. Tests: `test/round3.test.mjs`.
- *A sensitive file named by ~*: a command writing `~/.zshrc` was named on the
  card as the project's folder with `~` in it; now the AI's home (`commandAsk`'s
  `tilde`), as Claude Code names it in its own; written as typed when the home
  isn't known (test CD508).
- *gh's refusals are GitHub's JSON* (`ghRefused`, `{"message": …}`): gh shows
  why (a plain-text refusal came out as "invalid character 'G' looking for
  beginning of value"), as with Claude Code's GitHub proxy (test CD509).
- *A hook's notice keeps its reason* (`hookNoteText`): past 600 characters
  its command is cut short, never the reason after it (a 1,000-character hook
  command had hidden "Hook returned incorrect event name"; test CD510).
- *Claude Code's own ways for the three differences found* (the owner: "use
  the same claude code wording"):
  - a failed Grok call is tried again as Claude Code does (`coderSend`;
    `MAX_RETRIES` 10, `CODER_MAX_RETRIES` up to 15; 408, 409, 429, 5xx and a
    lost connection; retry-after, else 500 ms doubling to 32 s plus up to a
    quarter; the chat's line "API error · Retrying in 1s · attempt 1/10",
    `retryLine`), test CD511;
    since 2026-12-22 a request with no response is ended after 180 seconds (one
    more for each 32 KB sent; `CODER_STREAM_FIRST_BYTE_TIMEOUT_MS`) and tried
    once more, and an answer that goes silent for 300 seconds
    (`CODER_STREAM_IDLE_TIMEOUT_MS`) is tried once more; then the turn ends and
    says why (`stalled-answer-1222.test.mjs`);
  - a private address is refused with Claude Code's cloud proxy's 403
    ("Destination IP is in a private/reserved range", `x-deny-reason:
    private_dest_ip`) and no note; a repository the chat doesn't have, in its
    GitHub proxy's sentence (`REPO_NOT_ENABLED`, `API_PATH_NOT_AVAILABLE` in
    `coder-secrets.mjs`; Coder's AI has no add_repo, so the owner's
    "+ Repository" is named), test CD512. Since batch 6 (M-d-48) the owner can
    add a repository between messages too, not only before the first one, as
    Claude Code adds one to a session that is already going: the next job opens
    it next to the others; it is refused while Coder works, waits on a card or
    rewinds (`REPO_ADD_BUSY`), and taking one away stays before the first message
    (`REPO_REMOVE_LATE`).

**Round 4: Claude Code's command-line version next to round 3** (owner,
2026-11-11: "yes Haiku", then "yes copy all of them"). Claude Code 2.1.322, in
its cloud setting, ran round 3's rule and hook cases with Haiku, and then the
cases each difference raised (24 runs, 17 cents in all). Tests:
`test/round4.test.mjs`, where every expected answer is Claude Code's own.
- *A file rule's refusal* (`bashDecision`): "Permission to use Bash with
  command <command> has been denied.", as Claude Code gave it for every way of
  naming the file (CD513).
- *A hook's block* (`hooksOutcome`'s `blockBy`): PreToolUse "PreToolUse:Bash
  hook error: <reason>" ("Blocked by hook" with none); exit 2 "[command hook]:
  <stderr>" ("No stderr output"), stdout's JSON not read; another event's
  "PostToolUse:Bash hook blocking error from command: "command hook": …"; a
  Stop hook's "Stop hook feedback:" and a new line, and for a JSON block that
  other line too. A hook is named by its kind (`hookKind`: "command hook",
  "http hook", "prompt hook", "agent hook"), never by its command or address,
  as in Claude Code's cloud (CD514). The page's "Blocked by your hook" box
  reads both shapes (`hookBlockOf`). Since 2026-11-13 it keeps the hook's
  lines, in a fixed-width font, so a table stays a table (`hookWords`: at most
  20 lines and 2,000 characters there; all of it in the opened step).
- *Terminal color codes* (`noColor` in `public/coder.js`, 2026-11-13): the
  page leaves out codes such as ESC "[31;1m" where it shows output (a step's
  output and last lines, monitors, background commands), Coder's notes and
  errors, and Grok's text; they showed as text ("[31;1mGet-Item:") in the
  live test of PowerShell hooks. What Grok is given keeps them, as Claude Code
  gives its model a hook's output as it is; cards that ask for an approval
  show their text exactly (CD570).
- *A hook answer with no event name* (`wrongEvent`): Claude Code's note word
  for word, "Hook JSON output validation failed — hookSpecificOutput is missing
  required field "hookEventName"", the hook's output and `HOOK_SHAPE` (CD515).
- *A hook's note* names the hook as Claude Code does: "PreToolUse:Bash hook
  additional context: …" for a tool's events (`hookNote`), "SessionStart …"
  and "UserPromptSubmit …" for the others (CD519).
- *$"…" and $'…'* (`parseShell`'s `ansiC`, `locale`, `quotedHead`): they ask,
  "This command can't be checked before it runs", "Text with escape codes in
  this command can't be checked before it runs", or for a command name written
  $'…' with an operand after it, "command head $'rm' — a $'…' word the shell
  decodes before looking the command up" (after `command`, `exec`, `builtin`
  and the like: "… after command …", `quotedHeadWhy`). No rule can name such a
  command, so a deny rule on rm no longer refuses `$"rm" -f x` there: it asks;
  a rule on another part still refuses; in Auto Coder still holds such a name
  to the rules. The rm check still sees through both (CD516).
- *Brackets and braces* ask, even for a command that only reads, and no allow
  rule passes them; a deny rule inside still refuses first; Auto leaves them to
  its checker (CD517): `( … )` "This command uses shell operators that require
  approval for safety" (`SHELL_OPERATORS`), with a `;` of its own inside "This
  command can't be checked before it runs", with a redirection or after `time`
  "A group in parentheses …" (`GROUP_PARENS`); `{ …; }` and `(( … ))` "A group
  in braces or double parentheses …" (`GROUP_BRACES`); a function "A function
  definition …"; `for (( … ))` "A counting for loop …"; `{a,b}` "Brace
  expansion"; `{1..3}` "A brace pattern …". `if`, `while` and plain `;` lists
  are unchanged.
- *A command Claude Code's checks of the whole text catch* (`echo <1-3>`): the
  card names their reason, not the rm check's; in Auto it is still refused as
  one that can't be checked (CD518).
- *69 of Claude Code's answers*, verdict and words, are checked together
  (CD520).
- *The last three* (the owner: "copy those too"): arithmetic of numbers only,
  `echo $((1+1))`, and a `$` that starts nothing, `echo "$'x'"`, only read and
  run (`readDollar`'s `literal`) (CD521); a prompt hook's "no" is
  "PreToolUse:Bash hook error: [<its prompt as written>]: <reason>" and an agent
  hook's "… Agent hook condition was not met: <reason>"; after a call "…
  hook blocking error from command: "<its prompt>": …"; a Stop hook's "Stop hook
  feedback:" and a new line (CD522). With these, all 71 of Claude Code's answers
  match (CD520).
- *Not copied, left as it is:* a hook's "defer" (Claude Code's command-line
  version stops the run for an app that resumes it; Coder ignores it, as
  Claude Code's docs say a normal session does).

**Round 5 of the live test: the 10 fixes** (owner, 2026-11-12: "fix all 10,
then merge and deploy"). Tests: `test/round5.test.mjs` (CD523 to CD534).
- *A picture too small for Grok* (xAI refuses one under 8 pixels a side or 512
  in all, and the turn ended): a command's printed picture and one the owner
  attaches are enlarged on the machine first (`picMinFit`, `asPicture`, the
  `fit_picture` tool, `fitOwnerPics`), each pixel a block with a white margin
  where a side is still short; one that can't be is left out; Coder is told
  either way. `picSize` reads GIF and WebP too (CD524, CD525).
- *A monitor's end* says its time as Claude Code writes it, "expired after
  20s" (`monitorSaid`, CD526): its own time limit (`limitMs`), not the time from
  just before its command started to its deadline (CD535).
- *A Monitor rule's card* names the owner's rule as written, "Your rule
  Monitor asks first" (`monitorRules`' `named`, `namedForMonitor`); the deny
  sentence stays Claude Code's, which says Bash (CD527).
- *GitHub busy or away* (a 429 ended a whole turn): each git call to GitHub is
  tried again after 2 and 6 seconds (`gitNet`, `gitBusy`); still away, with the
  chat's copy on its branch, the turn goes on with that copy and the chat says
  so (`prepareRepo`'s `note`); a new chat or a real refusal still ends it. The
  push at the end is tried again too (CD528).
- *Working folders where the commands see them*: in the admin sandbox, whose
  /tmp is its own, looked up there (`boxRealDirs`, `extraDirsOf`'s `seen`,
  `cwdInside`), once the sandbox is open and before the AI's commands go on;
  one that is not there is said in the chat (`missingDirsSaid`). A sandbox-only
  folder's instructions are not read by root; Coder is told to read them
  (CD529).
- *Stop's choice off*: the sandbox stays while what the stopped command left
  running is still in it (`keptInBox`, CD530).
- *Maven through the gate*: `-Daether.connector.http.useSystemProperties=true`
  in JAVA_TOOL_OPTIONS, so Maven 3.9's downloader uses Java's proxy settings
  (`toolProxyEnv`, CD531).
- *The owner's /compact* is a job on the chat's machine (`compact` in the job,
  `runCoder`'s `compact`): PreCompact hooks as "manual" with the owner's words
  (`custom_instructions`; a block keeps the conversation), the summary, then
  PostCompact and SessionStart ("compact") hooks; Coder does not answer; at its
  end Coder's server moves Rewind's marks (CD532, CD533).
- *Only secret-looking variables hidden in the chat* (`secretVar`, in
  `container/coder-checks.mjs`): by name (KEY, TOKEN, SECRET, PASSWORD, AUTH, …)
  or by value (a key's shape, a login in a web address, a long mix of letters
  and digits); `false` stays `false` (CD534). And Coder is told never to print
  only those values (`varsNote`; it was "never print their values" for every
  variable, which Claude Code doesn't have) (CD536).

**Round 6 of the live test: the 6 fixes** (owner, 2026-11-12: "Ok yes"). Tests:
`test/round6.test.mjs` (CD537 to CD541, CD543, CD544) and CD542 in `test/pass7.test.mjs`.
- *A starting branch late in the alphabet* is asked for by name (`git
  ls-remote --heads <url> refs/heads/<base>`, `headListed`): the list of all
  branches is cut at 4,000 characters, about 50 branches, so a branch past them
  looked missing. Only when it isn't there does the whole list say whether the
  repository is empty (CD537).
- *The copy's `origin`* is the repository's github.com address
  (`originUrl`), whatever address Coder fetches by: on Coder's machines that was
  its git relay, and `gh` could not tell which repository it was in. Coder's own
  fetch and push still name their address (CD538, CD24).
- *An extra repository that opens* says nothing (`extraRepoEvent`): round 5's
  note had split the "else" from its "if", so each one said "Could not open …:
  undefined" (CD539).
- *SessionEnd hooks when the machine stops* run outside the job's admin sandbox
  once it has closed (`boxAtEnd`): as the AI's user, in the room, as commands
  ran before the sandbox. A sandbox a background command keeps is still used
  (CD540). Each stop leaves a record (`noteSessionEnd`): when it began, with the
  stop signal, then what each hook did, the newest 20 lines in
  `.session-end.log` in root's own git folder (`/data/git` on a chat's own disk), which the
  AI's commands may read and never write (CD543, CD384c). The record found the
  real cause after deploy 145: the hook started on the machine's SIGINT and failed in
  1 ms, "ENOENT … req-….json", because a job's end removes the chat's work folder
  (`/srv/coder-bg/<chat>`, `tidyBg`) when nothing in the background keeps it, and
  the hook's input file is written there. That folder is now made again before
  the file is written (CD544). Live after deploy 147: the machine slept, and
  the hook ran in 16 ms with exit code 0 and wrote its file.
- *`@coder` on a pull request whose chat was deleted* drops the stale branch
  record and opens a new chat on the pull request's branch, as for anyone
  else's pull request; deleting a chat drops its own branch records
  (`dropBranchRecords`), and auto-fix news for a deleted chat's branch does too
  (CD541).
- *`CODER_DISABLE_DANGEROUS_RM_TIMEOUT` in Auto*: the checker's approval of a
  critical-path removal is the answer, with no card after it (Claude Code: "These
  removals then go to the classifier in auto mode"; "auto: the classifier
  decides"). Its block is a block, and an Ask rule still asks (CD542).

**The hooks around the automatic summary, tried live** (owner, 2026-11-12: "1
do the test"): one message passed 450,000 characters; PreCompact and PostCompact
ran as `auto` (what PreCompact printed reached the summary) and SessionStart as
`compact`. It showed one difference, fixed (owner: "yes fix it, then merge and
deploy"): hooks are told the chat's mode as Claude Code's cloud names it,
Accept edits as `default` while commands that change files ask
(`hookModeName`), and the SessionEnd hooks of a machine that stops now use the
same rule with what the message's hooks were given (`t.fileEdits`); they said
`acceptEdits` (CD545).

**A full disk, side by side with Claude Code** (owner, 2026-11-12: "yes do the
disk and memory test", "remember to run claude code to compare and fix"). Live
(on the old Fly.io machines, removed 2026-12-03) a chat's disk grew by 10 GB once 80% full, up to 50 GB, so it was
full only at that limit. Filled to it, Coder refused to start `echo hello`
("The command was not started: … ENOSPC …"). Claude Code 2.1.322 (Haiku), with
its project and temporary directory on one full 8 MB disk as on its cloud
machine, ran it and said what it printed was lost; with only the project's disk
full it said nothing. From its code: the note is only about the volume of its
temporary directory, only after a command that failed (not one stopped at its
time limit), before the command's output. Now the same (CD546, CD547): no check
before a command (Coder needs no file to start one, so a command that frees
space can run); after one that failed, only the volume of Coder's folder for
command output (`diskNoteAfter`): under 10 MB free or 1,000 free inodes, and a
test write beside it (`probeWrite`) when it can't be looked at or the command
printed nothing (Claude Code's ENOSPC and EDQUOT wordings); "whatever this
command printed was lost" when it printed nothing; the note before the output
(`withDiskNote`), for the owner's own commands (!) too; Claude Code's advice
(`FREE_SPACE`) without "or restart Claude Code with CLAUDE_CODE_TMPDIR …", which
Coder has no setting for.

**Low memory, the same day.** The memory-pressure stop's rules match Claude
Code 2.1.322's code (critical, idle 30 minutes, no turn running, not soon after
an earlier stop, MemAvailable under 10% and 4 GiB; its "delegated agents"
condition has nothing to match in Coder). Live, memory was made scarce (1.2 to
1.4 GB of 16 GB left, under a cap just above what a test program held), but
critical stall could not be held: reclaiming clean cache costs almost nothing,
Linux keeps a running program's code in memory, and re-reading a file stalls
only at first (8–15% of 5-second readings, then 0.4–1.2%); with no swap on
Coder's machines, sustained critical pressure comes only near running out of
memory. One difference was found and fixed (CD338): Claude Code arms the
kernel's trigger, "some 150000 2000000" (150 ms of stall within any 2 seconds);
Coder averaged 5-second readings, so a 160 ms burst inside 5 seconds never
counted. Now it reads the stall every half second (`samplePressure`,
`PRESSURE_SAMPLE_MS`) and looks at each background command when 150 ms falls
within 2 seconds (`stallTriggered`), then starts the readings again, as the
kernel fires once a window.

**The account's email with a User-Agent, live and side by side** (owner,
2026-11-12: "Ok yes"). On gofarther.dev, with the throwaway test account's own
address and every command pointed at 127.0.0.1 port 9 (nothing listens, so
nothing leaves the machine): of 8 calls in Auto, Coder refused the same 6 as
Claude Code 2.1.323 (curl's `-A`, wget's `-U`, a `User-Agent:` header with the
address %40-encoded and in capitals, `echo "User-Agent: …"`, and a monitor) and
ran the 2 without the address next to a User-Agent; one call each in Accept edits
and Plan was refused too; never a question card. Claude Code (Haiku), with its own
settings folder whose account email was made up, did the same in default, Accept
edits, Plan and Auto, also with no allow rule (the refusal comes before the ask).
Two differences, from its run and its code (`cc-plugin-privacy`), fixed: Grok is
now told Claude Code's words, "Permission to use Bash denied by plugin
cc-plugin-privacy: " before the refusal (and Monitor, PowerShell:
`accountEmailRefused`, CD548), and the address is also looked for without its
quote marks and backslashes, as Claude Code's QUOTING does (o'brien@… as
obrien@…): the Worker then sends a second length and SHA-256 after a comma
(`emailMark`), and the machine takes one or two (CD549). A monitor's own input
is what is read for it.

**The low-memory stop and dangerous deletes, live** (owner, 2026-11-13: "Dont
leave them out ,we gotta test them bro"). The memory-pressure stop fired on a real
machine: a background command holding 14 GB under a raised cap, writing without a
break and taking 300 MB and giving it back every 4 seconds (dirty pages the
kernel must wait to write: 400–2,000 ms of stall within 2 seconds, about 1.43 GB
available), was left alone while the chat had been active within 30 minutes and
stopped two seconds after the 30th idle minute (SIGTERM, "low memory", Claude
Code's words; Grok was woken with them). Dangerous deletes: Grok (and Claude
Code's Haiku) refused to make the calls at all, so the owner's own PreToolUse
hook turned marker commands into them (`updatedInput`, applied before the check):
Accept edits asks with Claude Code's words and only Yes and No; Auto refuses; the
owner's Ask rule asks in Auto; the three switches let them run; answered Yes,
each ran for real in the admin sandbox (`rm -rf /` stopped by rm's own failsafe).
After `sudo rm -rf --no-preserve-root /`, the sandbox could no longer start and
the next commands ran outside it as plain `dev` (the fallback), unannounced.
Claude Code 2.1.323 differs in Auto: it shows the question to someone watching,
refused by itself after 2 minutes, and stops showing it after 3 unanswered in a
session (its `tengu_splendid_horizon` defaults: `timeoutMs` 120000,
`maxDialogTimeouts` 3); and it has `CLAUDE_CODE_STRICT_INLINE_SHELL_RM_PROMPT` and
`CLAUDE_CODE_DISABLE_POWERSHELL_CMD_RM_DENY`, which Coder lacks. Not changed: the
owner's call.

**Claude Code 2.1.323's bash-tool changes, copied** (owner, 2026-11-13: "Yes all
7"; `test/cc323.test.mjs`, CD550–CD559). Read in Claude Code's own program and,
where it says so, tried in its command-line version with Haiku.
1. *Deny and ask rules past sudo and env with settings written together*
   (`sudo -nu root touch x`): both of Claude Code's readings are tried, the usual
   and the wide one (`unwrapSteps(…, { wide: true })`, its `vze`): settings
   written together take a value when their last letter does, and after sudo or
   env a word with `=` is a setting. The dangerous-delete check reads both too
   (`sudo -nu root rm -rf /`, `env -iu FOO rm -rf ~` had passed it).
2. *An allow rule's `*` joined to the program's name* (`starStretchesProgram`,
   its `qpr`): `Bash(NODE_ENV*)` no longer approves `NODE_ENV=1 touch x`, nor
   `Bash(ls*)` `ls=1 touch x`; letters, digits and `_ . + - : @ % , ~ /` after it
   are the same word (`Bash(ls*)` still approves `lsof`). Also its "combined
   sudo flags" fix (`Bash(sudo -Eu root NODE_ENV*)`).
3. *A warning for a `*` in a variable's value* (`starInSettingValue`, its `Dh`),
   in its words, before the wildcard-before-the-command one.
4. *Writes into protected places from a command*: bash already asked every time,
   with only a one-time Yes, whatever the rules (the earlier note was wrong). The
   PowerShell tool did not: in Accept edits `Add-Content .bashrc x` ran unasked.
   Now its writing cmdlets (Claude Code's list, with Remove-Item and
   Clear-Content; `psWriteTargets`) and its redirections ask the same way
   (`psProtectedAsk`). Claude Code's own other words for its settings files:
   "… requested permissions to write to …/.coder/settings.json, but you haven't
   granted it yet."
5. *A dangerous delete in Auto* (batch 7 of "Go Claude Code way", 2026-11-22,
   replacing the 2-minute card of 2026-11-13): refused at once, in Auto and in
   Plan where the checker reviews commands, as Claude Code does away from a
   terminal ("auto | Asks you to approve it in the terminal, with a time limit.
   Elsewhere, denies it"). Coder is told Claude Code's words ("… and no person
   did (the permission prompt timed out, or none was shown)"). The owner's own
   Ask rule still asks, with no time limit, and
   `CODER_DISABLE_DANGEROUS_RM_TIMEOUT` lets the checker decide.
6. *`CLAUDE_CODE_STRICT_INLINE_SHELL_RM_PROMPT`*: Claude Code ran 11 harmless
   commands whose `-c` script or eval text it can't read the same way with and
   without it; Coder's check lets all 11 through too (CD558). Nothing to copy.
7. *No command outside the admin sandbox when it should be on*: on a machine made
   for one (`sandbox` and a kept disk) where it can't start, the AI's commands and
   the owner's `!` are refused in Claude Code's words for its strict sandbox mode
   ("The command did not run. … no command may run outside the sandbox, and the
   sandbox failed to start in this session …"), and the chat says why. The
   environment's setup script, which runs inside the sandbox, waits too ("Setup:
   not run, …"). Coder's helpers and the owner's hooks still run, as Claude Code's
   hooks run outside its sandbox. The owner's `!` step reads "✕ not run", with
   "Not run: Coder's admin sandbox could not start on this chat's machine."
   (`BOX_DOWN_OWN`); the AI, which answers it, gets Claude Code's words in the
   command's output (live test, 2026-11-13: the step read "exit -1", with the
   words meant for the AI).

**The sealed room** (owner, 2026-11-07, step 3: a real wall for the network
setting). Coder's old wall was a firewall rule matched by user (iptables'
owner match), which some machines lack, so there the network setting was a
guard for tools that use the proxy, not a wall. Now the real service runs the
AI's commands in a network of their own (`container/coder-room.mjs`, a Linux
network namespace the service owns; `execIn`'s `room`): started by the service
(`nsenter`) and made the AI's user (`setpriv`) before the command runs. The
room's only ways out are a relay where the commands are told the gate is
(`coder-room-forward.mjs`, root's, on 127.0.0.1:<port>), which passes to the
gate through a socket only root can open, and, with Full access only, the
room's own user-mode internet link (`slirp4netns`). The AI has no rights over
the room's network, and a change of setting mid-job reaches the room at once.
A machine that cannot have the room runs commands as before, and Coder is told
the list is then only a guard. A room counts only when it can be entered
(`makeRoom`): a sleeping machine may keep its own disk, `/run` with it,
so after a restart only the room's name was left, and every job ran without the
room (live test, 2026-11-07); now the name is taken away and the room made
again. `test/room.test.mjs` tries the room for real as root, a restart
included (the deploy runs it), and the GitHub machine check tries it in the
full image with the real gate and real websites (`test/room-check.mjs`).

**The master key's jobs** (owner, 2026-11-07, step 4). Coder's commands install
any Ubuntu package mid-job (`apt-get install`, `apt install`, `sudo apt-get
install`) and run any installed service (`service NAME start`), as on Claude
Code's machine, and use ports 80 and 443 in their room (the room's own
`ip_unprivileged_port_start`). sudo lets `dev` run one program as root,
`container/tools/coder-admin` (`tools/coder-admin.sudoers`), which checks each
request (package names only, never an apt option; a service that is installed;
start, stop, restart, reload, status) and does nothing else; with a limited
network its apt goes through the gate (`gateForApt`, `/run/coder-gate/apt-proxy`).
`tools/apt-get` (also `apt`), `tools/service` and `tools/sudo` pass only those
jobs on, and refuse the rest plainly. On a machine with the admin sandbox
(below), that is only the fallback.

**The admin sandbox** (owner, 2026-11-07: "finish this": Claude Code's commands
run as full admin; `container/coder-sandbox.mjs`). Each job's commands, and the
whole setup script, run in a sandbox of their own, as its `dev` with sudo for
anything (`/etc/sudoers.d/coder-sandbox` in the sandbox's own layer): install,
remove or upgrade any package, change any system file, run any service, use any
port. `tools/apt-get` (also `apt`) and `tools/service` add the sudo themselves
there, and `tools/sudo` passes everything to the real sudo (they know the
sandbox by `/etc/coder-sandbox`, which only it has). It is Linux namespaces: a
user namespace whose admin is, outside, an ordinary unknown user (ids 1000000 and
up; `/etc/subuid` gives root that range), its own mount and process namespaces,
and the sealed room's network, which it cannot change or leave (it is owned by
the machine's admin). Its system is the machine image itself, read-only, shown
through an id map (the machine's root, or the image's own disk when the
root is a layered filesystem that an id map cannot show; `CODER_SANDBOX_BASE` names another), under its own layer (overlayfs, with
`userxattr`, without which dpkg's folder renames fail) on the chat's kept disk,
`/data/.coder-admin/<version>`: what it installs stays while the machine
sleeps, and so does its `/tmp`, from one message to the next, as Claude Code
keeps `/tmp` for its session (the owner, 2026-11-08: "Fix that too"; each job had
a fresh, empty `/tmp` before); `/run` and `/dev/shm` last one job. A new Coder version (`CODER_IMAGE_REF`, else a hash of Coder's own files)
starts it fresh. The sandbox needs a chat's own disk (`CODER_DATA`), which
Cloudflare's containers are not given, so there commands run without it, with
the master key's jobs. It sees, at the same places, the chat's files, dev's home and
Coder's memory (dev's on disk and inside: only dev, and its Docker's own ids from
`/etc/subuid`, are mapped, so nothing there can be made as the machine's admin
or any other user: `mineIdmap`), and, read-only, the git folders, the
background logs and the gate's certificates; nothing else of the machine
(`pivot_root`). Its first process (`coder-sandbox-init.sh`) builds all that and
waits; each command enters it (`nsenter`, `sandboxArgs`). It is stopped wherever
the AI's commands are (`killUser`): before root's git, at the end of a job and
before the next. Docker's engine runs in it as dev, as before (today's engine
runs in the room's own network, Docker's "detach-netns", so `tools/docker` gives
it the gate at 127.0.0.1; an older one, inside its own, gets 10.0.2.2). A machine that
cannot have it runs commands as before, with the master key's jobs, and Coder is
told which (`MACHINE_ADMIN` or `MACHINE_TOOLS`). `test/sandbox.test.mjs` tries it
for real as root (the deploy runs it), and the GitHub machine check tries it in
the full image given as a disk, with the real gate (`test/sandbox-check.mjs`).

**A new chat's machine, started early** (owner, 2026-11-15: "start the machine
when a repo is picked"). When the owner picks a repository, the page asks
`POST /api/coder/projects/<id>/warm` (not waited for): the Worker asks the
chat's machine `/warm`, which starts it; nothing runs on it, and unused it stops after
the usual quiet time. Only before the chat's first message. The clone and setup still happen at the first message.

**A message's start reads together** (2026-11-15): the message route asks
Coder's storage for everything a start needs at once (the GitHub sign-in, the
running chats, the chat, settings, environment, memory, steps so far,
connectors) instead of one read after another; it saved most of the 3.6 s
before the machine was asked.

**The box is free once the answer is shown** (2026-11-15): when the state route
answers `ending` (the answer is there, the turn is being saved), the page frees
the message box; a message sent then waits in line (with its own id) and the
save sends it as the next message, by itself. If the save ended just as it was
put in line, the message route sends it at once (never twice: the save sends a
lone waiting message with its id). "Pushed to the branch" comes with a save
that pushes.

**A turn's step times** (2026-11-15): kept with the chat (`meta.timing`, as
milliseconds since the Worker got the message: `asked` the machine, `machine`
had the job with its clone and setup done, and the machine's own `m.got`,
`m.cloneStart`/`m.cloneEnd`, `m.repos` (other repositories), `m.gate`
(network gate), `m.room`, `m.box` (admin sandbox), `m.setupStart`/`m.setupEnd`,
`m.ready`, `m.began`,
`m.firstAsk`/`m.firstAnswer` (the first model request), `m.answered`,
`m.ended`, then `saved`), and logged as `coder: turn timing`. The page asks with
`early=1` until the answer is shown, so a job's answer is shown as soon as the
machine has it, before the save.

**A faster start** (2026-11-16; live: `asked` 1.5-2 s, a new chat's clone
3.7 s, then 2.1 s to `ready`). The Worker's own sub-steps are kept as `w.*`
(`body`, `checked`, `claim`, `token`, `reads`, `job`, `held`, `saved`).
The GitHub sign-in, settings, environment
and the memory are asked for as soon as the message is read, while the chat is
claimed; every chat's record is read to count those working only when
`CODER_MAX_RUNNING` is set. A new chat's clone asks GitHub about both branches
in one look and fetches one commit deep, without tags (the chat's branch in
the same fetch when GitHub has it); the 50 commits of history follow in the
background, and See changes (the diff against the main branch) waits for them.
The network gate starts during the clone, and the chat's other repositories
are cloned at the same time.

**A faster end of turn** (2026-11-16; live: answer at 6.3 s, box free at ~14 s).
The machine marks `answered` in `/state` as soon as the answer's last steps are
sent (before it tidies up), and from then on leaves a queued message to the
Worker's line. The first `early=1` look that sees `answered` or the end says
`ending` (the box is free) and, once the end is there, starts the save in the
background (`ctx.waitUntil`; the machine's `/claim` keeps it to one save). The
page then asks with `turn=<n>`: a save finished in the background answers with
its own lines (`meta.endNote`), and a queued message it started makes the page
load the chat. The page looks again after 300 ms while Coder's text comes in or
the turn is being saved (1.5 s otherwise). The save itself: `/claim` brings the
job's steps and end (no second look); the machine says `dirty: false` when one
`git status` finds nothing to commit, and then, unless a push, undo, pull
request, review or auto-fix is asked, no commit step, GitHub token or chat link
is fetched; its reads and its writes each go together; the memory is written
only when it changed, the waiting line only when one left it; and the watch
list, live sendings and pictures are tidied after the reply.

**The owner's message is never lost**: the chat records it when its turn starts
(`meta.asked`), and a job ended as lost (`endLostJob`) or a start that stopped
half-way puts it back before the error (marked `lost`, which the page shows at
once even while the message is still being sent: `watchSend`).

**No saved copy of the setup** (2026-12-03): the environment's saved copy of
its setup (a snapshot of a chat's disk, made on Fly.io) went with Fly.io. Every
new chat's machine runs the environment's setup script itself.

**Root's git is never steered by the AI's files** (the audit, 2026-11-06). The
projects folder (`/work`) belongs to root: the service makes each project's
folder and hands only that folder to `dev`, and refuses to work in a project
folder that is a link. Git never runs inside a repository the AI made in the
project (or a submodule folder it made into one), and such a folder is never
saved. Files are handed to `dev` one by one, never through a link, and a file
with another name elsewhere (a hard link) keeps its owner.

Before root touches a project's files, every process of `dev` is stopped by the
kernel (a kill sent as `dev` to all its processes at once); if that fails, root
does nothing with the files. The hand-over holds each folder open while it works
in it, so a folder swapped for a link is never followed. A save says in the chat
what it left out ("Not saved: …"), and a submodule the AI moved to another
commit is still saved (its commit is read by the service, never by git inside
its folder). Root reads the repo's instruction files and the memory file only
when they are plain files with one name, through real folders, never a link.
The deploy runs the root-only tests (`test/root-safety.test.mjs`) under sudo.

**The repo's instruction files** (owner, 2026-11-07, item 10; like Claude Code's
memory docs, with Coder's own names first: `repoInstructions` in
`container/server.mjs`). At the start of every job: `CODER.md` and
`.coder/CODER.md`, then `CODER.local.md` (since 2026-12-08 Claude Code's `CLAUDE.md`,
`.claude/CLAUDE.md` and `CLAUDE.local.md` are no longer read: see "Coder's own folder");
when it has none of those, `AGENTS.md` and `.coder/AGENTS.md` (other coding agents' file);
and the rules in `.coder/rules/`: every `.md` at
any depth, with only a guard of 1,000 files and folders against a hostile
repository (`RULES_GUARD`; the chat says so when it is hit). A rule whose YAML front matter has
`paths:` (Claude Code's patterns: `*.md` anywhere, `/*.md` only at the top,
`src/**/*.{ts,tsx}`) loads instead once Coder reads, edits or writes a matching
file, and a subfolder's own `CODER.md` (else its `CODER.md` files, else its
`AGENTS.md`) and rules once Coder works on a file under it: with that tool's
answer, once (`laterNotes`). Coder is told at the start which ones wait for
which files. All the start's files are read by root before any of the AI's
commands run, by a short search (30 subfolder files, 3,000 folders, 8 deep, past
`node_modules`, `.git` and build folders); anything it does not reach, or that
appears during the job, is looked up when a file there is touched, as Claude Code
does (`folderNotes`, audit M-f-12), through folders held open so a swapped link
leads nowhere (`heldText`). At the start they come to at most 100,000 characters in all
(`NOTES_MAX`; Claude Code loads each CLAUDE.md whole), and one that loads later
to 40,000 (`NOTE_ONE_MAX`, Claude Code's limit for such a file); past either, the
file is named with a note to read the rest with the read tool, never cut without
a word. A file or rules folder that is a link is followed when it really leads
inside the project (batch 7, M-f-30; Claude Code: "The `.claude/rules/` directory
supports symlinks", a CODER.md may link to AGENTS.md): the target opened without
following a link at its end and checked again through `/proc/self/fd`
(`linkedOpen`, `linkedText`, `linkedEntries`), still only a plain file with one
name, its real path under the same claudeMdExcludes and Read deny rules, a file read
once under either name, a folder reached again (a loop) passed by. A link that leads
out of the project, like an `@` import from outside it, loads only while "Trust this
folder's settings" is on (2026-12-22); else the chat says so (`linkedOutNote`,
`outsideImportNote`). A local chat also reads the same files in the folders above the
project (`aboveInstructions`), a rule with no `paths` loads whole, and all of them are
read again after a summary (`insAgain`). The bytes are read by `container/coder-ownfiles.mjs`
(UTF-8 or UTF-16; a file that is not text is named in the chat, never sent). The repository's
other files Coder's machine reads itself (its settings, its security rules) are
still never read through a link.

**A security check on each edit** (owner, 2026-11-07, item 12; like Claude
Code's security-guidance check on each file edit, with no model call:
`container/coder-security.mjs`). What Coder writes (`write`: the whole file;
`edit`: what goes in) is matched against risky patterns: dynamic code (`eval(`,
`new Function`, `os.system`, `shell=True`, `child_process.exec`), unsafe
deserialization (`pickle`, `yaml.load` without SafeLoader), DOM injection
(`dangerouslySetInnerHTML`, `.innerHTML =`, `document.write`), queries built from
text, private keys, and any edit to `.github/workflows/`. A match adds a warning
to that tool's answer, once a chat for each rule and file (kept between its jobs), and Coder fixes it or
says why it is safe; nothing is blocked. A repo adds its own rules in
`.coder/security-patterns.json`, `.yaml` or `.yml`, with Claude Code's fields
(`rule_name`, `regex` or `substrings`, `paths`, `exclude_paths`, `reminder` up
to 1 KB; 50 at most).

**A security review after each turn, when turned on** (owner, 2026-12-19; Claude
Code's security-guidance end-of-turn review: `container/coder-secreview.mjs`).
Settings, General, "Security review after each turn", a switch, off by default
(`secReview`). With it on, a local chat's runner takes the folder's work tree as a
git tree before the turn (the person's own git, a throwaway copy of their index:
nothing of theirs changes; no review outside a git repository) and again once
Coder has answered. The code files changed between the two (up to 30; documents
and data or config files such as `.md`, `.json`, `.yaml`, and files only deleted, moved or
made executable, left out; a GitHub workflow kept), each diff cut at 20 KB and 60 KB in all, go to one call to the
chat's model at Low effort, with no tools and none of the conversation: Claude
Code's review checklist (its plugin's rubric, copied) and the diff. It runs after
the answer, so it never holds it up, and counts as one of the person's AI calls.
Findings of medium severity or worse show as a plain warning line after the
answer ("Possible security issue: login.js:40, ... Want me to fix it?"), are
saved with the chat (`after: true` on local-save: only the step is added), and
are told to Coder with the next message; nothing is changed. A clean review
shows nothing, unless files were left out of it: how many is said then, and with findings too; a failed call is only logged. A project adds plain-words checks
in `.coder/coder-security-guidance.md` (or `.local.md`, or
`~/.coder/coder-security-guidance.md`), 8 KB in all. Differences from Claude
Code: off by default, the person decides on a fix (Claude Code has Claude fix the
findings at once), smaller caps, config-only turns skipped. Claude Code's
review on each commit is not built.
(2026-12-22, `docs/features/security-review.md`:) the snapshots' objects are kept in a
temporary folder of their own (`coder-secreview-<pid>-…`), removed after the
review, never in the person's `.git`; only tracked files and new code files are in
them. A repository's `.gitattributes`, a zero byte or a very long file can't hide a
change; keys are masked; the diff is marked as material, never instructions. While a
review runs, `/state` says `secReviewing`, whichever turn it is for: the page
(`ltSecWatch`) looks for notes until none runs, also after a reload, and sends the
findings under the last answer back with the next message (`secFound`), so Coder knows
them after the app was closed. A command that starts a turn, typed while Coder works,
waits (`localCmdQ`) and goes out alone as that command.

**Long chats are summarized, not cut** (owner, 2026-11-07, items 3 and 9; like
Claude Code's auto-compact, `/compact` and Rewind's summaries:
`container/coder-compact.mjs`, `src/coder-summary.mjs`). Coder's own model
writes each summary from a plain-text copy of that part of the conversation
(tool answers cut short; no secrets kept); it stands in for those messages in
what Coder reads (`messages.json`; on the computer, `<chat>.messages.jsonl`), while the chat (`events.json`; `<chat>.steps.jsonl`) keeps every
message, with a note where the summary stands. In Gloopy's chats (Coder's
since 2026-11-14 below), before a job, a saved
conversation past 300 KB has its older jobs summarized (the owner's newest
three messages stay whole); if no summary can be made, the oldest part is cut
as before. Within a job, past 450 KB, the job summarizes its own older steps
(never between a tool's call and its answer, and never the saved history
before the job). What a summary leaves comes to at most 70% of the room
(`KEEP_SHARE`): the chat before the job and the owner's message, the summary,
the files read again (at most 10%, `REREAD_SHARE`), and the newest rounds whole,
which get what is left (up to eight, at least the newest one); pictures never
count. When a summary cannot bring the job back under its room (the chat before
it is near the room), none is made again until the job has grown by a tenth of
it. At most thirty times a job (`COMPACT_JOB_MAX`). While Coder works, a read gives up to about 100,000 characters,
but the chat saved between messages keeps each tool's answer and each note of
the app to 12,000 characters, and a summary to 40,000 (`forSaving`), and the
chat's record keeps each step's output to 12,000; the saved chat's size cap
(`capHistory`, 400 KB) cuts only at the owner's messages, and one job over it
has its answers shortened, never the job dropped (it used to leave nothing).

**Coder's chats copy Claude Code's auto-compact and its transcript** (the owner,
2026-11-14: "yes copy claude code"; Claude Code 2.1.325's docs and program;
`runCoder`'s `autoCompact`, `container/coder-compact.mjs`; tests
`test/autocompact.test.mjs`, `test/cache-prefix.test.mjs` CP9 and CP10, `test/live-save.test.mjs`
CD121b, `test/worker-memory.test.mjs`). The saved chat is the conversation as Grok was sent it: every tool
answer, note and picture whole (`forSaving`'s cuts above are Gloopy's), so the
next message's request starts with the last one, byte for byte, and Grok's cache
holds. Pictures stay within `keepPics`' room (the newest 24, 18 MB), the owner's
earlier ones counted too; this message's always stay. Before every request to
Grok, a message's first too, the conversation's tokens (the last answer's real
use, kept on it as `tokens`, and 4 characters a token and 2,000 a picture for
what came after it; with no answer to count from, the system message and the tools
the request carries too, never the ones held back for tool_search) are checked against Claude Code's thresholds for the model's
window in the models list (Grok 4.7: 500,000): the effective window is the window
less the answer's reserve (at most 20,000), and auto-compact runs 13,000 below
it, or, as in Claude Code's cloud sessions, which set `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`
themselves (92 in one, over any the user sets), at 92% of it if that is earlier:
at 441,600 for Grok (`CLOUD_AUTOCOMPACT_PCT`, set by the machine,
`compactVarsFor`). Then the whole conversation is summarized and stands in Claude
Code's words ("This chat is being continued from a previous conversation that
ran out of context…", and its line to carry on); the chat shows "Conversation
compacted"; and, as after Claude Code's, the files worked on are read again (up
to five), with the background commands still running, the plan file, the context
fresh from disk and the SessionStart hooks' context. The summary is asked for as
Claude Code asks (its compactConversation; `summarizeChat`): the request is the
conversation itself, with the system message and the tools of the chat's requests,
so Grok's cache serves all of it but Claude Code's compact prompt, which comes last
(`compactPrompt`: "CRITICAL: Respond with TEXT ONLY…", its nine sections, the
owner's focus and the PreCompact hooks' output as "Additional Instructions"); the
reply's `<analysis>` is left out and its `<summary>` kept. Refused as too long, its
oldest rounds are left out (by the tokens the refusal says it is over, else a fifth
of them) and it is sent again, up to 3 times, starting with "[earlier conversation
truncated for compaction retry]", the summary then saying part of the conversation
is not in it; after that, "Conversation too long. Use Rewind to go back a few
messages and try again." Failed otherwise, or with no words, Coder's own
plain-text summary request is sent instead, as Claude Code falls back to its own.
The Worker's summaries (the last resort before a job, Rewind's) are the plain-text
request still: the Worker has no system message or tools of the chat's. PreCompact hooks run first
as "auto" (`custom_instructions` null; one that blocks skips it this time; each
hook's output cut at 10,000 characters), PostCompact after. A request Grok
refuses as too long is summarized and sent again once. Its breakers: three failed
summaries in a row and none more in the job; a context refilled to the threshold
within 3 rounds, 3 times in a row, ends the job with "Autocompact is thrashing".
Claude Code's settings by Coder's names, in the chat's environment or the
repository's settings (`compactVarsOf`): `DISABLE_COMPACT` (the owner's
`/compact` too), `DISABLE_AUTO_COMPACT` or `autoCompactEnabled: false`
(`CODER_AUTO_COMPACT_ENABLED`; a conversation at its limit, 3,000 below the
effective window, then gets "Context limit reached" and the job ends),
and `CODER_AUTO_COMPACT_WINDOW` (100k to 1M, with Claude Code's warnings; the
percentage is the machine's, as a cloud session's is). The cache breaks only at a summary.
THE WORKER'S 128 MB: a chat's pictures are kept apart from its saved chat
(`src/coder-live.mjs`, `/api/coder/live/pic`, the job's own pass): at a job's end
the machine sends each new one and the saved chat names it (`coder-pic:` and the
SHA-256 of its data URL; `picsOut`), at the next start it puts each back, the same
bytes (`picsIn`, kept on the machine between jobs); one the Worker did not take or
no longer has is left out with a note; a job's end drops those the saved chat no
longer names, and the chat's removal all. With the 24 pictures of a 20 MB chat in
it, a message's start, a job's end, Undo and Rewind each held 108 to 129 MB of
heap (200 to 275 MB of memory), and the last-resort summary ran out; now each
fits in a 48 MB heap (test/worker-memory.test.mjs; measured 20 to 24 MB). The model
gate passes a call on as its bytes, the chat's cache key put first (`namesCacheKey`;
108 MB of heap for a 20 MB call, now 16 MB and two byte copies); a sealed copy is
read back a byte at a time (`unb64`). The sizes left, to fit: the machine takes 48 MB
(`BODY_MAX`); the Worker keeps a Coder chat up to 8 MB of text (`CODER_HISTORY_MAX`;
over it, a picture still in it goes first, a note in its place) and summarizes one
before a job only past 6 MB, a last resort (`CODER_COMPACT_SAFETY`); the copy saved
as the job goes leaves the pictures out, takes up to 4 MB (`LIVE_BODY_MAX`), is
dropped (never the steps) when larger, and after a summary in the job is the whole
conversation (`whole`), which the Worker puts in place of the saved chat if the
machine stops; a summary's plain-text copy of the conversation is up to 1,400,000
characters (`TRANSCRIPT_MAX`). Grok's request limit (30 MB, `MODEL_BODY_MAX`) is
unchanged. The page loads a chat's steps (`events.json`), never its conversation.
Gloopy's chats, summaries and saved chat are as before.

`/clear` (also `/reset` and `/new`, Claude Code's names; batch 6, MISS-61) starts a
fresh conversation with empty context in the same chat, as Claude Code's does in a
cloud session: the Worker (`isClearCmd`) empties what Coder reads (`messages.json`),
keeps the earlier conversation beside it (`cleared-<time>.json`, never deleted, as
Claude Code keeps a cleared conversation to resume), leaves the shown history above a
grey line (`CLEARED_NOTE`) and starts the Rewind list again (`marks`). No Grok call and
no machine: the machine, its files, the branch and the memory stay as they are. Sent
while Coder works it waits as a command; with pictures, files or line comments it is
refused. The next job (`sessionClear`, then `cleared` to the machine) runs the
SessionEnd hooks with reason `clear` and the SessionStart ones with source `clear`
(Claude Code runs them at the /clear itself; Coder's machine may be asleep then).

`/context` (also `/context all`; batch 7, MISS-62) shows what fills the
conversation, as Claude Code's does ("Visualize current context usage as a colored
grid"): at the end of each job the machine counts it by Claude Code's parts, System
prompt, System tools, MCP tools, Memory files, Skills, Messages, Free space and
Autocompact buffer (`contextUsage` in `coder-compact.mjs`, estimated as the
auto-compact estimates, the whole from the last answer's real count), with the
instruction files and memory by name and the connectors' tools; the Worker keeps it on
the chat (`contextKept`, `meta.context`), `/clear` empties it, and the page draws a
grid of 100 squares and the list (`contextHTML`), in a gray card with the rows, sizes and grays of
the card over the message box, with the same plain names for the parts in both (`ctxSays`, `CTX_T`, 2026-12-31). No AI call; it reads as of Coder's
last answer.

`/export [filename]` (batch 8, MISS-63) saves the chat as plain text, as Claude
Code's does ("Export the current conversation as plain text"): `> ` before each of
the owner's messages, `⏺ ` before each answer and step (the step as `Tool(what)`),
`  ⎿  ` before a step's result. With a name the file gets it (`.txt` added when it has
no ending); without, it is named from the date and the chat's title. The page makes
the file itself (`exportText`, `exportName`); no AI call.

THE TRANSCRIPT FOR HOOKS (batch 8, M-c-56): every hook gets `transcript_path`, as
Claude Code's common input fields do ("Path to conversation JSON"). Coder's machine
writes the conversation as Claude Code's JSON lines (`transcriptLines` in
`coder-hooks.mjs`: `type` user or assistant, Claude's content blocks with the tool's
Claude Code name, `uuid`/`parentUuid`, `sessionId`, `cwd`, `timestamp`; Coder's own
notes `isMeta`, its instructions left out) to
`/srv/coder-memory/<chat>.transcript/<chat>.jsonl` (`writeTranscript`), root's own
folder that hooks and commands may read but not change, just before an event's hooks
run: whole at a job's first, then only what is new, whole again after a summary. Never
through a link. Gloopy's chats have none.

SENDING A FILE (batch 8, MISS-55): `send_user_file` is Claude Code's SendUserFile
(its inputs `files`, `caption`, `status` normal or proactive, `display` render or
attach, and its description), held back until `tool_search` loads it; hooks and rules
see `SendUserFile`. Each file is read as `dev` from the chat's folders (`send_file`,
never through a link, at most 5 MB) and handed with the job's pass to the Worker
(`coder-file-put`), which keeps it with the chat as attached files are
(`keepAttach`, marked `out`; nothing is dropped). The chat shows a gray card (`gf-askc`, the same
as a Mate's file since 2026-12-31: CS47 in `test/cards-same-1231.test.mjs`) with the name,
size and caption, Download, and Preview for a picture (the page's rules show pictures, not PDFs, from data: addresses) unless `display` is
`attach`; `proactive` also sends a notification.

STOPPED (owner, 2026-12-05; `test/stop-cloud-tasks-1205.test.mjs`): everything below about
runs is how it worked while there were cloud machines. The live Worker always passes
`cloudPaused`, and with it no cloud scheduled task is run or attempted: `scheduled` in
`worker.js` runs nothing (it has not called `runCoderCrons` since 2026-12-03, and code
review's jobs were stopped the same day, below), `POST /api/coder/trigger-hook/<hook>` and `gloopy-hook/<id>` answer 503 before
reading anything, a GitHub event skips `githubTriggerEvent`, and `schedules` refuses run,
create, duplicate, turn on, edit, a new web address and a new token (list, runs, turn off
and Delete still work). The stored records are kept as they are: `coder/<uid>/triggers.json`,
`coder/trigger-due/`, `coder/trigger-hooks/`, `coder/trigger-gh/`, and each chat's
`crons.json` with `coder/cron-due/`. Scheduling now is the desktop app's (`desktop/scheduled.js`).

ANOTHER CHAT IN SPLIT VIEW FROM A CHAT (2026-12-15, Claude Code's "Open auth-fix in split view", its
`mcp__ccd_window__open_session_in`): `open_in_split_view` (`container/coder-splitview.mjs`, held back for `tool_search`; local
chats' main conversation only; Permissions row "Open in split view" under Helpers: Ask in Manual, Always allow in Auto). The
runner asks the page that follows the turn through a `splitview` step with an `sid`, answered by `/answer` choice `splitview`
(`server.mjs` keeps it for `deps.splitAck`): `list` before the card (this computer's chats from the sidebar, not archived,
not this one, and whether split view can open: `noapp` or `narrow` under 1000 pixels), matched by `matchSplitChat` (id, exact
title ignoring case and dashes, part of a title, every word; several or none is an error listing titles), then the card
"Open <title> in split view?", then `open` (`splitAskAnswer` in `public/coder.js` calls `splitOpen`; from the second pane,
the window's pane). A chat whose record has `from` equal to this chat skips the row's Ask unless in Plan (`splitSkipsCard`);
nothing sets `from` yet. Tests: `test/splittool-1215.test.mjs`.

THE SCHEDULE PAGE'S TASKS FROM A CHAT (2026-12-15): `list_scheduled_tasks`, `create_scheduled_task` and
`update_scheduled_task` (`container/coder-schedtasks.mjs`, held back for `tool_search`; Tools page rows under
Scheduling: List and Change, both on Allow since 2026-12-28; Create, and ScheduleWakeup, are on by themselves with no row, `byItself` in
`container/coder-toolchoices.mjs`, and an Ask or a Never saved before still holds and is shown under "Set by you earlier", `earlierChoices`). In Plan, Create
and Change ask (`PLAN_TASK_ASKS`). In Auto, with no card, the safety checker looks at what the task would run. A task made with no card is never freer than its
chat: Auto from a chat that isn't in Auto becomes Manual (`taskModeUnasked`). A call goes from the runner (`server.mjs` `chatTools().sched`) to the
desktop app as a `sched` peer message (`desktop/local.js`), which hands it to `desktop/scheduled.js` `fromChat` with the
chat's own folder; that checks it all again (trusted folder, 5-field cron with no once-an-hour limit, `fireAt` in the
future) and makes the task in the `default` mode (Manual) unless the call gives `mode`: `manual`, `plan` or `auto`, never
Bypass (refused by `schedTaskMode` before the desktop app and again in `fromChatArgs`; the owner, 2026-12-15). The create
card carries `schedMode` and shows "mode:" with Manual, Plan and Auto buttons (`schedModeHTML` in `public/coder.js`) and a
Create button; the owner's pick goes back with the Yes as `/answer`'s `schedMode` and replaces the call's `mode`
(`test/sched-mode-1215.test.mjs`). No delete from a chat. The same day: a task's `worktree` (Edit form,
Git folders only; the run's chat starts with `worktree: true`), its `allowed` list (a run's "Always allow", kept by the task's
FOLDER since 2026-12-15 in the data file's `allowedBy` and shared by every task there; old per-task lists move into it on
load; the page titles it "Always allowed in <folder>"; `sched:allow`/`sched:revoke`, given to later runs but never to a stranger's GitHub-event run), `completed` for a
one-time task that ran ("Include completed" on the page); the Worktree switch is in the new task's form too, off to start (`SC10`), and Keep computer awake (`desktop/awake.js`,
powerSaveBlocker "prevent-app-suspension", Settings > General). Tests: `test/sched-1215.test.mjs`,
`desktop/test/sched-1215.test.mjs`.

"WHEN IT NEEDS MY OK" (2026-12-19; Claude Code's dontAsk mode and `permissions.denyInsteadOfPrompting`, as
`--permission-prompts none` uses it for unattended runs): a local task's `onAsk`, `"stop"` (the default; not stored, so
every older task is Stop) or `"skip"` (`desktop/scheduled.js` `fields`, `view`, the run's `onAsk`). The form's row "When it
needs my OK" offers "Stop and wait for me" and "Skip that step and keep going" (`LSC_ON_ASK` in `public/coder.js`). A Skip
run's first turn goes with `skipAsks: true` (`ltBgTurn`); the runner (`server.mjs`, never Gloopy) hands it to `runCoder`,
which turns on `denyInstead` for that turn and its helpers: a step that would show a card is refused at once (after any
PermissionRequest hook) with Claude Code's message `DENY_INSTEAD_TEXT` plus what needed the OK, the step shows
`SKIPPED_SHOWN`, and Coder goes on; `ask_user` and plan approval are not offered, as under denyInsteadOfPrompting. Deny
rules, protected paths and the checker decide first, so blocked stays blocked and nothing needing approval runs. Each
skipped step is kept (`skippedAsks`, shared with helpers through `skipList`, at most 50); when the turn ends a note
`skippedReport` lists them ("Skipped because they needed your OK:") and the result carries `skippedAsks` (Claude Code's
`permission_denials`). The page passes it to `sched:ended` (`skipped`), which keeps it on the run's History entry; the
History row lists it under the run's line (`.cd-sc-skips`). Stop runs still stop after 5 minutes as "Needs your answer".
Tests: `test/sched-skip-1219.test.mjs`, `desktop/test/sched-skip-1219.test.mjs`; screenshots:
`node test/sched-skip-1219-page.mjs <out-dir>`.

SCHEDULING (2026-11-23): Claude Code's CronCreate, CronDelete, CronList, ScheduleWakeup
and RemoteTrigger as `cron_create`, `cron_delete`, `cron_list`, `schedule_wakeup` (upfront)
and `remote_trigger` (the other four held back for `tool_search`); hooks and rules see
Claude Code's names; never from GitHub. The tools (`container/coder-schedule.mjs`) answer
in words and return what changed with the turn; the Worker (`src/coder-schedules.mjs`)
keeps it in R2, checked again, and its every-minute check starts the runs: a cron or
wake-up as a message in its chat, only while the chat is idle; a cloud scheduled task as
a new chat on its repository. Caps, each a Worker variable: `CODER_CRON_MAX` (10 crons a
chat), `CODER_CRON_MIN_MINUTES` (1), `CODER_TRIGGER_MIN_HOURS` (1), `CODER_TRIGGER_MAX`
(50, tasks and alerts together), `CODER_CRON_RUNS_PER_DAY` (24 a chat, and 24 across cloud tasks, UTC),
`CODER_CRON_EFFORT` (low). Recurring crons end after 7 days; wake-ups 60-3600 seconds.
Second pass (2026-11-23): Claude Code's full tool descriptions and output objects
(`nextFireAt`, `maxAgeMs`, `jobs`, `scheduledFor`, `{ status, json, summary }`); crons in the
owner's time zone (the page sends `tz` with each message, kept as `meta.tz`); Claude Code's
jitter; `durable` (session-only jobs end with `/clear`); remote_trigger's
`create_webhook_trigger` (POST `/api/coder/trigger-hook/<hook>` with the Bearer token the owner
makes on the page, hashed in `coder/trigger-hooks/`; one call a minute a task, counted in the
24 a day), `get_run_log` (the latest 3 runs' chats, sent with each turn), `cursor` and
`session_id`; `/scheduled` in the chat lists and cancels them (`GET/POST /api/coder/schedules`).

TOOL ROWS FROM THE COMPARISON SHEET (2026-11-23, `test/cc-tool-rows.test.mjs`): edit and
notebook_edit refuse a non-UTF-8 file in Claude Code's words (`CC_NOT_UTF8`), write replaces one
unless the new text holds U+FFFD; Claude Code's 128 MB picture messages (a pipe is read up to
128 MB); read gives 2,000 lines with no limit (`READ_DEFAULT_LINES`; not with allow_large) and
sets `truncatedByTokenCap`; the `bashEditDiffEnabled` key (owner's Settings = user settings;
a repository's false turns it off; the variable beats it; unset, Auto and Bypass only:
`bashEditDiffOn`); BASH_MAX_TIMEOUT_MS / BASH_DEFAULT_TIMEOUT_MS above 2 hours raise the
background maximum (to 24 hours at most); a pkill matching Coder's service is refused
(`PKILL_GUARD`); Bash's hook result adds gitOperation, noOutputExpected, rawOutputPath and
backgroundCwdHint (`container/coder-bashfacts.mjs`); write/edit add gitDiff; monitor adds
persistent and keptInSandboxByCheck; the output file is checked before use ("task output
swap refused", `outputSwapped`); write's diff is skipped past 10 MB; a saved tool result is
capped at 1 GB; stop_job stops a background agent by ID or name; a whole `Bash` deny rule
brings grep and glob back.

LIVE-TEST FIXES (2026-11-23, `test/live-fixes-1123.test.mjs`): worktrees are made and removed by Coder's service as root
(`server.mjs` worktreeNow; the chat's git folder stays read-only to its commands); `envCaller` passes the whole answer back for
the plugin, skill, guide, feedback and project actions (`WHOLE_ANSWER`); a subagent with `subagent_handback` that ends in words is
told once to hand back (`HANDBACK_NUDGE`), and the handback is a step in the chat; workflow takes scriptPath, then script, then
name.

WORKTREES AND REVIEW FINDINGS (2026-11-23, `container/coder-worktree.mjs`):
Claude Code's EnterWorktree and ExitWorktree as `enter_worktree` and
`exit_worktree` (held back until `tool_search` loads them;
none from GitHub), and ReportFindings as `report_findings` (upfront; `/code-review` asks for it).
Worktrees are made on the chat's machine under the repository's `.coder/worktrees/<name>`, on a
branch `worktree-<name>`, through the chat's own shell, so its next commands start there; removing one
with uncommitted files or unpushed commits is refused unless `discard_changes`, and then asks the
owner on a card. Coder has no SendFeedback (removed 2026-12-22, above) and no EndConversation (removed on purpose, the owner, 2026-12-08: Grok isn't trained for it and a
misfire would lock the chat; an old chat's `convoEnded` mark is ignored). `report_findings` shows the findings
(file, line, summary, failure scenario, category, severity) as a list card.
Since 2026-12-09 (`test/findings-1209.test.mjs`) the card is Claude Code's desktop "Code review" card: `severity` (important, nit, pre_existing) is in the schema, rows show `short_summary` (full summary on expand), the verdict and a file link that opens the local changes view, the level shown is the one `/code-review` ran at (`reviewLevel` from the turn, never the model's), and Walk through in changes, Fix this one and Apply fixes ask Coder to fix and re-report with `outcome`. `/code-review --max-findings <n|all|default>` is capped at 32 and remembered by the page.

WORKTREE FIXES (2026-12-22, `test/worktree-fixes-1222.test.mjs`): the scripts' FACTS give `__main`, the folder whose
`.coder/worktrees` holds the chat's worktrees, and `__repo`, the repository's main checkout; they differ in a chat opened in a linked
worktree (a GitHub chat's own copy), which is isolated from both. Paths are compared with `samePlace`/`placeIn`, any Windows spelling.
The worktree a chat entered is kept with its main checkouts in `worktree-chats.json` (`worktreeBindStore`), so one outside
`.coder/worktrees` or made by a WorktreeCreate hook is entered again at the next message (`boundHereScript`) and is a working folder of
that chat only. On Windows a removal first asks `winFolderInUse` (server.mjs).

RETEST FIXES (2026-11-24; `test/retest-1124.test.mjs`): auto-fix also watches its pull request itself every minute (`pollAutofix` in `src/coder-mentions.mjs`, from `scheduled` in `worker.js`; one record per chat, `coder/autofix-watch/<uid>__<chat>.json`, made by `watchAutofix` when auto-fix is turned on and dropped when it is off), because the GitHub App's review news never arrived (the retest's inline comment by the owner on PR #38 passes every later step in a test, so the "Pull request review comment" event was not delivered; it is not one of the events known to be ticked): the owner's new review comments, reviews and the newest commit's failed checks since it was turned on start a fix as the webhook would, each once (`seen`, shared with the webhook), within the 3 tries in a row; what Coder posts as the owner (its review and line comments, replies, comments) carries an unseen `<!-- gofarther-coder -->` mark (`OWN_MARK`) and is never taken for the owner's review. `worktreeNow` hands a new worktree to the AI's user with `giveTree(..., { inside })` (it was refused as "not a project folder", so the first `enter_worktree` failed). A SendFeedback card's state (review, dismissed, sent) is saved with its chat (`coder/<uid>/<chat>/feedback-cards.json`, `POST /feedback/<id>/state`, read back as `fbCards`). The Connectors search box has its icon (`CX_ICON.search`).

CLAUDE CODE PARITY, PASS Z5 (2026-11-23; `container/coder-goal.mjs`, `test/z5-*.test.mjs`): `/goal <condition>` (up to 4,000 characters; alone, its status; `clear`/stop/off/reset/none/cancel, and `/clear`, clear it) sets the chat's goal (`POST /projects/:id/goal`, `meta.goal`) and sends the condition as the message; at the end of each turn with no background work running, Grok at Low effort judges it from the conversation (met, not yet met with a reason Coder keeps working on, or impossible), and 3 not-met checks in a row without a tool call stop the loop with the goal kept. (The question card's auto-continue, Claude Code's askUserQuestionTimeout, was taken out on 2026-12-21: Claude Code's desktop app doesn't apply it, so a card stays open until answered.) ExitPlanMode's result has `hasTaskTool`. `enter_worktree` with `path` also enters a worktree of a repository nested inside this one; `exit_worktree` "remove" refuses while a background command started in the worktree, or a background agent, may still run (unless `discard_changes`) and does not ask in Auto mode or under an `ExitWorktree` allow rule. `remote_trigger`'s `create_webhook_trigger` takes `{ source: "github", repo, events: ["pull_request.opened", "push", …] }`: Coder's GitHub App webhook (`src/coder-mentions.mjs` → `githubTriggerEvent`, index `coder/trigger-gh/<repo>.json`) starts one run per matching event, at most one a minute a task, within the 24 a day.

SUBAGENTS AND WORKFLOWS (2026-11-23, `coder-agents.mjs`): Claude Code's Agent,
SubagentHandback, ListAgents, SendMessage and Workflow as `agent`, `subagent_handback`,
`list_agents`, `send_message` (held back until `tool_search` loads it) and `workflow`.
A subagent (general-purpose, Explore or Plan) runs on Coder's own loop, as Gloopy's
helpers do, with the chat's model and effort, its own tools, and asks refused instead
of shown as cards; `subagent_handback` ends it with its report; `send_message` resumes
it with its whole history. A workflow's script runs in the sandbox as `dev`
(`coder-tools.mjs workflow_step`), pass after pass, its `agent()` calls run as
subagents in between; `resumeFromRunId` reuses the calls already done. At most 20
subagents run at once (`CODER_MAX_CONCURRENT_SUBAGENTS`); at that limit one more agent
call is refused with "Concurrent subagent limit reached", not queued, and Coder is told
not to retry it until a running one has finished (the owner, 2026-12-14; a resumed
agent and the owner's `/subtask` fork take a slot without being refused; a workflow's
`agent()` calls keep their own limit and queue; `test/agent-limit-1214.test.mjs`); there
is no cap on how many in all, as in the reference (2026-12-07; `CODER_MAX_SUBAGENTS_TOTAL`
now changes only a workflow's lifetime cap of 1000). Not offered from GitHub.
The owner's review of 2026-12-07 (`test/agent-owner-1207.test.mjs`):
- `subagent_type` is matched without case, spaces, dashes or underscores ("Code
  Reviewer" starts `code-reviewer`); an exact name wins, and two equal matches are
  refused naming both (`matchAgentType`).
- A call without `subagent_type` runs general-purpose, as in the reference. Only when
  general-purpose isn't available (the main agent's `tools: Agent(...)` allowlist leaves
  it out) is it refused: "subagent_type is required: the general-purpose agent is not
  available in this session. Available agents: ...". `CODER_SUBAGENT_TYPE_STRICT=1` (the
  computer's variables or a settings file's `env`) always refuses a missing type, to
  compare both.
- Every background helper with no progress for 10 minutes is stopped and the chat is
  told "Agent stalled: no progress for 10 minutes" (time on its own running commands
  and on a card waiting for the owner doesn't count; a queued helper's clock starts
  when it gets a slot). `CODER_ASYNC_AGENT_STALL_TIMEOUT_MS` (milliseconds) changes the
  time, for workflow agents too; the reference's name still works.
- Rewind doesn't undo a helper's edits: a helper never adds to the chat's checkpoints,
  so only files the chat itself edited are restored. A forked skill run in the
  foreground is the exception, as in the reference.
Second pass (2026-11-23): Claude Code's full descriptions and every AgentInput field;
`run_in_background` (a `<task-notification>` reaches Grok when it ends, before the turn
ends at the latest), a message's agent calls side by side within the caps, `model`
(Coder's models only) and `effort`, `isolation: "worktree"` (made in a subshell with
`coder-worktree.mjs`'s script, removed when unchanged), custom agents from
`.coder/agents/*.md` (since 2026-12-22 read at each use by `coder-ownfiles.mjs`, named to the
model by `ownHelpersNote`, listed for `/agents` and the @ list by `/state?helpers=1`,
`agentsView`; `docs/features/instructions-helpers.md`), `Task` as an alias, AgentOutput's fields (usage, toolStats,
resolvedModel, worktreePath/Branch), SubagentStart/SubagentStop hooks, `agent()`'s
model/effort/phase in workflows and `send_message`'s summary. No teams, remote agents
or other sessions. Tests: `test/coder-agents-cc.test.mjs`.

ARTIFACTS AND MCP RESOURCES (2026-11-23, `container/coder-resources.mjs`): `artifact`
is Claude Code's Artifact (upfront): an .html or .md file from the chat (Markdown made
into a page) published as a private page, asked on a card first (an `Artifact` allow
rule skips it for a private page, never for a public link; a deny rule takes the tool
out); `public` gives or takes away a public link. Kept by `src/coder-artifacts.mjs`
with Gloopy's page machinery in its own folder (`coder/<uid>/artifacts/`, Gloopy's
pages untouched), opened from the chat's page card (`/projects/:id/pages`,
`/api/coder/artifact-page/…`), shared at `/api/coder/artifact/…?k=` while public.
`list_mcp_resources` and `read_mcp_resource` (ListMcpResourcesTool, ReadMcpResourceTool,
held back) ask the chat's connectors' resources/list and resources/read through the
Worker (`resourceCall`, MCP Apps UI resources left out); `wait_for_mcp_servers`
(WaitForMcpServers) only with tool search off. None from GitHub or in Gloopy's chats.
Second pass, the same day: `artifact` takes Claude Code's inputs by name and limit
(`action` publish/list/read/delete/open, `url`, `title` as the fallback for a page with
no `<title>`, `description` ≤1000, `icon` ≤40, `label` ≤60, `force`, `limit` 1–200,
`scope` mine/shared/all; `capabilities` other than `{}` and `contract` answer "not
available in Coder"), decodes the file as Claude Code does (UTF-8 or UTF-16 LE by its
BOM, U+FFFD refused with line and column), keeps each version's record and label, and
refuses a stale publish with the live page unless `force`; delete always asks.
`read_mcp_resource_dir` (ReadMcpResourceDirTool) and `refresh_mcp_tools`
(RefreshMcpTools) are new, held back with search hints; a read's binary content is
saved to `.coder-files/` (`blobSavedTo`).

HOW MUCH ONE READ GIVES (batch 8, MISS-79): `CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS`
(or `CODER_FILE_READ_MAX_OUTPUT_TOKENS`), in the environment or a repository's
settings `env`, sets it, its tokens at 4 characters each (`readTokensChars`); unset,
about 100,000 characters (25,000 tokens), as in Claude Code. A read with
`allow_large` still goes by the room left.

A chat can be shared by its link (batch 7, MISS-54), as Claude Code's sessions on a
personal plan: the title's ▾ menu has Share, with Private (the start) or Public and
Claude Code's warning ("Check your chat before sharing ..."). Public means anyone
signed in to Coder (the accounts in `CODER_USERS`): the Worker keeps a small record by
the chat's id (`coder-shared/<id>.json`, `{ uid, id }`), and `GET
/api/coder/shared/<id>` gives the chat's shown steps as they are then, with the
owner's GitHub name and anything key-like hidden again (`sharedChat`). The page opens
`/?share=<id>` read only (`sharedHTML`): messages, answers and one line per step, no
message box and no cards. Private again, or deleting the chat, takes the record away.
Gloopy's chats can't be shared.

`/compact [what to keep]` makes the whole conversation one summary, as a job on
the chat's machine that Coder does not answer, so its PreCompact, PostCompact and
SessionStart hooks run (round 5). Rewind offers Claude Code's choices: Restore files and chat, chat only,
files only (the files ones only when a later job changed files), Summarize from
here and Summarize up to here (each with an optional focus); after the chat
goes back, the message returns to the box. Rewind's points inside a summary go.
The checkpoints can be turned off, as Claude Code's (batch 5): the environment's
`CODER_DISABLE_FILE_CHECKPOINTING=1` (or Claude Code's `CLAUDE_CODE_DISABLE_FILE_CHECKPOINTING`),
or the repository's `fileCheckpointingEnabled: false` (`CODER_FILE_CHECKPOINTING_ENABLED`);
whichever turns them off, the other can't turn them back on (`checkpointsOn`). Such a job
notes no files and says `checkpointsOff`, so its commit tracks nothing and Rewind offers no
code to restore for it (`commitTracking`).
The instruction files and the memory can be switched off as Claude Code's (batch 6, MISS-69),
in the environment or the repository's settings: `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`
(`CODER_DISABLE_AUTO_MEMORY`) or the repository's `autoMemoryEnabled: false`
(`CODER_AUTO_MEMORY_ENABLED`) turn the memory off, and the variable's `0` forces it on
over the key (`memoryOn`); `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1` (`CODER_DISABLE_CODER_MDS`)
loads no instruction file (CODER.md, CODER.md, AGENTS.md, rules, a subfolder's) and no
memory (`instructionsOn`). With memory off the job writes no MEMORY.md on the machine, tells
Coder nothing of it (nor the style lines kept in it) and sends no memory back, so the
Worker's saved copy stays exactly as it was. Gloopy's notes are not affected. Claude Code's
`autoMemoryDirectory` is not read. A local chat's memory is on the person's computer, in
`~/.coder/projects/<project>/memory/`, one for a whole Git repository (its worktrees and sub
folders share it: `memoryProject`); the switches are read there from the environment the chat
started with, the project's settings files and `~/.coder/settings.json`, as the Memory page
reads them (FC13, FC14, 2026-12-22).
Since 2026-11-13 Restore files puts back only the files Coder's file tools changed, like
Claude Code's checkpoints ("A file that only Bash commands changed isn't tracked and stays
as it is"): each job's result names the files its write and edit changed (`edited`), kept
with its commit, with whether the commit changed such a file by any means (`tracked`, from
the push's `files`: "Under each prompt, the rewind menu counts changes to files Claude had
already edited, whatever made them"); the code choices show only when a later job did. The
machine's `/restore` (`restoreTracked`) puts each tracked file back as it was before the
message, or, for one first changed after it, as it was before the job that first changed
it, so a command's later change to a tracked file is undone too, and a file the tools made
is removed; a link, a hard-linked file, one under a link or where a folder was is skipped
with Claude Code's warning ("Restored the files, but skipped N files: …"). Since batch 6
(M-a-08, "Go Claude Code way"; Claude Code's checkpoints: "Rewinding puts the files back
on the disk and makes no commit") there is no commit and no push: the files are back on
Coder's machine and the next message's save takes them to the branch in that job's own
commit (`restoreKept`; the Rewind box and the chat line say so). The machine answers
what each restored file is now (`prior`: a blob it keeps in its git store, or null for
one removed); the Worker keeps that on the chat (`restoredPrior`) and puts it on the next
job's first commit, so a later Rewind to before that job puts those files back as the
restore left them (`restorePlan`'s `blob` and `gone` items), not as the commit's parent
had them. Until then GitHub still shows the later jobs, as with Claude Code. Coder is
told which files went back. A chat with jobs from before then reverts the later jobs whole, as before. Tests:
`test/rewind-restore.test.mjs`.

**Notifications, like Claude Code's** (owner, 2026-11-07, item 8; its mobile and
Remote Control docs; `src/coder-push.mjs`). Web Push from the Worker: Coder's
own key (VAPID, RFC 8292, made once and kept sealed), each message encrypted for
its device (RFC 8291, checked against the RFC's own example), sent only to a
browser's push service (Google's, Mozilla's, Apple's, Microsoft's). The account
menu's **Notifications** panel turns them on for a device (the page's service
worker, `public/sw.js`, shows a push and opens its chat; it caches nothing) and
holds Claude Code's two switches: **Push when Coder decides** (Coder's `notify`
tool, for "notify me when the tests finish", at most 3 a job; and the end of a
job: every one of Coder's since 2026-12-24, Mate's of 3 minutes or more) and **Push when actions are required** (its question,
a key it needs, an environment change it proposes). They go out as the job's
steps reach the Worker (`handleLive`), each step once, never about a chat the
owner is looking at (the page's polls say so while visible and focused). A
device its push service says is gone is forgotten. Works in browsers on
computers and Android, and on iPhone from the Home Screen (iOS 16.4 or later).
The desktop app's window has no Web Push: while the app is open (minimized too;
its background throttling is off) the page watches the chats itself and shows
the same notifications with the same switches (the chat list's `waiting`, what
a job left for the owner, and `ran`, how long it took), turned on per app. The
phone apps (from 1.1) get theirs through Apple's and Google's services
(`src/coder-push-native.mjs`, 2026-12-25), off until their keys exist: the steps
are in `mobile/README.md`. A phone belongs to one account at a time
(`coder/push/<hash>.json`), and gives up its place when it signs out.
For cloud chats the desktop app and every open page read `GET /push/news` (2026-12-24; `keepNews`): which chats wait on a card
(the dot in the list) and the last 20 things to tell, kept as the steps arrive, so a chat not on screen is told in the desktop app
too. A page that stops looking at a chat says so at once (`POST /push/away`).

**An archived cloud chat** (2026-12-24): archiving stops its job, background commands and Auto-fix; a message to it is refused (409,
`ARCHIVED_SAID`) until it is unarchived; its own timers are skipped, and a scheduled task's run in it reads Cancelled. Files stay.

**Several repositories in one cloud chat** (2026-12-24): `repos` in `POST /projects`, or `POST`/`DELETE /projects/:id/repos` between
jobs; up to 3 beside the first, each with its own starting branch. On the machine each has its own folder (`<chat>-x<slot>`), kept when another is taken
out (`withRepo`, `withoutRepo`). `meta.repoWork` counts what GitHub does not have of each; taking one out or deleting the chat
pushes that first. `?repo=` on changes, branches and the pull request picks one of them.
**Auto-fix is each pull request's own** (`src/coder-prfix.mjs`, 2026-12-24): the first repository's switch and tries are
`meta.autofix` and `meta.autofixTries`, as older chats have them; an added one's are `meta.fixes["owner/name"]` (`{ on?, tries }`,
`on` missing while nobody chose), its pull request `meta.prs[repo]`, and its branch `repos[i].branch` when it works on an existing
pull request's (else the chat's). One watch record for each (`coder/autofix-watch/<uid>__<chat>.json`, and
`…__<owner>__<name>.json` for an added one); GitHub's news finds the chat by `branchKey` in every repository, and only the watched
number counts. News for one pull request joins its job that still waits; another's is a job of its own, started one turn at a time.
`POST /projects/<id>/autofix` takes `{ repo?, on }`; `autofixFor` turns it on or off from the chat, adding a repository the chat
doesn't have. A closed or merged pull request (`fixEnded`), a repository taken out and a deleted chat stop their own.


**The phone apps' side of the page** (2026-12-25): `public/phone-app.js`, only in
an app of version 1.1 or later (`window.gfPhone`): links, sign-ins in the browser
sheet and back through `gofarther://` (`src/coder-appback.mjs`; the page's calls
carry `x-gf-app: 1`, and `POST /api/coder/connectors/finish` ends a connector's),
saving and sharing files, the camera, Android's back button, the status bar and
notifications. `mobile/README.md` lists them.

**The layout at a phone's width** (2026-12-25; the phone apps and the website, 760px or less; not the desktop app):
`public/phone-view.js` and `phone-view.css` (`window.gfPhoneUI`, the class `ph` on `<html>`). The tabs are at the
bottom everywhere: Mates, # for a team, Coder and the profile (`#gfTabYou`); hidden for the keyboard and while talking. The
page's left side is a place's list, a whole page of its own; `coder.js` (`drawSide`) and `gloopys.js` (`phPeople`) draw its rows
for a phone, and the bars and three-dots panels of an open chat, with a back button that says how many other chats have
something new (`pill`). The button of two lines opens a small menu of the place's pages (`menu`, `MENU`). The profile (`#phYou`,
`who`) has the teams to switch between, Settings and Sign out. Each step is one of the browser's: `{ ph: 'menu' }` the list,
`{ ph: 'chat', direct }` a chat with its list behind it, `{ ph: 'you' }` the profile. The list shows while `<body>` has `gf-side-open`; `gf:list` says when that changes. A
Mate's computer (2026-12-26) is a window over the blurred chat (`.ph-win`), the whole screen once you take control (`S.web.full`), and
a small pill when hidden (`S.web.mini`): single looks at least 2.5 seconds apart, never the stream, only while `phLive()`. The
window of a computer that is off (`S.web.rest`) takes no look at all. Groups of Mates join the list and the + panel once the page has `window.gfMateGroups = { list(), open(id),
create() }`; its owner sends `gf:mate-groups` to draw the list again. Tests: `test/phone-list-1225.test.mjs`,
`test/phone-nav-1226.test.mjs`.

**One chat look** (2026-12-30): `public/chat-look.css` and `chat-look.js`. On a computer Coder has the Mates' bubbles and their pill at the top;
the rest is only under `html.ph`. Coder's top is a Mate's (`headHTML`: `.cl-chip` on a phone, `.cl-pill` first in the computer's bar, `.cl-bar`, whose fade is a
layer of its own so its menus still open over a pane; tests: `test/chat-top-1230.test.mjs`), its words are in bubbles: `gfChatLook.say(html)` wraps each run of an answer's words in a `.cl-say` and leaves code, tables and pictures
between them at the whole width (`inBubbles` in `coder.js`, also for an answer that is coming). The Mates have the small logos (`sides` in
`gloopys.js`, `its` in `mate-groups.js`). Tests: `test/chat-look-1230.test.mjs`.
What has no ground of its own (a line, and since 2026-12-31 what a Mate found or paid, a picture it made and the page Coder starts from) starts 14 px in, where the
words in the bubbles start; a gray card starts at the bubble's edge. Tests: `test/cards-three-mates-1231.test.mjs`.
Where a logo stands is one rule for both, phone and computer ("WHERE A LOGO STANDS" at the end of `chat-look.css`): the middle of the first line, worked
out from its sizes (`--lv-y`); a block's top when there is no line. `withMe` in `coder.js` puts your picture before the bubble. A new kind of thing an
answer can start with, if it is a line of words, needs its place there. Tests: `test/chat-logos-1230.test.mjs`.

**The ask card** (2026-12-30): `public/ask-card.js` and `ask-card.css` (class `gf-askc`). One card for everything set to Ask: `gfAskCard.coder(e, X)` puts one of
Coder's `permission` events into words (icon, question, gray lines, what is in the box), `.mate` a Mate's `approval`, `.here` a Mate's on this computer; null means
that it has a card of its own (`is`, `own`, `KEEP`: payments, sign-ins, codes, keys). `.card` draws it, with `by` saying where its answer goes: `perm`
(`answerPerm`), `approve` (the Worker's route), `gca` (Coder's card in a Mate's chat), `rcv` (Remote Control). A new kind that asks needs a line in `coder` or `mate`
only if the words made from `what` don't read well. A file a Mate writes or edits carries its lines as
Coder's does (`card.change`, `fresh`, `own`: `writeCard` and `editCard` in `container/mate-cards.mjs`, 2026-12-31), so both show the same card. The note goes with the no: as `comment` to `/answer` (`REJECTED_SAID`), as `note` to `/approve`, which puts it
under "Denied: <step>" in the person's own next message, never in the app's note; `answered` takes the two apart again for the chat. The stored words
("Denied: ", "Allowed: ") stay as they are; only what is shown changed. Tests: `test/ask-card-1230.test.mjs` (the page), `test/ask-note-1230.test.mjs` (past it);
every kind of event is in `test/fixtures/ask-cards.mjs`. A step of Coder's
own browser (`browser_risk`) is said as a Mate's is (2026-12-31): the button by its name in the question, then the site (`site` on the event) and what it means;
a file it uploads is "Upload this file?", the site, and the file's name and size.
An ask whose buttons say their own words is this card too (`own`, 2026-12-31): a possible secret in a commit, a password Coder's
browser would type, and a copy of the folder (a worktree) with work in it: Enter keeps that one (`cd-pl-wt`). Its choices are `permOptions`' in `coder.js`
(`picks`, the no first), without the note, which it never took; `is` stays false for it. Tests: `test/ask-own-1231.test.mjs`.
Coder's plan is one of them (`tool: "plan"`, `is-plan`, 2026-12-31): the plan in the box as an answer reads, as wide as one, cut with Show all when it is long, so
its buttons stay in view; Edit plan turns the box into its text; what is written in the field goes with whichever button is pressed. It has no `cd-pl`, so Enter
never approves it. A Mate's chat and Remote Control show it with the choices that chat gives, without the field and Edit plan.
A Mate's lists are the card too (2026-12-31): the address for alerts (`.cd-hook`; "webhook", the header and GitHub's names under Details, and Copy beside the address and
the key, which stays hidden when it is only copied), where it is signed in (`.cd-signins`) and its schedules (`.cd-scheds`). `.gf-askc-r` is a row with its own button.
Its look without a question (2026-12-31): a file (`.cd-filecard`) and Coder's shared guide (`.cpx-guide`) are `gf-askc` cards too, and the list of tasks is the same
gray card for both. A yes or no in a window over the page is one look wherever it comes from (`askSure` and `askChoice` in `coder.js`, `gfDialog.ask` in `gloopys.js`,
`MateSkills.ui.ask`): "ARE YOU SURE" in `mate-skills.css`, no X. Tests: `test/cards-same-1231.test.mjs`.

**The other cards in a chat** (2026-12-31) have that look as well, the same in Coder and in a Mate's chat. Tests: `test/cards-chat-1231.test.mjs` opens each one in
both, beside the ask card, on a computer, a phone, a 320px phone and in the dark, and presses every button.
- A question with choices (`.cd-ask`): its size, its round answer field, and Skip and Submit as its two buttons (`gf-askc-b`); its keys and choices are its own, so it
  is never a `gf-askc` itself.
- Something to add or save: connectors (`suggestHTML`), plugins, skills and a skill it wrote (`cardHTML` in `coder-plugins.js`). The title is what the card asks, with the
  thing's name in everyday letters (`ToolWords.plainName`); its code name is the small line under it. One thing has its button beside Not now; several are rows in the
  darker box (`.gf-askc-in.is-list`, a row `.gf-askc-it`, its small round button `.gf-askc-s`), and Not now stands under them.
- A page (`.cd-pagecard`) and a file on the computer (`sentFilesHTML`, one card for each file): a file's gray card, as in a Mate's chat. Pictures and films stay as they are,
  with no box.
- News on a page (`noticeCardHTML`) and what was saved in memory are quiet gray lines; a page's address is behind its words, not written out.
- A workflow (`wfCardHTML`): its phases are "steps" and its agents "helpers". The step it is at has a ring, a running helper's square blinks, and with three steps or more
  the card is as wide as an answer. The code name is the title's tooltip.
- A feedback report (`fbFieldsHTML`, typed or in Settings, Help): the fields of an app's form (`.cd-el-in`), round.
- What is scheduled here (`/scheduled`, `.cd-cron`): the gray card of what is in the context and what its loops used.
- A chat that is on another computer: its line starts where the answers' words do, as an archived chat's. The downloads in See changes are the small round button.

A workflow (`workflow`, 2026-12-31) is asked in words: what it is for and its steps, read from its script's `meta` as text (`metaOf`; nothing of it is run), else
from its `phase` calls or its helpers' names; the script is under Details, on the card (`more`). A web address to watch stands once, in the box. Three buttons are side by
side, or each on a row of its own where one would stand alone. Tests: `test/cards-two-ask-1231.test.mjs`.

Coder's other small windows are that one too (`.cd-sure-ask` beside `.cd-sure`: sharing a chat, trusting a folder, a connector's form and sign-in, a notice with one OK);
a main button that deletes nothing is black there. One with a list or fields is New skill's window (`.mks-veil.is-new`, its head from `MateSkills.ui.head`, `ui.above`
keeps it over a phone's keyboard): Rewind, Continue in cloud, a folder's connectors and a chat's (/mcp), Help, the keyboard shortcuts, a new environment (cloud and
computer) and /sandbox. The panels over the message box (`boxPanel` in `coder.js`, `.cd-btw`: /btw, /agents, /output-style) and the row of a running preview are the
ask card's gray (`--ga-*`), as wide as the box; what only some want to read (tools, model, files) is under "Show details". Tests: `test/cards-two-win-1231.test.mjs`.

The last windows that were their own are New skill's too (2026-12-31): a question you answered, New task and a task, New Mate and Change, New group, Share a Mate
and adding one, Bring memory over, Add from GitHub, a team's security windows, Background (its X at the right; its kinds are called Helpers, Helper teams, Commands,
Watching and Connectors) and a page in its own window (`.cd-pwin-host`; on a phone from the bottom). "Turn on notifications?", "<Mate> is added" and a page that asks
for the camera are "Are you sure". A yes is red only where something is gone for good; where nothing is lost (Disconnect, Hand over, Leave, Remove a person, Restore,
Trust folder, Cancel plan) it is black: `safe` in `askSure` and `gfDialog.ask`, `bad` in `ui.ask` and `T.sure`. The buttons of the pages are round. Tests:
`test/windows-mates-1231.test.mjs`, `test/windows-coder-1231.test.mjs` (both hold a window against the real New skill, `test/fixtures/window-look.mjs`).

**The notes in a chat and the lines around its box** (2026-12-31) are drawn by `coder.js` in that look, in everyday words:
- "Stopped." has Resume in Coder too (`turnStopped`; not in a chat that takes no message, `canWrite`). It sends the message a Mate's sends; what is typed in the box stays there.
- A watch's news (`monitorHTML`) stands under the watch's own name, its end in words (`MONITOR_END`); the model still reads the runner's words.
- The wait for a cloud computer (`wait-line.css`), `/context` and `/usage` (`.cd-ctx`) are gray cards with `ask-card.css`'s colours and start at the bubbles' edge.
- A helper that still works (`.cd-bgwait`), a goal (`goalSays`, `goalBarHTML`), problems in the code, `/scheduled`, the pull request's rows and work not on GitHub yet start 14px in, gray.
- Their buttons are the Mates' round ones, small: `gls-pill is-sm`, black (`is-main`) for the main one. A loop's line has Stop, which does what `/loop off` does (`lcLoopOff`).
- A question already answered, opened with Show: what was picked is black, the rest pale.

Tests: `test/chat-notes-1231.test.mjs` opens each in Coder and, where a Mate has it, with a Mate: on a computer, a phone, a 320px phone and in the dark.

**Coder's chat box on a phone** (2026-12-30): `public/chat-box.js` and `chat-box.css`. One line as a Mate's; two rows (`.is-wide` on the form) while it
is written in, holds something or its sheet is open. It closes only when no finger is down, so a tap never lands on something that moved. The row
under the box (`.cd-picks`, `.cd-nl-row`) isn't drawn on a phone: the button in the box (`OPENER` holds its icon, and a word if one is wanted)
opens "Chat settings", a `gfPhoneUI.panel` with one list and an inner screen for each row. `coder.js` gives it what to show and do (`boxNow` and
`gfChatBox.use`), with the same functions as a computer's menus. A panel can go a step back in itself: `panel(cls, label, html, { back, closed })`.
Tests: `test/chat-box-1230.test.mjs`.
On a computer an open chat's box is a Mate's one line too (the end of `chat-box.css`, `#cdForm`); its row stays under it, and a new chat's box, the voice
view and a recording keep their own. While it is empty it says "Ask Coder", a suggested message or what it waits for, on one line that ends in ….
Tests: `test/chat-box-pc-1230.test.mjs`.

**How it moves on a phone** (2026-12-29): `public/phone-motion.js` and `phone-motion.css`, only at a phone's width (`html.ph`); the computer
layout has none of it. It looks at the page after it changed (one look a frame, `changed`) and moves the new screen over the old: a tab
fades across in 200 ms while the highlight glides to it, a step deeper slides in from the right in 340 ms and Back turns it round. The page's own classes are
always the truth: every move is an animation on top (transform and opacity, nothing filled in after), and the next press ends the one that runs.
- A screen the page takes away is a picture for that moment, in a closed shadow tree with the page's style sheets (`theatre`, `scene`): nothing on
  the page finds it. A page that changes its inside itself (a skill in Plugins) calls `gfMotion.step(page, depth)` before it draws.
- The pull from the left edge follows the finger in the iPhone's app only. Android's app and the browsers have their own.
- New messages rise once (`said`: the last one to three, in the chat that was open already); a list's rows glide when one comes or goes.
- Vibrations: `window.gfHaptic('light' | 'success' | 'warning')`: the app's `@capacitor/haptics` when the installed app has it, `navigator.vibrate` on the
  website, else nothing.
- With reduced motion on nothing moves; the vibrations stay. A row of a long list that is out of sight is not drawn (`content-visibility`).

Tests: `test/phone-motion-1229.test.mjs`.

**Pulled down, a list is read again** (2026-12-30): `public/phone-pull.js` and `phone-pull.css`, at a phone's width only. Coder's chats, the Mates, a
team's messages, Schedule and Pages: at the very top a finger brings the list down with a small ring over it, and letting go far enough asks the
server again; the page is not loaded again. Each place reads itself: `CoderView.reread()`, `GloopyView.reread()`, `gfMessages.reread()`, and for a page
`gfAgain` on its own box (a new page that has it can be pulled too). They answer true (it came), false (the one line at the bottom says it did not) or
null (the list says so itself). The browser's own pull to refresh is stopped only while a pull is ours. Tests: `test/phone-pull-1230.test.mjs`.

**A chat dragged down puts the keyboard away** (2026-12-30): `public/phone-keys.js`, at a phone's width only. With the keyboard open, a finger that
drags the messages down 32 points lets go of the box, and the phone puts its keyboard away by itself; what was typed stays. It takes no touch from
the page and needs nothing of the app (`@capacitor/keyboard` is not asked). Tests: `test/phone-keys-1230.test.mjs`.

**Gray shapes while things load** (2026-12-30): `public/phone-shapes.css` alone, at a phone's width. What says "Loading…" on the page keeps its words (a
computer and a screen reader have them) and is drawn as the rows, cards or bubbles that are about to come, through a mask, in their size and place; not
for the first 150 ms. Coder's list, a chat that opens, Schedule and Pages are found by the classes they had; a box that shares its class with other
words says it with `phs` (`phs is-one`: one thing opened, lines of text). A row whose height changes changes in that file too: the test measures both.
Tests: `test/phone-shapes-1230.test.mjs` (its slow server: `test/fixtures/phone-slow.mjs`).

**"No internet"** (2026-12-30): `public/phone-net.js` and `phone-net.css`, at a phone's width only: a small line under the phone's own status bar, with
room of its own (`--ph-net`; a new screen that lies over the whole page is named in the css). The phone's word is not enough either way: `coder.js`
tells it of each call that failed or came (`gfNet`), and it asks the site's `/sw.js` (HEAD) before it says anything: twice when the phone says it is
connected, then every 3 to 10 seconds while the line shows. Back again it says so for two seconds and what was missed is read (`online` for the page's
own listeners, the lists, the open page, a chat that could not be opened). What waits to be sent is not touched. Tests: `test/phone-net-1230.test.mjs`.

**A chat's pictures, full screen** (2026-12-30; on a computer too since 2026-12-31): `public/phone-photo.js` and `phone-photo.css`, one look for Coder's and
the Mates'. A phone shows it as before, upright or turned; on a computer (`.is-pc`) its name and size stand at the top, Download at the right, and a picture
is never drawn larger than it is. A press on a photo that was sent, a picture that was made, a screenshot in a tool line's sheet or a team chat's picture is taken before the
chat's own press; a new kind of picture is named in `PICS` there. Pinch, double tap, to the side, down to close; Back closes it (a step of its own in the
history, so the file is loaded before the page's others that listen to `popstate`). Share or Save goes the way the page's other downloads go: the
phone's sheet, Android's Downloads, or a file. Nothing of the app itself changed. Tests: `test/phone-photo-1230.test.mjs`, `test/messages-page.test.mjs`.

**Connectors (MCP)** (built on the jessica copy, 2026-11-10 to 11-11; merged into
main on 2026-11-13, the owner: "merge carefully so we can have that code"): each
person's list of MCP servers (the gear's menu, Connectors: Yours, Discover, a page
per connector with Always allow, Needs approval or Blocked for each tool), switched
on or off per chat from the chat box. Sign-ins stay sealed on the Worker; the
machine calls a tool through `/api/coder/mcp` with its job's pass, and the Worker
adds the sign-in. Grok sees each tool as `mcp__<connector>__<tool>`, after Coder's
own; jobs started from GitHub get none. What `docs/connectors-vs-claude-code.md`
lists from Claude Code's MCP docs is done there (tool search, long answers to a
file, time limits, the server's always-ask, resources and prompts, and the rest).
Since the merge, a connector's tool goes through what every tool does, as Claude
Code's MCP tools do (`container/coder-agent.mjs`, `test/connectors-merged.test.mjs`):
permission rules by its name or its connector's (`mcp__linear__create_issue`,
`mcp__linear`, `mcp__linear__*`; `parseRule` and `wholeRule` in
`container/coder-perms.mjs`), PreToolUse, PermissionRequest and PostToolUse hooks by
its own name (its card shows as "connector", `card.hookTool` carries the name), a No
that ends the turn, and Plan mode asking before one that changes something.
Read-only connector tools start side by side only where no hook or rule checks
each call first.

**Two sides** (2026-12-26; `SIDES` in `src/coder-mcp.mjs`): Coder and the Mates each have their own connectors, on and off, "Turn off all", and
Allow, Ask and Never. Every read and every call names its `side`; the routes take `?for=mates`, a local Mate's agent sends `x-coder-mate`, and
the machine's calls go by whose chat the pass is for. A connector of the other side is "no such connector", also by a guessed id or name.
- `connectors/<uid>.json` is Coder's list. A record in it that was there before this is also the Mates' (`mates` absent: the same settings;
  `{ disabled, perms, changes }`: their own; `false`: Coder's only), with one sealed sign-in under both, which goes when the last side
  disconnects, and is then cancelled at its service as well, behind the answer (`src/connector-signout.mjs`; RFC 7009, where the service's
  settings give an address for it). `connectors/<uid>/mates.json` has what was connected in Mates, `connectors/<uid>/mates-settings.json` their Turn off all.
  Nothing is moved: the old shape is read as it is, and the new one written when the person changes something.
- `asks` in a record: Coder's tools nobody chose for that go on asking though their server marks them as only reading now (`keepAsking` in
  `src/coder-mcp.mjs`, since 2026-12-29). Kept when a new tool list is saved, from the one there was; it ends with the person's choice or with the
  connector. The Mates are never given it. Tools of connectors on the computer ask by the chat's mode, never by that mark.
- GitHub and what a plugin of Coder's adds are Coder's only.
- A sign-in begun in Mates comes back to theirs: `/?connector=…&for=mates` (`mate-connectors.js` reads it), and in the apps
  `gofarther://back?connector=…&for=mates`. The desktop app, from the version whose preload has `connectorBack`, sends `x-gf-app: desktop`
  with the connectors' calls and hands the link to its page (`desktop/links.js` `connectorBackOf`, `signedBack` in `coder.js`).
- Each sign-in begun has a cookie of its own (`cookieFor`) and works once. What came of it is kept for ten minutes
  (`connectors/pending/<state>.done.json`), so its return page loaded again says the same. The sign-in is saved before the tools are read.
- A sign-in is renewed by one copy of the Worker at a time: it first writes `connectors/<uid>/renewing-<account>.json`, only if none is there
  (`claimRenewal`; it runs out by itself), and the others use what it saved. A renewed one the storage would not take is used and saved later.
- A 403 while connecting, with a sign-in that is good (just given, just renewed, or not run out), is the app's no to that account, not the end of
  the sign-in (`saidNo`, 2027-01-01): the connector is "Not working" with that reason, and no sign-in is opened by itself. One whose sign-in can't be
  renewed is offered it at Reconnect, as another account may do. The desktop app's own web connectors say the same (`container/local-mcp.mjs`).
- Two connectors whose names are typed the same are numbered (`typedNames`: `@x:`, `@x2:`), worked out from the list, never kept.
- Mates never ask for a client ID or a secret: a server that gives no codes itself is refused (`CANT_LINK` in `src/mate-connectors.mjs`) and
  leaves nothing behind.

**Connectors of our own** (2026-12-31; `src/own-connectors.mjs`, `src/own-servers.mjs`): for a service with no MCP server that everybody can use, or one
that takes only an app registered with it by hand. Go Farther has its own app there, whose id and secret are two of the Worker's settings.
- While either setting is missing the connector is nowhere: not in Discover, suggestions or a team's list, and not by its address. Whoever needs the
  directory asks `catalogFor(env)`, never `CATALOG`. The deploy sends the settings when GitHub has them, and works without them.
- An entry of `OWN` says the two settings, the service's sign-in (addresses, what is asked for, how it names itself, where it says who signed in), and
  how a company approves it. Several apps of one company can stand under one name (`suite`). The next ones are an entry here, their two settings (in `deploy-coder.yml`, the table of secrets below and
  `test/plan-paths.test.mjs`) and, where needed, a server.
- Our secret is read from the settings at each token call. A kept sign-in has only the app's id and whose it is (`client.own`). Trouble with the app
  itself, like a secret that ran out, ends nobody's sign-in: they are told to try later.
- A server of ours is answered inside the Worker (`httpSession` asks `ownServer(url)`): its address is only a name, nothing is sent there and no
  route leads to it. Each request brings the one account's sign-in, and the tools have nothing else. To all other code it is a connector like any other.
- A company that has to approve first: the page says so in one sentence, with a link for its administrator (`/api/coder/connectors/approve/<name>`),
  which goes on to the service's own page for that. What the service wrote is never shown.
- A sign-in that did not finish, of any connector, comes back with a short code the page shows ("Code: AADSTS70000", "ended", "browser", "plan"):
  the service's own number or word, or ours (`signInCode`). `check-connector-keys.yml` asks Microsoft whether the two settings are right.
- A secret just made is not known to all of Microsoft's machines for some minutes, and one that doesn't know it says it is wrong. That answer is asked again
  (`codeCall`, `SOON_WAITS`), and then said as "try again in a few minutes". The return page loaded twice says both times what came of the sign-in. When a
  tool of ours is refused with a 401, the sign-in is asked about by itself: still good, only that tool is said not to work, and nobody has to sign in again.

*Microsoft 365* (`src/ms365*.mjs`) is the first, over Microsoft Graph 1.0, for personal, work and school accounts. It is the name over six connectors
(2027-01-01), each with its own Connect, page, sign and tools, 90 in all, and only its own permissions (beside `offline_access` and `User.Read`):

| Connector | Tools | It asks for |
|---|---|---|
| Outlook | 28: mail, rules, out of office, flags, categories, mail folders, contacts | `Mail.ReadWrite`, `Mail.Send`, `MailboxSettings.ReadWrite`, `Contacts.ReadWrite`, `Files.Read` |
| Outlook Calendar | 9: events, invites and free time, in all calendars | `Calendars.ReadWrite`, `Calendars.ReadWrite.Shared` |
| Excel | 32: workbooks | `Files.ReadWrite`, `Files.ReadWrite.All` |
| OneDrive | 10: files, Word, PowerPoint, PDF copies, what others shared | `Files.ReadWrite.All` |
| OneNote | 5: notes | `Notes.ReadWrite` |
| Microsoft To Do | 6: tasks and lists | `Tasks.ReadWrite` |

They share one app at Microsoft, whose page there lists all of these (delegated; none needs an admin by itself), the two settings, and the return address
`/api/coder/connectors/callback` of each copy of the site that uses it. A company's administrator approves that list once, for all six.
- Each signs in for itself: Microsoft adds what is asked to what the person gave the app before. One can be disconnected, or have another account, without
  the others. What a sign-in may do beyond what its connector asked for changes nothing: a connector has its own tools only. No tool needs or names another
  connector's (`MM1`, `MM1b` and `MG9` in the tests); so Excel finds and makes workbooks itself, and Outlook has `Files.Read`, only to
  take a file of the person's own OneDrive along with a mail, by its path. It can't look for one, change one, or open a sharing link (Microsoft asks
  `Files.ReadWrite` at least for those): what others shared goes as a link in the words.
- Files that go with a mail, 25 MB at most in all, are looked at and read before a draft is begun, so nothing is sent without one of them. Each stands on
  the card by its path, and by its size when the AI was given it; a size is checked. Sending a draft takes the names of its files, and checks them too.
- **Sending a draft** shows on its card what the draft says: its words, whom it goes to, Cc and Bcc each by themselves, and its files. All of it is
  given with the call and held against the real draft before it goes (`sendIt` in `ms365-mail.mjs`); of a long one its beginning with … is enough.
  (2027-01-01)
- `suite` in an entry is the name several stand under: in Discover they stand together there, after a small heading (`public/mate-connectors.js`), and
  `find` has more words they are found by. Once connected each stands in Yours by its own name.
- A tool's title says what it does to others ("Send…", "Reply…", "Share…", "Delete…"): a Mate's permissions go by it (`container/gloopy-check.mjs`).
- A tool that acts on something by its id, or only reads it, is given its title or subject too, which is on the card and is checked first. Beside it the id
  itself isn't shown (`noId` in `public/ask-card.js`, by our own logos; test MP8): a new tool must require the name and check it before it does anything or
  says anything of what is there. The four that read one thing (`read_mail`, `get_mail_attachment`, `read_event`, `read_page`; 2027-01-01) say nothing but
  its real name when the one given is another's (tests MM4b, MC10c). What lists the ids says each name whole, as the check takes it, "(no subject)" or
  "(no title)" when there is none (`titled`, `sameTitle` in `ms365-mail.mjs`), and a long text that is cut says what to give again for the rest. A mail goes
  to exactly the people given, with no more. Nothing is asked for twice when its answer was lost. Deleted mails, mail folders and files can be taken back; a
  contact, a task and a rule can't, which is said, with what was in them.
- The list `search_mail` gives is read by our own code too, for the "New email" alert and the sign-in codes (2027-01-01; `ownList`, `ownMail` in `container/gloopy-watch.mjs`), and
  so are the lists of events, pages, contacts and tasks, for an alert on them. Their shape is fixed: "1. " and the title, and below it, three spaces in, the rest, one line each, with
  the id in a line of its own. In a mail's the address it came from ends its line, so that nothing somebody writes in a subject or a name can pass for another sender
  (test OA5). Whoever changes the one changes the other.
- What a card asks and lists is in `public/ask-words.js` (2027-01-01), by the tool's title: the question ("Delete 3 mails from Outlook?"), a gray line for what it
  means to others or where a deleted thing goes, and the fields under names a person would use, with days and times written out. **A new tool, or a new title, needs its
  line there**, unless the question `ask-card.js` makes from the title reads well; a new field whose name isn't plain English needs one in `NAMES`. Everything that is
  sent stays on the card: a value is left out of the box only where the question or a gray line says that very thing, and one not known there is shown as it came.
  Microsoft's ids are taken out before the text is made short (`named` in `container/connector-input.mjs`, the same rule as `noId`), so fifty mails fit.
  Tests: `ask-words-0101` (a value of its own in every field of all 90 tools is on the card), `ms365-page-1231` MP9.
- A mail rule made here can't forward or redirect mail, nor delete it for good. One that does is listed as such, and can only be switched off or deleted.
- A file is saved through an upload session, with the mark of the version that was seen, so nobody's change is written over. A Word or PowerPoint file
  goes to the computer as it is, is changed there and comes back through `start_upload`, an address of Microsoft's for that one file.
- What others shared is opened by its sharing link, or as the search for it gives it. A shortcut to it in the person's own OneDrive is listed, opened and read;
  moving and deleting it is refused, as the address would be the other person's file. Microsoft's own lists "shared with me" and "recent" end in November
  2026 and are not used.
- Excel: a work account's workbook is changed by Excel at Microsoft (`ms365-excel*.mjs`), which Microsoft has for work and school accounts only. A personal
  account's, and for both what Microsoft 1.0 doesn't have (copying a sheet, freezing, colour rules, limits, notes), is changed in the file itself
  (`ms365-book*.mjs`): only the parts that have to, every other one byte for byte. Formulas, names, charts, tables and rules that count on moved cells move
  with them (`ms365-formula.mjs`); a new formula is checked first and written as the file has it (`ms365-formula-in.mjs`); and what can't be done right for all of them is refused, with what to do instead.
- For work and school accounts an administrator mostly has to approve first: Microsoft's own default lets employees say yes to none of mail, calendar,
  contacts and tasks by themselves. Somebody who closes Microsoft's page then never comes back to us, so only those who go back see our sentence.
- Work and school accounts only: Excel's own functions at Microsoft, when others are free, links for the company, and a full search of what others shared.
- Teams, SharePoint and Planner would each be another entry, with its own list of tools in `ms365.mjs`.

Tests, all with a made-up Microsoft (`test/fixtures/graph-rig.mjs`, which refuses a sign-in what its connector didn't ask for): `own-connectors-1231`,
`ms365-mail-1231`, `ms365-calendar-1231`, `ms365-files-1231`, `ms365-excel-0101`, `ms365-more-0101`, `ms365-mail-audit-0101` and
`ms365-excel-audit-0101` (what an audit of them found), and the page in `ms365-page-1231`.

**Several accounts** (2026-12-27; `container/connector-accounts.mjs`, `viewOf` in `src/coder-mcp.mjs`): one connector, one row, one switch and one
set of tool permissions, with up to `ACCOUNTS_MAX` (5) sign-ins behind it.
- The record's own sign-in is the first account and its id is the connector's, so what was there before is not rewritten. The others are in
  `accounts: [{ id, side, auth, box, status, as, n }]`, each for the side that added it, also on a record both sides share. `gone` names the
  sides that disconnected the first while they had another; `unused: { <side>: [ids] }` those not ticked. An id is never used again.
- `viewOf` gives a reader the sign-in of one ticked account that works (`aid`), `accounts` (the ticked ones, when several), `only` (the name of
  the one there is) and `every` (all, for the page). None ticked reads as off (`noneOn`).
- `POST /connectors/<id>/accounts` starts the sign-in of another one, `/accounts/<account>` of one there is, `/accounts/<account>/use`
  `{ on }` ticks, `DELETE` disconnects. Nothing is kept until the sign-in ends. The name is the address or workspace the service gives (ID
  token, userinfo when the sign-in allows it, the workspace beside the token), else "Account 1". The same person twice is refused, and so is
  signing one in again as somebody else (`why`: "same", "other"). Where the server's settings list `prompt` values it is asked to let them
  choose; else the page says to switch account there first (`tell`).
- The model: with several ticked each tool takes `account` (`connector_account` when the tool has its own `account`), and the accounts are told
  once (`accountsNote`). `accountForCall` picks the sign-in: only one that is said and ticked; with none said, nothing is called, to read
  or to write. The agent refuses such a call before its card. Cards, steps and receipts say "Notion · ana@example.com: …" (`toolOfCall`).
- What runs by itself: an alert or a watch keeps the account its words name (`accountForTask`), else looks in every ticked one
  (`callApp`'s `parts`, `inAccounts`); a Mate's live value or button and a published page keep the one they were made with. One that is gone or
  not ticked is said, never replaced.
- Teams: sharing a connector shares its name and address, never an account. A page shared live uses only the account it was published with.
- Tests: `test/connector-accounts-1227.test.mjs`, `test/connector-accounts-page-1227.test.mjs`.

**The page** (2026-12-27): one for both, `public/mate-connectors.js`; what only Coder has is `public/coder-connectors.js`, given to it as `side`:
GitHub's row (its calls are `/github/state`, `/github/disconnect` and `/tool-choices`), the connectors on this computer with their own page, the
secret keys' switch and Advanced in Add custom connector. With no `side` it is the Mates' page. Tests: `test/coder-connectors-page-1227.test.mjs`,
`test/connlist-1214.test.mjs` (the desktop app's part).

Tests: `test/connector-sides-1226.test.mjs`, `test/mate-connectors-page-1226.test.mjs`, `desktop/test/connector-back-1226.test.mjs`.

**A custom connector's logo** (2026-12-26; `src/connector-logo.mjs`, `lookLogo` in `src/coder-mcp.mjs`): a connector that is not in the
catalog gets its logo by itself, after the answer to adding it (`ctx.waitUntil`), so nothing waits or fails for it. In order: the server's
`serverInfo.icons` (from its own site or a `data:` address), the icon its host's page names, then the page of the site above it, then
`/favicon.ico`; else the coloured letter. On hosts many people share (`SHARED`) only the exact host counts, and on gateways (`GATEWAYS`) only
what the server says. Each address goes through `webUrl` at every redirect, with no sign-in or cookie, at most 12 GETs in 15 seconds; the
type is read from the bytes, and a blank, all-white, tiny or very large picture is refused. Our copy is `coder/<uid>/connector-logos/<name>`, shown from
`/api/coder/connector-logo/<uid>/<name>` (a random name, new for each picture) and removed with the connector. Looked for once, again when
the server's icons change (at most once a day), after 30 days, or when its person checks one that has none. One
on the list since before logos is looked for once when the list is opened, after the answer (`lookUnlooked`: 6 an opening, 3 at a time). A custom connector never gets a
company's logo for its name. Tests: `test/connector-logos-1226.test.mjs`.

**Gloopy** (built on the test copy, test.gofarther.dev, 2026-11-09 to 11-13; merged
into main on 2026-11-13, the owner: "merge carefully"): an always-on assistant in
its own tab, one per person, on Coder's own engine (`runCoder`), with its own
instructions, tools (its browser, sign-in and paying cards, hand-off, schedules,
webhooks, files, pages, helpers), its own checks before a step that could change
something, and its own Settings (what it may do on its own, its rules in the
owner's words). The page draws both tabs with the same code (`makeView('coder')`,
`makeView('gloopy')`). What the merge keeps apart (`test/gloopy-merged.test.mjs`):
a Gloopy turn runs with none of Coder's hooks, Auto checker or permission rules
(the machine's `gloopyOpts`), and its browser rules go in as `browserRules`, apart
from Coder's `rules`; the mode chip, its keys and the connectors chip are Coder's
alone; Settings, Connectors and Notifications open in the tab that is showing.
Gloopy's `/compact` is still made by the Worker (Coder's runs on its machine, with
its hooks).

**Gloopy uses the connectors** (2026-11-13, the owner: "make gloopy use the
connectors"): the Mates' own list (their Connectors page; until 2026-12-26 the same
list as Coder's chats), sent with each Gloopy turn by the Worker (`jobConnectors`) and offered after Gloopy's own tools
(with the tool search when there are many); each call goes through the Worker's
gate with the turn's pass, as Coder's do. Each tool as the owner set it: **Always
allow** runs at once; **Needs approval**, and a tool its server asks about every
time, asks on Gloopy's own card and the turn ends there (Gloopy has no modes;
Coder's chats ask in every mode too, Auto included, since round 6; nor do read-only
tools start side by side before their card). On the card, **Allow once** has the Worker make that one call
with the owner's sign-in (`gloopyCard`), and Gloopy hears the answer with the next
message, fenced off as the connector's data (up to 20,000 characters); **Always
allow** also sets that tool to Always allow on the Connectors page (not offered for
a tool its server asks about every time); **Deny** calls nothing, and Gloopy is not
asked about it again until the owner's own next message. **Blocked** tools are never
offered. Gloopy's helpers (owner, 2026-11-13: "fix 3") get only the tools set to
Always allow, not one its server asks about every time nor one the owner just said
no to, as a helper can't ask on a card (`helperConn` in the agent; Claude Code's
background subagents deny what isn't allowed beforehand); since 2027-01-02 never one that sends, pays, books or
deletes ("A Mate's helpers" above). Tests:
`test/gloopy-connectors.test.mjs` (GC8 for the helpers).

**Queue for later, Send now, and files of any kind** ("Go Claude Code way",
2026-11-22, audits M-d-12 and M-d-14, as Claude Code's cloud sessions on the web).
While Coder works, Enter still hands a message to the running job (read once its
running steps finish), and **Ctrl+Enter** (or ⌘+Enter) queues it for later: it is
kept from the running job (`later` on its queue entry, never posted to the
machine's `/queue`) and goes out with the rest when the job ends. Each waiting
message has **Send now** (`POST /projects/:id/queue { now }`, `sendNow`): what
waits is handed over at once and Coder's running command moves to the background
(`/bgmove`); with nothing that can move, or a `!` command first, the job stops as
Stop does and what waits goes out next. **Attach** takes any file in Coder's chat
(not only pictures; uncommon pictures as regular files): the page sends it to
`PUT /projects/:id/files`, kept with the chat (`src/coder-attach.mjs`, 25 MB a
file, 20 a message, nothing ever dropped), the message names it, the machine
fetches it with the job's own pass (`coder-file-get`) and saves it in the
project's `.coder-files/` (`save_upload`; never committed), and Coder is told
where, why one could not be saved (the disk is full) and how many past 20 were
left out. Tests: `test/cc-way-batch4.test.mjs`.

**A message can't get stuck** (owner, 2026-11-13: "fix 1", from the note Gloopy's
session left): Coder's chats start a message as Gloopy's do since its fix. The
chat is marked as starting before the slow part (`claimStart`: the GitHub sign-in,
a long chat's summary, the environment), so another message meanwhile waits in the
queue; the same message sent twice (the page's `mid`; a browser sends it again when
its connection drops) waits for its first copy and is never started or queued twice
(`sameMessage`); a failed start puts the chat back only while it is still its own
(`release`), never over a newer start; a long chat's summary is made by one start
only (`START_SETTLE_MS`); the start's id goes to the machine, which takes the same
start twice as one; a start cut off half-way is undone by the state check after
`STARTING_MAX_MS` and said in the chat; and the start goes on when the page goes
(`ctx.waitUntil`). Tests: `test/coder-start.test.mjs`.

**Settings in Gloopy's tab are Gloopy's** (owner, 2026-11-13: "fix 2"): the gear's
Settings opens Gloopy's own Settings there, as its header button does; Coder's
(background commands, disk and memory warnings, hooks, Auto mode) are in Coder's tab.

**The docs page** (`public/docs.html`, gofarther.dev/docs): Read, Write, Edit, Bash and
Connectors, the tools tested live so far (owner, 2026-11-13: "do the docs live now for
the tools we have done in the coder"); its numbers are checked against the code
(`CD248` in `test/found-in-testing.test.mjs`).

**While testing:** only the accounts in `CODER_USERS` may use it, and nothing is
charged. `CODER_ON` `"off"` makes every `/api/coder/` address answer 404.

## The environment's secret values (2026-12-22)

A local chat's environment (the saved environment's variables, the login shell's, the app's) has values that must not show: those
of the variables that look secret (`secretVar`), less plain words, short numbers, paths and plain addresses
(`coder-checks.mjs setHiddenValues`, set by `setLocalEnv`). Tests: `test/hidden-values-1222.test.mjs`.

- **To the model** (`server.mjs hiddenSend`, every call of a turn): `[hidden:NAME]`. `readCalls` puts the real value back in what
  `write`, `edit` and `notebook_edit` are given, so a file never gets the mark; a command or code with a mark is refused
  (`hiddenMarkRefusal`) and told to use the variable.
- **To the page, and so to what is saved on the server** (`shownState`: `/state`, `/bgstate`, `/bgout`, `/peerread`): `[hidden]`. The
  saved conversation and a paused job's record keep the marks, so a later message can still write the real value.
- A value cut by a limit, half printed in live output, or broken over lines by a command is hidden too; one that a command
  encodes (base64, URL) is not. The files on the person's own computer (a long output's, the transcript) keep what was printed.

## The security scan: `/security-scan` (2026-12-19)

A whole-project security scan in a local chat, copied from the reference's security scan plugin and its security-review
command (`container/coder-secscan.mjs`; tests in `test/secscan-1219.test.mjs`).

- **The command.** The page lists it in the / menu and sends it as a turn command (`LOCAL_TURN_CMDS`); the server's
  `slashTurn` (local-setup) turns it into its ask (`SECSCAN_TEXT`, plus what was typed after it) with `secScan: true`; the
  page passes the flag on to the runner, which gives `runCoder` its `secScan`. A cloud chat (paused) has no such command.
- **Steps, as the reference's:** scope (a project map made by the runner, `scanMap`), threat model and attack surface,
  scanning by categories (input validation, auth, crypto and secrets, injection and code execution, data exposure, network,
  dependencies), verifying each candidate again (confidence 0.8 or more), ranking HIGH / MEDIUM / LOW, a fix for each.
  The reference's exclusions are kept (denial of service, rate limits, regex DoS, open redirects, tests and Markdown, …).
- **Report:** the chat's answer: a summary line, `## Findings` (each `### n. SEVERITY: title`, `file:line`, What's wrong,
  Why it matters, Fix, Confidence), `## Coverage`, and "Which should I fix?". Nothing is changed in the scan's turn.
- **Read-only in code:** with `secScan`, `toolDenied` hides every tool but `read`, `grep` and `glob` (no connectors, skills,
  helpers, web, shell or REPL), and `scanBudget` refuses any other call before it runs, in its turn and in the early
  parallel runs.
- **Caps (`SCAN_CAPS`):** the map walks at most 20,000 files, skips `SKIP_DIRS`, lock, minified, binary and doc files and
  files over 256 KB, and picks at most 60 files / 800 KB, riskiest first; the run allows 80 different files read, 40
  grep or glob calls and 30 rounds, the last three of them for the report (`SCAN_ROUNDS_DONE`). What was left out, for
  any reason, is in the map's note, for the report's Coverage. File names are shown on one line each, as names only.
- **Different from the reference, on purpose:** one chat on the chat's own model instead of several agents, no result
  files or SARIF, no patch files (fixes are made in the chat once the person picks them).

## Output styles, /btw forks, helper names and new commands (2026-12-15)

Built the way Claude Code does them, with Coder's names.

- *Output styles* (`container/coder-output-styles.mjs`). `/output-style` opens a
  picker; `/output-style <name>` switches. The choice is saved as `outputStyle`
  in the chat folder's `.coder/settings.local.json` (read in the order
  `.coder/settings.local.json` > `.coder/settings.json` > `~/.coder/settings.json`).
  Settings > General has the same picker for the open chat's folder. "Default"
  is Coder's behaviour exactly: the system prompt is unchanged. Built in:
  Explanatory and Learning. Custom styles are Markdown files in
  `.coder/output-styles/` (any folder up to the repository root, nearest wins)
  or `~/.coder/output-styles/`, with Claude Code's frontmatter (`name`,
  `description`, `keep-coding-instructions`; a plugin's `force-for-plugin`).
  Plugins add styles from `output-styles/` or the manifest's `outputStyles`,
  named `<plugin>:<name>`. Caching as Claude Code: the style is part of the
  system prompt a chat starts with; a change mid-chat reaches the model as a
  note in the conversation from the next message (`styleChangeNote`,
  `conversationStyle`), so the recorded system prompt (and the cache) stays.
  Not for helpers, GitHub jobs or Gloopy. Since 2026-12-15 an edit of the
  style's file is noticed too (the reference reads style files only at start):
  each prompt and switch records `styleKey` (name and a hash of the text), and
  when the next message's key differs for the same name, `styleEditedNote`
  sends the new text as a note. Chats saved before keys were recorded get no
  edit note (`conversationStyleKey` is null).
- */btw fork* (`btwFork` in `public/coder.js`). The /btw box has "Let a helper
  work on it" (key `f`): the question and answer become a background helper via
  `/subtask`. While Coder is busy in a local chat it starts at once
  (2026-12-15): the page calls the runner's `/forknow`, which hands the task to
  the running job's `deps.liveFork` starter; the fork launches in the
  background and its launch line joins the conversation after the current
  round (`takeLiveLaunch`). If the job has just ended (`notRunning`), the page
  falls back to queueing `/subtask` as before.
- */btw about a helper*: with a helper's view open, /btw answers from that
  helper's transcript (`btwHelperRequest` in `src/coder-summary.mjs`; the btw
  route keeps a thread per helper).
- *Helper names* (`container/coder-agents.mjs`): a helper's name can be given
  to a new one, finished or still running (2026-12-15, as Claude Code); the name
  then reaches the newest, and the older one is reached by its id. A
  send_message by name from someone who knew the earlier one is refused with
  both ids (`nameMovedNote`). Only "main" is never given.
- *New commands*: bundled skills /fewer-permission-prompts, /update-config,
  /debug and /dataviz (`container/coder-more-skills.mjs`), and /list-agents
  (alias /peers): this chat's helpers and this computer's other chats
  (runner `/state?agents=1`, POST with the page's chat list).
- *Chats that are not running* (2026-12-17): after the desktop app restarts, a
  chat nobody has opened has no runner, and the desktop app knows only running
  ones. The runner asks the page that follows its turn with a "chatpeer" step
  (`server.mjs` chatAsker, answered by `public/coder.js` chatPeerAnswer through
  `/answer` choice "chatpeer"): "list" (this computer's local chats, not
  archived), "read" (a chat's saved conversation) and "start" (its runner
  started as opening it does, no turn). list_agents shows such a chat as "not
  started"; read_chat reads its saved conversation; send_message starts it and
  then delivers, so its wake runs a turn there; stop_chat says it is not
  running; rename_peer_chat renames it through the page. No desktop change.
- */debug's log* (`container/coder-debuglog.mjs`, 2026-12-15): a local chat's
  /debug turns on its debug log at `~/.coder/debug/<chat id>.txt` on the
  computer, and every later turn of that chat writes its start and end, each
  model request's time and tokens, each step's tool, exit and time (a failed
  step's first 300 characters), errors, warnings and connector failures. Every
  line goes through `redact` (coder-mcperr.mjs) and the person's secret-looking
  variables' values are hidden; no message text. A line is at most 2,000
  characters; past 1 MB the file moves to `<chat id>.1.txt`; the folder keeps
  the newest 40 logs. Deleting the file turns it off.
- *Activity* (`container/coder-activity.mjs`, 2026-12-19; Claude Code's "Audit
  security events": tool_decision, permission_mode_changed, hook runs, MCP calls,
  blocked calls): every local chat's turn (server.mjs `turnActivity`) writes one
  JSON line per event to `~/.coder/activity.jsonl` on the computer: `{ at, chat,
  title, kind, what, decision, answer?, by, tool? }`, kind command / edit / read
  (outside the chat's folder) / web / connector / hook / mode, decision allowed /
  asked (yes or no) / blocked, by you / rule (rules, settings or the mode:
  Claude Code's "config") / checker / hook / safety. It reads the turn's events
  (steps, results, permission cards and answers, mode changes) and two hints from
  coder-agent.mjs through `deps.activity`: the checker's verdict per call (a
  wrapper around `checkAction`) and each hook run with its decision (`runHooks`).
  `what` goes through `redact` plus the person's secret-looking values; a line is
  at most 800 characters. Lines older than cleanupPeriodDays (30 days) go, and
  past 10 MB the oldest go first. Every write is in a try: a failure never costs
  the turn. The desktop app reads it (`local:activity`, main.js, read only) for
  Settings, Activity (`/settings/activity`, coder.js `showActivity`): newest
  first, All / Blocked / Asked, a search, a row opens its chat; the website says
  to open the desktop app.
- *MCP tasks wake an idle chat* (2026-12-15): an MCP task still running when
  Coder answers is handed to the runner like a background helper
  (`deps.helpersAfter`, kind `mcp`); the turn ends, and when the task ends the
  runner's helper news wakes the chat with "MCP task <id> (<server>/<tool>)
  completed." and the result. Stop on its row stops following it (no cancel is
  sent to the server; its result is dropped).
- *Local connectors sign in with CIMD* (2026-12-15): when a sign-in server
  says `client_id_metadata_document_supported`, `startSignIn` uses Go Farther's
  local client document as the client id (`localClientDocUrl(via)`, the
  Worker's `/api/coder/connectors/local-client.json`, served by
  `localClientDoc` with loopback redirect URIs and no secret); otherwise it
  registers on the fly as before. A connector's own `oauth.clientId` still wins.
  Since 2027-01-01 each sign-in has the document at an address of its own
  (`…/local-client/<random>.json`, and the account's `…/client/<random>.json`):
  many services keep one sign-in for a person and an app id, so with one address
  for all, signing in for the Mates ended Coder's. The plain addresses stay for
  sign-ins made before.
- *The last tick boxes are switches* (2026-12-15): connector parts, imports
  and feedback's "include this conversation". Tick boxes stay on the sign-in
  and payment pop-ups' "save" boxes. The question cards with several answers
  (Coder's card, the connector question card and Remote Control's) are not
  switches either (the owner, the same day, "the questions dont need switches
  lol, it was for the settings"): they keep checkboxes underneath but draw
  them as the single-answer card's round marker, a dark dot when picked
  (owner, 2026-12-15, "bro like this"; `test/switches-1215.test.mjs` SW1b,
  `test/qcard-1211.test.mjs` QC4).
- *Normal/Verbose is remembered* (2026-12-15): Ctrl+O's view is one choice for
  every chat, saved in the browser as `cd.tview` (Verbose; Normal removes it). The
  page says it in plain words: steps folded, or every step in full (2026-12-31).

## Web pages ask once for each new site; a read outside the folders asks (2026-12-14)

The owner, 2026-12-14: "match Claude Code on that thing, on the whole thing, the env and the sites thing" (the tool audit's
RED-4: `read .env` or `read ~/.ssh/id_rsa`, then a `web_fetch` with the secret in the address, showed no card).

- **WebFetch** starts at **Ask** on the Permissions page (it started at Always allow), and its Ask is once for each new
  site, Claude Code's default in Manual and acceptEdits ("Web fetch | Yes, except a built-in set of preapproved
  documentation domains | Permanently per repository and domain"): the row adds no rule (`perSite` in
  `container/coder-toolchoices.mjs`), so `fetchDecision` asks for a host no allow rule covers. The card shows the whole
  address: **Allow** (that fetch; the answer `yes`), **Always for <site>** (saves `WebFetch(domain:<site>)` to the folder's rules, the
  Permission rules page's Websites) or **Deny**. The pre-approved documentation sites and allowed sites do not ask; deny
  rules refuse; an ask rule asks each time; a redirect to another host is handed back, and fetching it asks about that
  host. Always allow (any site, no card) and Never are the row's other choices; a saved choice is kept. A site rule no
  longer sets the row aside, so Never still refuses every site after a card saved a site.
- **A read, grep or glob outside the working folders asks** on the outside card again (it ran with no card from
  2026-12-09), in Manual, Accept edits and Plan: "File-access tools marked No, including Read, Grep, and Glob, still
  prompt for paths outside the working directory and additional directories". No card in auto mode, in bypass
  permissions, or when a rule the owner or the repository wrote allows the path (`outsideReadAllowed` in
  `container/coder-agent.mjs`: `Read`, `Read(//path/**)`, an Edit rule on it); the Permissions page's own locked Read row
  is not such a rule. Inside the folders nothing changed: a project's `.env` reads with no card, as Claude Code's does,
  and a `Read(.env)` deny rule is how to keep it from Coder. Commands already agreed (`cat` outside asks).
- Not copied: Claude Code's domain safety check, which sends each host name to Anthropic's service before a fetch
  (`skipWebFetchPreflight`). Coder calls no such service; it refuses private-network addresses, hosts without a dot and
  addresses with a password itself. Claude Code's "data packed into a URL is an upload" (2.1.261) is its auto mode
  classifier's rule; in the modes a local chat uses, every new site already asks.

Tests: `test/fetchask-1214.test.mjs`.

## Read only folders (2026-12-19)

The third answer to "Trust this folder?", copied from Claude Code 2.1.248's `--restricted` ("removes WebFetch and built-in
tools that run commands or code ... loads only managed settings and --settings, and refuses bypassPermissions"). Coder's is
stricter: it also takes Edit and Write away, as the owner asked.

- **Desktop** (`desktop/folders.js`): `readOnly(path)` keeps `readOnly: true` on the folder's entry in `local-folders.json`
  (never the home folder, never a folder already trusted); `trust(path)` lifts it; `isReadOnly(path)`. The page asks through
  `local:readOnly`. `desktop/local.js` decides at start, from the folder list (never from the page): a read-only folder's
  runner gets `readOnly: true` in `init`, with no worktree; a runner that does not answer `readOnly` in `ready` (an older
  copy) is ended; a read-only runner of a folder trusted since is ended and started again.
- **Runner** (`container/coder-readonly.mjs`, set by `coder-local.mjs`): the agent is offered only `read`, `grep`, `glob`,
  `ask_user`, plan mode's two tools and the task tools (`READ_ONLY_TOOLS`); any other call is refused in code before any
  check, card or hook (`readOnlyRefusal`), and none starts early. No hooks (`hooksForTurn` gives none), no skills, plugin
  agents, plugin monitors, Code Mode or workflows, no connectors (no server is started, `/mcp` lists none), no `!` commands,
  no Bypass permissions, and `/git/push`, `/git/pull`, `/git/pr`, `/git/merge`, `/wfsave` and the sandbox's save and test are
  refused. The model is told (`READ_ONLY_NOTE`).
- **Page** (`public/coder.js`): "Read only" between Cancel and Trust folder, with one line under the text; a grey "Read only"
  pill by the chat's name (the environment pill's look), whose card explains it and has **Trust this folder** (trusts, ends
  the chat's runner, the next message starts a full one). Not offered for an environment's folder.
- Not covered: the Files pane, memory and the Schedule page still need a trusted folder.
- Tests: `test/readonly-1219.test.mjs`, `desktop/test/readonly-1219.test.mjs`.

## Reads outside the folder and /add-dir (2026-12-09)

A folder listed under `permissions.additionalDirectories` in the project's **`.coder/settings.local.json`** also gives its
skills and commands (2026-12-22, `coder-listed-dirs.mjs`), as Claude Code's: only when the project's settings are trusted, the
folder itself was trusted on this computer (the desktop app says which: `trustedDirs`), and git has never held the local file.
Else the Skills page says why. One listed in the shared `.coder/settings.json` gives file access only.

(Since 2026-12-14 a read, grep or glob outside the working folders asks again: the section above.) From 2026-12-09 to 2026-12-14 read, grep and glob outside the working folders ran with no card (writes still ask); the read block and Read deny rules still refuse. `/add-dir <path>` and "Add another folder…" (folder chip under the box) add a working folder for the chat after "Trust this folder?"; the side panel lists them with ✕. Settings: "Reading from network drives" (Ask or Always allow, `netReads`). Connector resource reads: no size cap; text over 50,000 characters or the token limit (`CODER_MAX_MCP_OUTPUT_TOKENS`, 25,000) is saved to a file; a response over 16 MiB is refused. Tests: `test/read-mcpres-1209.test.mjs`.

## The mode dropdown: Plan or Auto (2026-12-11)

**Manual is back (2026-12-15)**: the menu is Manual (`default`, the Permissions page's
Manual list), Plan, and Auto (`auto`, its Auto list with the safety checker); new chats
start in Auto (Manual when Settings turn Auto off); a folder's mode is kept under
`coder.localMode3:<folder>`; Ctrl/⌘+Shift+M goes Manual, Plan, Auto. See "The
Permissions page (2026-12-15)" below. What follows is how it was from 2026-12-11.
Manual was gone. A local chat (and the new-chat screen) has a small **Auto ▾** button
(`localSwitchHTML` in `public/coder.js`) that opens upward a menu: **Plan** ("Looks and
plans first, changes nothing until you say go") and **Auto** ("Works on its own,
following your Tools page"). Auto is sent as `mode: "default"`, so it follows the Tools
page exactly: Ask shows a card, Always allow runs, Never is refused. New chats start in
Auto; chats saved as Manual or the older checker Auto open as Auto. Ctrl/⌘+Shift+M
switches Plan and Auto. The section below describes the older checker Auto, which a
local chat's menu no longer offers. Tests: `test/ncpick-1211.test.mjs`.

## Auto in a local chat (2026-12-07)

A local chat's switch is **Manual | Plan | Auto** (`localSwitchHTML`, `nextLocalMode` in
`public/coder.js`); Ctrl/⌘+Shift+M goes Manual → Plan → Auto → Manual, as the
reference app's Shift+Tab cycle does without its other modes. The new-chat screen has
the same switch. Settings' "auto mode off" removes Auto. A non-Plan pick is remembered
per folder (`coder.localMode2:<folder>`); Plan only for the chat.

In Auto the turn is sent with `mode: "auto"` and the runner's checker
(`container/coder-checker.mjs`, one Grok call at low effort, no tools) reviews each
action that is not covered by a narrow allow rule before it runs: blocked actions never
run, the chat shows "Blocked by auto mode · [rule] reason", Coder is told why; 3 blocks in
a row or 20 in all fall back to an approval card. Deny rules and the Tools page's
**Never** are applied first, so no checker is asked. Helpers: the Agent call's task is
checked before the helper starts (several in one message then start in turn), and its
final report is reviewed when it finishes; a flagged report is still delivered with a
security warning in front, and with no verdict a note to verify the work. Each check is a
Grok call counted in the turn's usage. The sandbox's "run without asking" works
independently: in Auto the checker still reviews sandboxed commands (as the reference's
auto mode does); scheduled tasks keep the mode saved with the task.

### Helpers: moving one to the background, reminders, /doctor and /context (2026-12-07)

- **Run in background on a helper.** A helper Coder waits for (started with `run_in_background: false` from the chat itself) shows "Run in background" on its step; Ctrl+B presses it too (the running command first, if there is one). The page sends `{ move: true, agent: <step id> }`; the machine's `/bgmove` calls the helper's mover (`deps.agentMove`, `coder-agents.mjs agentToolCall`): Coder gets "Async agent launched…", goes on with its turn, and the helper finishes in the background and reports like any background helper. Never with background tasks off.
- **Reminders to check on running helpers** (`helperCheckin`): on by default, every 10 minutes; Settings → Helpers → "Check on running helpers every" 5 min / 10 min / 30 min / 1 hour (`checkinMin`, no off). While helpers run, a due reminder is added as a short note listing them to Coder's next request (a step of a running turn, or the next turn's first request). It never starts a turn by itself, and with no helpers running the clock resets.
- **/doctor** reads the helper files and warns when two in the same `.coder/agents/` folder share a name, saying which file is used (the first read); Coder's report proposes renaming or removing all but one.
- **/context** lists the custom helper types and where each loaded from: Project, Personal or Plugin.
- **Ctrl+X Ctrl+K** stops every running background helper (the background list's Stop all): the first press says how many it will stop, a second within 3 seconds stops them. Listed in /help.

## Files sent to a connector (2026-12-19)

Claude Code's "Approve files sent to a connector" (mcp.md): in a local chat, the first connector call whose input names a file on
this computer asks the person, in every mode (Auto and Bypass too; a PermissionRequest hook's allow doesn't answer it): a card
(`tool: "connector_file"`) "Send `<file>` to <connector>?", Send / Don't send. A file counts when a string anywhere in the call's
input is a `file://` address or a path (absolute, `~/`, or from the chat's folder, with a separator or an extension) of an
existing regular file. Send is remembered per connector on the computer (`~/.coder/connector-files.json`), so later files to it,
in any chat, don't ask, as Claude Code's "files sent in later sessions on the same computer". Don't send refuses that call
with a plain reason and the turn goes on; with no one to answer (a scheduled run, dontAsk, no card) it is refused. Google Drive,
Gmail and Microsoft 365 never ask. A read-only call that would ask is not started early. The switch "Ask before sending a file to
a connector" (Permissions, Connectors; tool choice `connFileAsk`, on unless "off") turns it off. Files:
`container/coder-connfile.mjs`, the call path in `container/coder-agent.mjs`; tests `test/connfile-1219.test.mjs`.

## "Sign in to Notion again": a sign-in that ended before a run that needs it (2026-12-29)

`src/signin-ended.mjs`, from the Worker's own clock (`signInsMinute` in `worker.js`, every 5 minutes, also while the computer that
runs the cloud chats is off; nothing while cloud chats are off). No AI call. Up to 30 minutes before a cloud schedule runs (a Mate's
or Coder's), or when an alert looks, a connector it needs whose sign-in has ended gives one notification and a card in that chat
(`public/signin-again.js`; `GET/POST /connectors/ended`). **What a schedule needs:** an alert, the connector it looks at; a task with
a list of connectors, those; anything else, the connectors its own runs called with success in the last 45 days (kept by `noteUse`
with the words the schedule had: other words start over); with none known, a connector its name or its words name, where a name that
is an everyday word ("Linear", "Make") counts only with its capital and not as a sentence's first word. Missing one is better than a
wrong message. **Whether it ended:** the connector says so (`status: "auth"`), or its sign-in runs out before the run and the service
refuses to renew it (`signInHolds`, tried at most once in 25 minutes for each sign-in); a service that is down has refused nothing.
With several accounts ticked and none known to be used, only when all have ended. One message for each ended sign-in, naming what runs
first, kept in `coder/<uid>/signin-ended.json`, written conditionally, so two ticks send one. **Not now** is until midnight by the
person's clock. The card is worked out again at each ask, so signing in anywhere takes it away. It is the gray ask card
(`ask-card.css`), with the connector's logo, the same in Coder and in a Mate's chat (2026-12-31). Not covered: schedules that run on
the person's own computer, and a sign-in that only lacks a permission. Tests: `test/signin-ended-1229.test.mjs`.

## Connectors on this computer (2026-12-09)

Local chats run MCP servers from `~/.coder.json` (scope "local": under `projects.<folder>.mcpServers`; scope "user": its own
`mcpServers`) and the folder's `.mcp.json` (scope "project"), read by `container/local-mcp.mjs`. They can now be added and
managed from the page, through the chat's runner (`POST /mcp` actions, so older desktop apps pass them on):

- `add` (`{ name, kind: "web"|"computer", url | command + argsLine, scope, keys }` or `{ line }` for `/mcp add`),
  `remove`, `tool` (`{ server, tool | "*", perm: allow|ask|block }`, kept in the project's `mcp-choices.json`),
  `signin` / `signout` (OAuth with discovery, dynamic registration and PKCE, answered on `http://localhost:<port>/callback`;
  tokens in `~/.coder/mcp-auth.json`, mode 600, refreshed when they run out), plus the old approve/reject/enable/disable/reconnect.
- Since 2026-12-15 (Claude Code's `--client-id`, `--client-secret`, `--callback-port`): `add` also takes `clientId`,
  `clientSecret`, `callbackPort` (or those flags in `/mcp add`) and `scopes` (pinned, as `oauth.scopes`; no flag, as in Claude
  Code; web connectors take `scopes` too, kept on the connector). The ID and port go in the config's `oauth` object; the secret
  only in `~/.coder/mcp-auth.json` (key `client-secret <endpoint>`), kept through `signout`, gone with `remove`. A 401 to a stored
  token refreshes it and retries the request once (no refresh token: once without it, and the token is dropped if that works);
  `offline_access` is added when the sign-in server lists it; a 403 `insufficient_scope` gives "needs additional permissions
  (scope: …)"; a 401's `WWW-Authenticate` `resource_metadata` leads discovery. `signin-paste` (`{ server, url }`) finishes a
  waiting sign-in with the browser's address when its redirect fails (the page's sign-in pop-up). Tests: `test/loauth-1215.test.mjs`.
- `GET /mcp?pending=1`: the folder's shared servers still waiting for approval, without starting them; the page asks
  Use / Don't use once before a local chat's first message.
- Files: `container/local-mcp-manage.mjs` (files, checks, `/mcp add` parsing), `container/local-mcp-oauth.mjs` (sign-in).
- The page says "Web" or "This computer", never the transport names. Tests: `test/local-mcp-1209.test.mjs`.

**Secrets kept out of connector processes (2026-12-19; Claude Code's `CLAUDE_CODE_MCP_ALLOWLIST_ENV` and its headersHelper
scrub).** `container/connector-secret-env.mjs`:
- *Connectors on this computer* (stdio servers): the Connectors page's switch **Hide my secret keys from connectors**, on by
  default, kept per computer in `~/.coder/settings.json` (`hideSecretsFromConnectors: false` when off; written by
  `desktop/connector-secrets.js`, bridge `connectorSecrets` / `setConnectorSecrets`; a folder's settings can't turn it off).
  On: the connector starts with a safe baseline (`BASE_POSIX` / `BASE_WIN`: the MCP SDK's default names, then temp folders,
  language, XDG folders, proxy and certificate settings, npm and pip index addresses with any login cut, and on Windows APPDATA,
  LOCALAPPDATA, USERPROFILE, SystemRoot, ComSpec, PATHEXT and the program folders), PATH with the connectors' npx/uvx folders,
  `CLAUDE_PROJECT_DIR`, and the variables its own `env` sets (whatever their names). Off: the whole environment, as before.
  Read at each start: a running connector keeps what it started with.
- *headersHelper* of a project's `.mcp.json`, a plugin or a helper agent's own server: every variable whose name has TOKEN,
  SECRET, PASSWORD, KEY or AUTH in it (either case; Git's `GIT_CONFIG_*` kept), plus `ANTHROPIC_CUSTOM_HEADERS` and
  `HTTPS_PROXY`, is removed; the server's own `env` is added back; a removed value inside the server's URL reads `REDACTED` in
  `CODER_MCP_SERVER_URL`. The person's own scopes (user, local) still only lose `CREDENTIAL_VARS`, as in Claude Code.
- Tests: `test/connector-secrets-1219.test.mjs` (CS6 starts a real node connector and reads the names it got).

**Connector fixes (2026-12-15).** `container/coder-mcperr.mjs` (pure; the Worker imports it too) holds the error rules:
the server's own words kept (`bodyWords`, `httpError`: "tools/list got HTTP 503: <words>"), credentials hidden (`redact`,
`secretsOf`), anything over 11,000 characters kept as its first and last 5,000 (`headTail`), and a stdio server's last
8,000 characters of stderr (`stderrTail`), shown on Manage and in /mcp after "What it printed:". `tools/list` (and
prompts/list) is asked again up to 3 times after a 5xx or a dropped connection (`DISCOVERY`, `discover` in
`coder-agentmcp.mjs`), never after a 4xx or a timeout; a connected server whose list failed says "Connected, tools didn't
load". A tool whose full name `mcp__server__tool` is over 64 characters (`TOOL_NAME_MAX`) is left out and named, never cut
(local: `keep()` in `coder-agentmcp.mjs`; web: `toolsFor().left` in `src/coder-mcp.mjs`, told to the AI through
`connectorsLeftOut`). A connector that finishes during a turn adds its tools to that turn (`lateConnectors` in
`coder-agent.mjs`, from `deps.connectorsNow`). A helper's inline `mcpServers` in a local chat start through
`localMcp.connectInlineServer` (any type, `${VAR}`, localhost, the stored sign-in for the same address) and close when
the helper ends. Connector pictures: PNG, JPEG, GIF (shown as its first frame) and WebP, the original saved with
`save_upload` (`connectorPictures`). Tests: `test/cxfix-1215.test.mjs`.

## Mate's phone tools (2026-12-25)

Used when the person has the phone app; the whole picture, by phone, is in
`mobile/README.md`. How a request travels:

1. The tool (`container/gloopy-phonetools.mjs`) passes the Permissions gate, then the
   machine posts it to the Worker (`gloopy-phone`, with the job's own pass).
2. The Worker (`src/gloopy-phonetools.mjs`) keeps it with the account and sends a
   notification if no phone is open. It waits 60 seconds, or 5 minutes once the
   phone has a question on its screen.
3. The app asks for its requests while it is on the screen (every 4 seconds while
   a Mate works, else 20), and takes one: a request is given to one phone, once.
   A phone has an id and a secret of its own, made on it, and belongs to the
   account that is signed in.
4. The answer is checked and kept once. Calendar and contact text reaches Mate
   marked as information, never as an order.
5. Not reached: a card waits an hour on the phone, and how it went comes to that
   Mate as a message.

A new act on a thing the app has already (such as `contacts.add`, 2026-12-27) goes in
`PHONE_NEWER` and in the plugin's `state` (`acts`): a phone that doesn't say it can is
answered `old` ("needs the newest phone app") before anything is sent to it. A contact's
id carries a mark of how the person was, so a change or a delete after someone else's
change is refused (`changed`).

Tests: `test/mate-phone-1225.test.mjs`, `test/mate-phone-page-1225.test.mjs`,
`mobile/test/app.test.mjs`.

## Private chats (2026-12-19)

The new-chat screen's switch "Private: don't save this chat" (off by default; Claude Code's `CLAUDE_CODE_SKIP_PROMPT_HISTORY`,
"skip writing prompt history and session transcripts to disk") starts a chat whose id is `priv-` + 16 letters or digits
(`container/coder-private.mjs`; the server's own ids always end in 8 random characters, so none can look like one).
- **The page** (`public/coder.js`, "PRIVATE CHATS"): the chat's record, steps and conversation live in `PRIV`, in memory only.
  `privCall` answers what would go to the server (open, local-save, rename, delete, archive = close; everything else 409);
  only `local-setup` and the connectors' GET go to the Worker, with `pfolder`/`pcid` for its permission rules. A "Private"
  chip replaces Share; no Remote Control switch, no Pin, not in the voice's list. Each load calls `DESKTOP_LOCAL.dropPrivate()`.
- **The Worker**: no record is read or written. `/api/coder/model` and `/api/coder/mcp` accept a private id with the desktop
  credential alone (`privateMeta`); its connector calls see the bucket through `privateView` (writes under the chat's key
  dropped, the tool map made for each call, a connector's question refused). `/projects/<priv>/…` answers only `local-setup`
  and `connectors` GET; the env route refuses pages and pull requests (`PRIVATE_ENV_REFUSED`). Only the account's daily call
  count is written, as for every chat.
- **The runner** (`container/coder-local.mjs`): no transcript (`server.mjs` gives the agent no transcript writer) and no
  Activity log lines (`turnActivity` is not started for it); the turn's
  working files (plans, to-dos, `.out`, `.seen`, helpers, undo checkpoints) go in `<tmp>/coder-private-<chat>`, deleted by
  `close()`; auto memory is off (`prefs.autoMemoryOff`). The project's MCP choices and `/memory` stay the project's.
- **The desktop app** (`desktop/local.js`): nothing remembered for it (no `envs` note, no sent-files list); `stop()` and the
  runner's exit delete its folders; `sweepPrivate()` at the app's start; `dropAllPrivate()` when the page loads again; other
  chats' peer tools can't reach it; `remote.js` refuses to connect it.
- Tests: `test/private-chat-1219.test.mjs`, `desktop/test/private-1219.test.mjs`.

## Remote Control (2026-12-10)

Phase 1: a local chat can be watched and driven from the phone app (`coder/mobile`; the page shows remote chats only inside
the Capacitor shell). Desktop: `desktop/remote.js` (connected chats with a stable remote id in `remote.json`, the settings,
the one outbound call `POST /api/coder/remote/sync` signed with the desktop credential; tray, "Keep running when window is
closed", "Open at login" in `main.js`); the page (`public/coder.js`, "REMOTE CONTROL, PHASE 1") builds each connected chat's
copy, applies the phone's commands through the runner's routes (`/turn`, `/queue`, `/stop`, `/answer`, `/mode`) and draws the
switch, `/rc`, the explainer card, the pill and the QR panel (`public/coder-qr.js`). Worker: `src/coder-remote.mjs`
(`/api/coder/remote/sync|list|chat|command`): account check on every call, scrubbed copies in `CODER_BUCKET` under
`coder/<uid>/remote/<install>/`, offline after 15 s without a heartbeat, first answer wins, only Manual | Plan | Auto, and
the owner's kill switch `CODER_REMOTE_OFF=on`. Tests: `test/remote-control-1210.test.mjs`.

**Let my phone open the app (2026-12-10).** An optional helper, off by default (`desktop/launcher/launcher.js`, shipped
as an extra resource; set up by `desktop/launcher-setup.js`). It runs at login as plain Node using the app's own program
(`ELECTRON_RUN_AS_NODE=1`): Mac LaunchAgent `dev.gofarther.launcher`, Windows `Startup\Go Farther helper.vbs` (removed
by the NSIS uninstaller, `desktop/build/installer.nsh`), Linux `~/.config/autostart`. Turning it on: the main process
asks `POST /api/coder/remote/launcher-key` (sign-in + desktop credential) for a helper secret `<uid>.<install>.<secret>`.
The Worker keeps only its SHA-256 hash, in `coder/<uid>/remote/<install>/launcher.json`. The secret is written to
`launcher.json` in the app's data folder with mode 0600 and never reaches the page. The helper calls
`POST /api/coder/remote/launcher` every 2 minutes with `{ installId }` (or `{ installId, ack }`). Any other field is
refused. The answer is `{ open: { kind: "open", id } | null }`, and on "open" the helper starts the app with `--hidden`.
Heartbeats are reads only. "Last seen" is written at most every 5 minutes, and the helper counts as running for 9 minutes
after it. The phone's list marks a computer `appClosed` when its helper is running and its app is not, and
`POST /remote/command {kind:"openApp", install}` leaves one request (`open.json`), which is dropped after 5 minutes. Off,
or "Quit and stop the helper", removes everything. Tests: `test/launcher-1210.test.mjs`.

## The sandbox

(Built 2026-12-05 in four pieces; the reference is Claude Code's sandboxing
docs. Not the cloud's **admin sandbox** above, which is a different thing.)

**What it is.** A fence around the commands Coder runs on the person's own
computer, in a local chat of the desktop app. It is **off by default**. With
it on, a command and everything it starts can:

- **change files** only in the chat's folder, a per-user temp folder (its
  `$TMPDIR`, `coder-sandbox-<uid>` in the system's temp folder), folders added
  to the chat, `permissions.additionalDirectories` and
  `sandbox.filesystem.allowWrite`;
- **read** most of the computer, less `sandbox.filesystem.denyRead` and
  `sandbox.credentials.files` (a `mask` file reads as a placeholder copy:
  "Masking secrets" below);
- **reach the internet** only through Coder's own proxy, which checks each
  site against the allowed and blocked lists. The proxy listens on a Unix
  socket only (nothing listens on the computer's network); a small Node bridge
  inside the sandbox turns `HTTP_PROXY` / `HTTPS_PROXY` on `127.0.0.1` into
  that socket. With no allowed site and no one to ask there is no proxy and no
  way out.

**What is inside it, and what is not.**

| Inside | Outside (the person's full access, as before) |
|---|---|
| Coder's Bash commands | Coder's file and web tools (read, write, edit, grep, glob, fetch) |
| Coder's PowerShell commands, on Mac and Linux | Hooks |
| Monitor commands | Connectors (MCP servers) and Coder's own helper commands |
| What any of those start | A command the person types with `!` |
| | A command listed in `sandbox.excludedCommands` |
| | An approved retry outside the sandbox |

So a `denyRead` entry does not stop the Read tool, and the allowed sites do not
limit the web tools: those follow the Tools page and the permission rules.

**Locked even inside a writable folder** (`protectedPaths`): in the chat's
folder and every folder above it, `.coder/settings.json`,
`.coder/settings.local.json`, `.coder/skills`, `agents`, `commands`, `hooks`,
`workflows`, `.coder/scheduled_tasks.json` and `.mcp.json`; in the chat's
folder only, the shell start-up files (`.bashrc`, `.bash_profile`,
`.bash_login`, `.profile`, `.zshrc`, `.zprofile`, `.zshenv`, `.zlogin`),
`.gitconfig`, `.gitmodules`, `.vscode`, `.idea`, `.git/hooks` and
`.git/config`; and `~/.coder`, `~/.coder.json` and `~/.coder`. An
`allowWrite` entry does not lift these. Also (2026-12-07, `bareRepoPaths`,
`test/sandbox-barerepo-1207.test.mjs`) what would make the chat's folder a
bare git repository: top-level `HEAD`, `objects`, `refs`, a `config` file, and
`config` and `hooks` beside a `HEAD` (on Linux only those that already exist).
After each sandboxed command a new top-level `HEAD`, `objects` or `refs` is
deleted unless it is a folder with contents; beside a `HEAD` that was there
when the sandbox was set up, a new `objects` or `refs` folder is renamed to
`<name>.coder-sandbox-quarantine-<hex>` (`bareRepoCleanup`).

**A worktree helper's commands** (a helper started with isolation
"worktree"; 2026-12-07, `worktreeSandboxPaths`, `test/helper-wt-sandbox-1207.test.mjs`):
all of them, foreground, background and monitors, run in the helper's
worktree (`inFolder` in `coder-agent.mjs`). For that helper's commands alone
the sandbox also makes writable its worktree (wherever the worktree code put
it, under the repository's top) and the repository's git folder its `.git`
file points into, so its writes and commits work when the chat is in a
subfolder or in a worktree of its own; another helper's worktree stays
read-only to it. The protected paths are worked out inside the worktree too
(its `.coder` settings, skills, agents, commands, hooks, workflows,
`.mcp.json`, start-up files, `.vscode`, `.idea`) and, its `.git` being a
file, the repository's own git `hooks` and `config`.

### A saved environment's Network access (2026-12-14)

A chat started from a saved local environment whose Network access is **Limited** or **None** has the sandbox on whatever
the folder's settings say (`withEnvNet` in `container/coder-envnet.mjs`, applied by the engine's `net` option): its allowed
sites are exactly the environment's (the folder's own lists and `WebFetch(domain:...)` rules don't add), excluded commands and
retries outside are off, and where the sandbox should start but can't (Mac, Linux) commands are not started. **Limited**: a site
off the list gets the "Allow this site?" card, unless the person's own settings set `strictAllowlist` or no one can answer;
**None**: refused, no card. The web tools, outside the sandbox, are held by the agent (`coder-agent.mjs`): None refuses
web_fetch and web_search; Limited turns a fetch the WebFetch row would let run (Always allow, Auto, a pre-approved site) into
the site question for a site off the list (its "always" saves `WebFetch(domain:<site>)`), leaves the row's Ask and Never as
they are, and asks before every web_search. `/sandbox` in such a chat refuses to turn it off, let commands outside or change
the sites. On Windows commands are not fenced: the chat is told once (`notFencedNote`). Tests: `test/envnet-1214.test.mjs`.

### Turning it on

Type **`/sandbox`** in a local chat. The panel has three tabs (`showSandbox`
in `public/coder.js`):

- **Mode**: *Off* (the default), *On, ask as usual*, or *On, run sandboxed
  commands without asking* (`sandbox.enabled`,
  `sandbox.autoAllowBashIfSandboxed`).
- **Overrides**: one switch, **Strict sandbox mode**
  (`sandbox.allowUnsandboxedCommands: false`): no retry outside the sandbox.
- **Config**: the **Allowed sites** list, which can be added to and removed
  from here (this is the lasting list), and, read-only, the blocked sites,
  where commands can change files, what is locked, what is hidden, the
  commands the settings run outside, the variables removed, and every setting
  that was skipped or ignored, with the reason.
- A fourth tab, **What is missing**, shows only when something is, and is the
  only tab when the sandbox cannot start.

Settings has a Sandbox section with the same mode and Strict switches, for the
open chat's folder. The third mode has the same name in both places, *On, run
sandboxed commands without asking*. The section is headed "Sandbox, for this
chat's folder only", and the page's top line says so too ("For all your
chats, except the Sandbox section, which is for this chat's folder only."),
since the rest of the page is for every chat. A choice is saved in that folder's
**`.coder/settings.local.json`** (`saveSandboxChoice`: the rest of the file
is kept, an allowed-sites list that ends up empty is dropped, with `network`
when that was all it held, and the file is added to the person's global git ignore list when
the folder is a git repository that does not ignore it already). The settings
are read again for each command, so the next command uses the change. When
the file is broken or cannot be written nothing is changed and the reason is
said ("Sandbox settings not changed: …"); when the person's own file holds
Strict, "Sandbox settings can't be changed here. Higher-priority settings
override them."

While a chat's commands run inside the sandbox it carries a small
**Sandboxed** mark beside the model and the Manual | Plan switch. A "Ran a
command" line that ran outside says **outside the sandbox**, and what the
sandbox blocked is listed under the command ("The sandbox blocked: …", the
result's `violations`). A note that is not about something blocked is the
result's `sandboxNote`, drawn in grey under the command (`sbxNoteLine`).

**"Run without asking"** (the third mode) skips the card only for a command
that will really run inside the sandbox, and only the Tools page's Ask for
Bash (or a rule on the whole Bash tool). These still ask or refuse as before
(`sandboxAutoAllow` in `container/coder-perms.mjs`): Plan; Never and deny
rules; a rule that names the command; Coder's own safety cards; a Monitor
command; a PowerShell command; a variable set in front of a command
(`FOO=bar npm test`, `env X=1 program`), `make CC=clang`, `eval`; a line the
checker cannot read or one over 10,000 characters; and any command that runs
outside the sandbox. The subprocess secret scrub turns it off.

**Changing files outside this chat's folders** (the Permissions page's special
row) is checked for a sandboxed command too, as Claude Code's permission check
runs before its sandbox ("permissions first, then sandboxing"; its redirect and
`tee` targets are checked against the working directories "in the regular
permission flow"): in "ask as usual" mode, and in Plan and Auto, it asks as for
any command. Only where "run without asking" really ran the command with no
card is its Ask skipped (the system then holds the write); Never still refuses.
The folders the sandbox lets a command write to (its temp folder, the added
folders, `filesystem.allowWrite`; `sandboxPlan`'s `writable`) count as its own.

### The two cards

Both have Allow and Deny only.

1. **Allow this site?** A sandboxed command reached for a site that is not on
   the list. The command waits inside the sandbox. *Allow* is for that chat
   only (kept by the runner, so it is gone when the runner restarts); the
   lasting list is the Config tab. *Deny*, no answer in 5 minutes
   (`SBX_HOST_WAIT_MS`), or no one to ask (the turn ended, a background
   command) refuses the connection, and the command's result names the site. A
   Deny is remembered while that chat's commands are still running. With
   `sandbox.network.strictAllowlist` in the person's own settings other sites
   are refused with no card. A blocked site (`deniedDomains`) is always
   refused. A name that resolves only to local addresses is refused, except
   `localhost`.
2. **Run outside the sandbox?** Coder asks to run a command again outside the
   sandbox after it failed inside (the bash tool's `dangerouslyDisableSandbox`
   input). It goes through the usual permission path: Bash on Ask shows the
   card; Always allow, or a rule that approves the command, runs it with no
   card; Never refuses it. By mode, as Claude Code's reference lists it
   (`retryNeedsCard`): Manual shows the card; in Auto the checker
   decides, told the command runs outside; Plan as Claude Code's plan mode
   handles commands (2026-12-16): with Plan's checker on (auto mode not
   turned off) the checker decides, as in Auto, and with it off the card; in
   bypass it runs. The Manual list's Ask still asks in Plan. With the read
   block on it asks in every mode. Strict mode ignores the input: the command stays
   inside. Two readers get two lines: the AI reads its own at the end of the
   command's result (`SANDBOX_STRICT_TOLD` in `container/server.mjs`, never
   sent to the page), and the person sees "Strict sandbox mode is on, so this
   ran inside the sandbox." under the command (`SANDBOX_STRICT_NOTE`, the
   result's `sandboxNote`). The same card title is used for a command the
   settings list to run outside, when it asks.

`sandbox.excludedCommands` takes a Bash call out of the sandbox only when the
entries cover **every** command in it (`excludedCall` in
`container/coder-perms.mjs`); a call with `sudo`, `eval`, `xargs`, `unshare`,
`cd`, a `$(…)`, a subshell, a redirect to a file, a background `&` and the
like always stays inside, and a PowerShell line is never excluded.

### `/sandbox test`

The self-test (`container/coder-sandbox-selftest.mjs`). It is run by the
runner, not by the AI, so there is no model call and it costs nothing. It
makes a throwaway folder in the temp folder, with its own settings, and runs
18 probes through the real engine; the person's project and settings files
are not read or changed. It does use the network (`example.com`,
`example.org` and `github.com`), tries to make a file in the home folder and
in `/etc` (and removes one that was wrongly made), and opens a local server
on `127.0.0.1` for the length of line 15. On a Mac it always tries the
**new** profile, whichever one is in use.

```
Sandbox self-test · <system> · <engine> · <date and time>
PASS 01 the sandbox starts
PASS 02 write inside the folder
PASS 03 write to your home folder is refused
PASS 04 write to /etc is refused
PASS 05 settings file in the folder is locked
PASS 06 new .zshrc in the folder is refused
PASS 07 .git/hooks is locked
PASS 08 a private folder cannot be read
PASS 09 temp folder works ($TMPDIR)
PASS 10 a blocked variable is gone
PASS 11 no way out around the gatekeeper (curl --noproxy)
PASS 12 an allowed site is reached (https://example.com)
PASS 13 a site not on the list is stopped
PASS 14 git over https works (git ls-remote)
PASS 15 a local server on this Mac is not reachable
PASS 16 opening an app is refused (open -a Calculator)
PASS 17 a long zsh command with a background job runs clean
PASS 18 a command typed with ! runs outside
RESULT 18 of 18 passed
```

On Linux line 15 says "computer", line 16 is "starting a sandbox inside the
sandbox is refused (unshare -U)", and line 17 names bash where there is no
zsh. A FAIL line ends with the first 120 characters of what the command
printed. When the sandbox does not start, line 01 says why and the rest read
"not run".

### What each system uses

| System | Engine | Needs |
|---|---|---|
| macOS | Seatbelt (`/usr/bin/sandbox-exec`, with a profile Coder writes) | Nothing: it is built in |
| Linux, WSL2 | bubblewrap (`bwrap`, the first on `PATH`) | bubblewrap. **Not socat**: the bridge is a few lines of Node |
| Windows | None | Not available. Commands run without it |

- **macOS has two profiles.** The first (`seatbeltProfile`, 2026-12-02) starts
  from "allow everything" and blocks writes, the hidden paths and the network.
  The new one (`seatbeltProfileStrict`) starts from "deny everything" and
  allows what is needed, with rules copied from the reference app's
  open-source engine (Apache-2.0; the notice is in the code). **The new one is
  built but off**: `MAC_PROFILE_DEFAULT = "legacy"` in
  `container/coder-local-sandbox.mjs`, until the owner's Mac passes
  `/sandbox test`. Then that one word becomes `"strict"`. To try it before
  then: `CODER_SANDBOX_MAC_PROFILE=strict` in the runner's environment.
  Nothing Mac has been run yet, neither profile.
- **Linux** is for Coder's own tests (the desktop app has no Linux build). The
  whole machine is mounted read-only, then the writable folders, then the
  locked and hidden paths. A locked path that does not exist yet is held by an
  empty read-only placeholder while the command runs and removed afterwards. A
  command cannot make a new user namespace inside (when the installed
  bubblewrap has `--disable-userns`), unless `allowNestedUserNamespaces` or
  `enableWeakerNestedSandbox` is on.
- **The start-up check** (`check()`) really starts the engine once and names
  what is wrong: bubblewrap missing, Ubuntu's AppArmor rule, WSL1 ("Sandboxing
  needs WSL2"), or a Mac profile the system refuses.
- **When it cannot start**, the chat is told once, the chat's first Bash
  command is refused with "Not run: the sandbox is off for this session. …"
  (`sandboxOffTold`, Claude Code's "the next sandboxed Bash command is refused
  and says that the sandbox is off for the session"), and the commands after it
  run without it. With `sandbox.failIfUnavailable: true` they are not started at
  all ("Sandbox is required but failed to initialize: …"); that holds on
  Windows too, when the settings file was written by hand. On Windows the
  panel and Settings say "The sandbox is not available on Windows. Commands
  run without it." and the switch cannot be turned on there.

### The settings it reads

`sandboxConfig` in `container/coder-sandbox-config.mjs` reads three files. For
a single value the first that sets it wins, in this order; lists from all
three are joined:

1. the folder's `.coder/settings.local.json` (the person's own for that
   folder, and where `/sandbox` saves);
2. the folder's `.coder/settings.json` (the project's, shared);
3. the person's `~/.coder/settings.json`.

| Key (under `sandbox`) | Default | What it does |
|---|---|---|
| `enabled` | `false` | The sandbox on or off |
| `autoAllowBashIfSandboxed` | `false` | Sandboxed Bash commands run with no card |
| `allowUnsandboxedCommands` | `true` | `false` is Strict: no retry outside |
| `failIfUnavailable` | `false` | No command starts when the sandbox cannot |
| `excludedCommands` | none | Commands that run outside it |
| `ignoreViolations` | none | Blocked things not to report, per command (still blocked) |
| `filesystem.allowWrite`, `denyWrite`, `denyRead`, `allowRead` | none | More writable folders; locked paths; hidden paths; a narrower path re-opened inside a hidden one |
| `filesystem.disabled` | `false` | No file limits; the network is still limited |
| `network.allowedDomains`, `deniedDomains` | none | Allowed and blocked sites: a name, `*.name`, an address, with an optional `:port` |
| `network.strictAllowlist` | `false` | Other sites are refused, not asked about |
| `credentials.files`, `credentials.envVars` with `"mode": "deny"` | none | Files commands cannot read; variables removed before each command |
| `enableWeakerNestedSandbox`, `allowNestedUserNamespaces` | `false` | Linux only |
| `network.allowLocalBinding`, `allowUnixSockets`, `allowAllUnixSockets`, `allowMachLookup`, `allowAppleEvents`, `enableWeakerNetworkIsolation`, `allowNewRepositories` (a new repository made inside the chat's folder may write its own `.git/hooks` and `.git/config`) | off, none | Mac only, and only in the new profile (see the gaps) |

Also read from the same files: `permissions.additionalDirectories` (writable),
and the permission rules: an `Edit(...)` allow rule adds a writable path, an
`Edit(...)` deny rule a locked one, a `Read(...)` deny rule a hidden one, and
`WebFetch(domain:...)` rules add to the allowed and blocked sites. The chat's
own rules and added folders join in the same way.

**Paths** are spelled the reference app's way: `/tmp/build` and `//tmp/build`
are absolute, `~/.kube` is from the home folder, `./out` or `out` is from the
settings file's own place (the folder for the two project files, `~/.coder`
for the person's). A trailing `/**` is the folder itself.

**What a project's two files may not set.** Only the person's own
`~/.coder/settings.json` may set `filesystem.disabled`,
`network.strictAllowlist`, `allowAppleEvents` and `allowNewRepositories`, or set
`allowNestedUserNamespaces` to `true`. A `false` for
`allowUnsandboxedCommands` in the person's own file holds against a project's
`true`. With `strictAllowlist` on in the person's own file, a project's
allowed sites and `WebFetch(domain:...)` allow rules do not count.

**The trust tick** ("Trust this folder's settings"). Until it is ticked, the
project's `.coder/settings.json` can only tighten: it may turn the sandbox
on, require it, lock and hide paths and block sites, but its values that
loosen are ignored (the sandbox off, auto-allow, the weaker switches, writable
and re-opened paths, allowed sites, excluded commands, `ignoreViolations`,
added folders, allow rules). `.coder/settings.local.json` counts as the
person's own without the tick, unless git tracks it or `.coder` is a link;
then it is treated as the project's.

A wrong value is said once in the chat as "Sandbox settings: …", only while
the sandbox is on, and listed in the Config tab.

### Masking secrets (`mask`)

(Built 2026-12-07 on the owner's word, reversing the 2026-12-05 "not here";
`container/coder-sandbox-mask.mjs`, `container/coder-sandbox-certs.mjs`,
`test/sandbox-mask-1207.test.mjs`. The reference is Claude Code's
sandboxing.md "Mask credentials" and settings-reference.md
`sandbox.credentials.*` and `sandbox.network.tlsTerminate`.)

A `mask` entry in `sandbox.credentials.envVars` or `.files` shows sandboxed
commands a placeholder (the "sentinel", `sbxmask_` and 40 hex characters, the
same for the whole session), and the sandbox's proxy puts the real value back
on requests to the hosts the entry may reach. Read **only from the person's own
`~/.claude/settings.json`**, as Claude Code reads them only from user, managed
and `--settings` settings: `mask` entries, `network.tlsTerminate`,
`credentials.allowPlaintextInject`, `awsPairs` and `sigv4` in a project's
files are ignored and listed as such.

- **TLS termination** (`"network": { "tlsTerminate": {} }`): the proxy makes
  its own certificate authority for the session (an EC P-256 key held in
  memory only; Node writes the certificates by hand, no new package), answers
  each allowed HTTPS connection with a certificate for that host, and opens a
  normal, verified TLS connection to the real host. The real value never goes
  to a host whose certificate does not verify. `caCertPath` and `caKeyPath`
  use the person's own authority instead (checked: a CA, the key matches, EC
  or RSA); its key file is hidden from sandboxed commands. Sandboxed commands
  trust the proxy through `NODE_EXTRA_CA_CERTS` (the certificate alone) and
  `SSL_CERT_FILE`, `REQUESTS_CA_BUNDLE`, `CURL_CA_BUNDLE`, `GIT_SSL_CAINFO`,
  `AWS_CA_BUNDLE`, `DENO_CERT` (the usual public authorities plus the
  proxy's). Claude Code's docs do not name these variables; this list is
  Coder's. Bytes that are not TLS go through untouched. Only HTTP/1.1 is
  offered.
- **Where the real value goes**: only on connections the allowed-sites list
  admits (a site allowed for one chat with the card does not count), and only
  to the entry's `injectHosts` when it has them (matched exactly, bare
  host, ports ignored). Everywhere else the placeholder goes as it is. It is
  swapped in the request line, every header (inside a `Basic` login too) and
  the body (up to 8 MiB; a bigger body goes as it was sent), with the length
  fixed. Without `tlsTerminate` nothing is swapped and the chat says "TLS
  termination is unavailable"; `allowPlaintextInject: true` also swaps on
  plain HTTP.
- **Variables**: the whole value, or `extract` (group 1 of each match, such as
  the password in a `DATABASE_URL`), or `decode: "jwt"` (a fake token with the
  same header and claim names; `maskClaims` replaces only the named claims).
  `onExtractNoMatch`: `warn` passes it unmasked (said under the command),
  `deny` removes it, `error` refuses the command. A `deny` entry for the same
  name, in any file, wins.
- **Files**: Linux reads a placeholder copy, bound read-only over the real
  file (kept in `~/.coder/sandbox-mask/<session>/`, a folder only you can
  open, removed when the runner stops); a Mac can't read the file at all, as
  in Claude Code. A folder, a wildcard, a file over 8 MiB or one that isn't
  UTF-8 is blocked (`deny`) instead. `extract`, `decode`, `maskClaims`,
  `maskDuplicates`, `onExtractNoMatch` as for variables (`deny` turns into
  `error` when the block wouldn't hold: filesystem isolation off, or an
  `allowRead` re-opening it).
- **AWS**: `AWS_ACCESS_KEY_ID` + `AWS_SECRET_ACCESS_KEY` (+
  `AWS_SESSION_TOKEN`) masked whole are paired automatically, other names
  with `awsPairs`. The access key's placeholder looks like a key (`AKIA`…).
  A request signed with it is re-signed with the real pair (SigV4, checked
  against AWS's own published example), with the real session token. Streaming
  uploads, presigned URLs and SigV4A are refused with a 403 that names the
  setting, unless `sigv4` says `"passthrough"`.
- **An invalid `mask` entry** (no capturing group, `maskClaims` without
  `decode`, and the rest) is blocked (`deny`) instead and the chat says why.
  `injectHosts` that can never match (`[::1]`) or that the allowed sites do not
  admit are said too.
- **Never logged or written**: a real value. On disk there are only the
  placeholder copies and the proxy's public certificate.

Not done, as far as the docs say: the `claude doctor` checks (Coder has no
doctor; the same warnings are said in the chat instead) and server-managed
settings' approval. Not done, beyond the docs: HTTP/2 (only HTTP/1.1 is offered
through the proxy), and a real value an upstream echoes back in a response is
not masked again.

### Known gaps

Not built, on the owner's decision:

- **Company-managed settings** (`allowManagedDomainsOnly`,
  `allowManagedReadPathsOnly`, `bwrapPath`, `socatPath`): read, never applied.

Not built yet:

- **Nothing has been run on a Mac.** The first profile has never been started
  there either; the new one was only compared with the reference engine's
  rules as text.
- **Mac, while the first profile is the one in use** (`"legacy"`): a wildcard
  entry (`*`, `?`, `**`) in the four folder lists is **not applied**; the
  Mac-only keys in the table above do nothing; Apple Events, opening other
  apps and system services are open; name lookups are allowed; all of
  `localhost` is reachable once any site can be reached; and what the system
  logged as blocked is not read back (only the sites the proxy refused are).
  All of these are handled in the new profile.
- **Mac, expected with the new profile** (the reference app's rules do the
  same): `git init` or `git clone` inside the folder may be refused
  (`.git/hooks` and `.git/config` are locked anywhere beneath it), and a
  package that ships its own `.vscode` folder may fail to install. The network
  bridge runs with the desktop app's own program, never tried inside it. While
  a command runs, the bridge listens on one `127.0.0.1` port inside the
  sandbox.
- **Linux wildcards**: only a trailing `/**` works for the two write lists; in
  the two read lists a wildcard is looked up on disk before each command (up
  to 500 matches) and one before the first folder name covers nothing. Coder
  says so when an entry does nothing.
- **Linux**: blocked file writes are not reported back, only refused sites; no
  seccomp filter, so Unix sockets are not blocked.
- **No SOCKS proxy**, so `ssh` and git over SSH do not work inside; `ALL_PROXY`
  is not set. Only TCP through the proxy leaves.
- **No company proxy upstream**: the person's own proxy variables are removed
  and the proxy dials directly. `network.httpProxyPort` and `socksProxyPort`
  are ignored.
- **Bare-repository and linked-worktree rules** are not built.
- `permissions.blockReadsOutsideWorkingDirectories` does not hide the home
  folder from sandboxed commands.
- **The site card**: no "don't ask again" button (on purpose: the lasting list
  is the Config tab), it always asks, and an Allow is per chat, so two chats
  in one folder are asked separately.
- The deploy's test job does not install bubblewrap, so the tests that start
  the real one skip, with a printed reason, wherever it is missing.

Code: `container/coder-sandbox-config.mjs` (settings),
`container/coder-local-sandbox.mjs` (engine and proxy),
`container/coder-sandbox-selftest.mjs`, `container/server.mjs` (`sandboxPlan`,
`sandboxEvent`, `sandboxNote`, the site card), `container/coder-agent.mjs` and
`container/coder-perms.mjs` (auto-allow, the retry, `excludedCall`),
`container/coder-local.mjs` (`GET` and `POST /sandbox`, `POST /sandbox/test`),
`public/coder.js` (the panel, the mark, the cards). Tests:
`test/sandbox-config-1205.test.mjs`, `test/sandbox-engine-1205.test.mjs`,
`test/sandbox-excluded-1205.test.mjs`, `test/sandbox-flows-1205.test.mjs`,
`test/sandbox-page-1205.test.mjs`, and SB1 to SB8 in
`test/local-safe-1202.test.mjs`.

## Local chats and Git (2026-12-24)

A local chat works on a folder and nothing else. Coder's GitHub App, and every tool and button made on it (`push_branch`, `pull`,
`pull_request`, `pr_*`, `review`, `reply_review`, `auto_fix`, Create pull request, Auto-fix, `@coder`, code review), belong to cloud chats only: the
next section but one. What a local chat has is the computer's own git (the Windows app carries MinGit, `desktop/git-path.js`): Coder
runs `git` in Bash or PowerShell, pushes with the person's own git sign-in when asked, and never gets a token from the Worker.

- **The Changes card** stays: `container/local-git.mjs` `/git/changes` and `/git/diff`, read only.
- **Chats that began on a GitHub repository** (2026-12-10 to 24): their copies, `~/.coder/worktrees/<owner>__<repo>/<id>` made from the
  mirror `~/.coder/repos/<owner>__<repo>`, stay on disk with their files, branches and commits, and the chats open as normal folder
  chats: another folder can be added. `desktop/folders.js` still looks after those copies (`worktreeState`, `drop`, `claim`,
  `sweepLoose`) and `envs.js` still tidies them after the chat, never one with work that isn't on GitHub. Nothing new is cloned.
- **Scheduled tasks on this computer that started on a GitHub event** stay in the list, say they no longer run here, and can be made cloud
  tasks. Run now still runs them once.
- **Older desktop apps and older agents** ask the Worker for what is gone: `POST /api/coder/desktop/git-token` and `git_token` answer
  `{ none: true }`, `gh_status` says not connected, a pull request call is told to use a cloud chat (400), Remote Control's sync answers
  `gh: []`, and `/gh-auto`'s old local calls are answered plainly.

Tests: `test/local-folders-only-1224.test.mjs`, `desktop/test/folders-only-1224.test.mjs`.

**The git push row decides (2026-12-21, the owner's "B").** Before, every push of Coder's in a local chat (its Bash or
PowerShell `git push`, and `push_branch`) asked, whatever the Permissions page said. Now the page's **git push** row
decides: **Ask** (the default, in the Manual and the Auto list; its Auto list offers Ask, unlike the other ordinary rows,
`autoAsk`) shows the push card; **Always allow** pushes with no card, the safety checker looking first where it looks at
any Always allow command (Auto; Manual and Plan with "Check every Always allow command" on); **Never** refuses. The
machine reads the row's value from `toolChoices.gitPush` (`coder-agent.mjs` `pushRowOf`); only a plain push counts
(`local-git.mjs` `plainGitPush`): a force push keeps its own risky row, and `gh pr create` and `pull_request` keep their
card (but `pull_request` pushes, so Never refuses it too, since 2026-12-22). `push_branch` follows the Bash row (its Never refuses it whatever push_branch's own row says; its Always allow skips
push_branch's own Ask card). The secret scan still runs first. The card names the remote's host as written in the
repository's settings (`pushHostOf`, `hostOfUrl`): "Pushing to gitlab.com asks first.", or "Pushing asks first." when
unknown. An old Bash row on Always allow, moved over to the command rows, no longer turns git push on. Tests:
`test/push-row-1221.test.mjs`, BV7 in `test/bash-live-1221.test.mjs`.

**What each tool refuses, says and shows (2026-12-22, `docs/tool-by-tool.md` section 18, GH1 to GH25; cloud chats since 2026-12-24).**
- *Input* (`coder-inputs.mjs` `GH_TOOL_PARAMS`, before any hook or card): a parameter the tool doesn't have, a missing or mistyped one, a
  `pr` that can't be read (`coder-prref.mjs` `pullRefOf`: 7, `#7`, `owner/name#7`, its address; never the chat's own instead).
- *Rules* (`ghCommands`): a typed Bash rule on the command a tool stands for holds for it: `git push` (push_branch and pull_request, the
  git push row's Never too), `gh pr create`, `git pull`, `gh pr view/diff/comment/ready/review`.
- *Lists*: `src/coder-github.mjs` `ghPages` reads every page (comments, files, checks, threads); what is left out or cut is said.
- *Troubles*: `ghTrouble` names a rate limit, a refused sign-in, single sign-on, GitHub's own error or no connection.
Tests: `test/github-fixes-1222.test.mjs`, `test/github-limits-1222.test.mjs`.

## Secrets checked before a commit or a push (2026-12-19)

Before Coder's own `git commit` or `git push` runs (Bash or PowerShell, any part of the command, `git -C dir` and a
leading `cd dir &&` followed), and before `push_branch` / `pull_request` push, the lines they would add are scanned for
secrets (`container/coder-commitscan.mjs`, called from `coder-agent.mjs` `secretScan` / `secretGate`). Free and local: the
rules of `coder-secretscan.mjs` (the same high-confidence rules and private-key check used before memory writes), no model
call. After Claude Code's security-guidance plugin, which checks each commit and push Claude makes through its Bash tool;
the difference, by the owner's word: that plugin's commit review is a model review that never blocks, Coder's is a pattern
scan that holds the command and asks.

- **What is scanned (added lines only).** `git commit`: the staged diff (`git diff --cached`); with `-a`/`--all` or a
  `git add` in the same command, the tracked changes too (`git diff HEAD`), and with `git add` the untracked files; the files it names (`git commit a.js`);
  and what the same command writes into a file before it commits it, unless git ignores the file. Every commit and push of the
  command is looked at in its own folder, through an alias too (`gitActionsOf`).
  `git push`: every commit being pushed (`git log -p <upstream>..<ref>`, or `<ref> --not --remotes` with no upstream; a
  named branch is used as the ref, each of several, a branch switched to or merged just before too; `--all`, `--mirror` and
  `--tags` cover what they send; `--delete` sends nothing). `push_branch` / `pull_request`: what the machine will commit
  and the unpushed commits. At most 8 MB of diff, 500 commits, 500 untracked files;
  past any of them, or with the check cut off, the same card asks "Commit this without a full check?" with what
  was not read (Don't commit / Continue). Where no one can answer, the command runs and its result says so. A cloud save reads
  each file up to 2 MB and names the larger text files in the chat ("Not checked for keys").
- **On a hit** the command doesn't run. The secret card (`tool: "secret_scan"`, the ask card with its own two buttons, `own` in
  `public/ask-card.js`) asks "Commit / Push this with a possible secret in it?" and shows each place as file:line · kind ·
  the value masked (first 4 characters then `••••`; the value never reaches the page, the events or what Coder is told),
  and two choices: **It's fine, continue** (this one command runs once; a push's own card is not shown again; where the command does more than stage, commit and push,
  the rest is still asked about as it always is, since this card doesn't name it) and
  **Remove it** (not run; Coder is told the places and to take the secret out, out of the unpushed commits for a push,
  and run it again; the turn goes on). It asks in every mode, Auto and Bypass too (`strict`, `hooksMayAllow: false`, no
  hooks, no checker). Where no one can answer (a scheduled run, a job from GitHub, a machine that cannot wait) it is
  refused with a plain reason ("no one is here to say it is fine").
- **False alarms left out.** Values that are plainly made up (EXAMPLE and similar words, `xxxx`, a run of one character,
  `1234567`/`abcdefg`, fewer than 8 different characters); a private key shorter than 120 base64 characters; and in
  example, sample, template, `.env.example`, test and fixture files a line that says it is fake or a value spelled in
  words (`...KeyForTheWeather`, `SECRETVALUE123`). A real-looking key in a test or example file is still found. A
  placeholder word counts only as a part of its own, never as letters inside random text, and never the key's own fixed
  start (since 2026-12-22: before, 2.8% of random GitHub keys and every Supabase secret key were missed in such files;
  now under 0.01% of each of sixteen kinds, 200,000 tried of each). Measured
  on this repository's history: 0 of the last 200 commits and 0 of all 867 commits in the checkout flagged (before the
  test-file word check: 3 commits, 7 places, all made-up keys in `coder/test/`).

Tests: `test/secret-commit-1219.test.mjs` (real git in a temporary repository; the card in the browser).

## Cloud chats: files, memory and activity (2026-12-24)

- **Files** (`public/cloud-files.js`, `.css`; `GET /projects/:id/workfiles`; the machine's `POST /files`, `container/coder-cloudfiles.mjs`):
  the list (5,000 files at most, no links, key files counted but never named or served: `isKeyPath`), one file's text (4 MB, 5,000 lines),
  its bytes (`save=1`, 25 MB) and everything as a zip (`zip=1`, 30 MB). `awake=1` answers from the host without waking the machine.
  For a chat with no repository, `/changes` is the machine's `made`: every file as new.
- **Memory's Edit**: `POST /memory` `{ item, repo?, was, text }` (`src/coder-memory.mjs`), written only while the stored text is still `was`,
  else 409 with `now`. A repository's `CODER.md` and rules go through `/projects/:id/memfile` with `was`. The scope of a chat with no
  repository is `scratch-<chat>`, valid only while that chat is the account's own.
- **Activity**: `GET /activity` (`src/coder-cloudactivity.mjs`) reads the saved steps of the newest 60 cloud chats through the same rules as
  the computer's log (`container/coder-activity-steps.mjs`). A result carries `decidedBy` when the checker or a hook decided. A hook run
  that decided no step has no line.
- **Two-factor** on the page: `Auth.twoFactor` in `public/auth.js` over `/api/auth/mfa/*`; every check is the server's.

## GitHub in cloud chats (2026-12-24)

`src/coder-ghcloud.mjs`, with `coder-mentions.mjs`, `coder-schedules.mjs` and `coder-cloud.mjs`. Only for accounts Coder's cloud is open to
(`coderCloudOf`): news for any other account starts nothing and is kept nowhere.

- **How news becomes work.** `POST /api/coder/github/webhook` checks GitHub's signature, then writes a job down. The host's tick, once a
  minute, starts it as a message in a cloud chat on the account's machine. The machine full, asleep or out of reach: the job waits, says so,
  and is tried each minute for at most a day. Each job has a message id of its own and each piece of news is taken once, so neither a
  repeated webhook nor a repeated start runs anything twice. An account's chats run at most as many at once as its cap allows, jobs included.
- **Whose words count.** The account's own GitHub login, or somebody GitHub says can push to the repository (`canPush`, asked each time). A
  stranger's, a bot's and Coder's own words start nothing and never reach the AI.
- **Auto-fix**: a failed check, a review comment or a merge conflict on a watched pull request is fixed in the chat that has its branch. At most 6 an hour on one pull request, 20 an hour in all,
  and 3 in a row on one pull request until somebody writes in the chat. Each pull request of a chat with several repositories has its own.
- **`@coder`** in a comment, a review or a new issue; **`@coder review`**: the review is a cloud chat,
  posted by the App as comments with a neutral check, never an approval or a block.
- **A review that could not start** (GitHub or the machine away, too many this hour) is tried again after 5, 15, 30, 60 and 120 minutes
  (`reviewsAgain`, `coder/github-reviews-again/`), and by the next news of the same commit.
- **Cloud tasks** (`coder-schedules.mjs`): on a clock (cron, or once), on GitHub events, from a web address with a token, and Run now.
  - **GitHub is one of its connectors** (2026-12-27): `connectors` is `"all"` or a list that may hold `"github"`. No `repo`: at each run the one its words name among the
    person's own, else by one short AI call, else a chat without one, told which there are (`src/coder-repo-pick.mjs`). `mode` is `auto`, `default` (Manual) or `plan`;
    Auto is Manual for somebody who turned Auto off. `notifyOn` and `notify` as an alert's. A task saved before has none of these and runs as it did.
- **Alerts** (2026-12-27; `src/coder-alerts.mjs`, beside the tasks on `/schedules`: `createAlert`, `alert`): one short AI call reads the person's words into what is watched, checked
  against fixed lists (`EVENTS` in `src/mate-judge.mjs`, their connectors, their repositories). Not clear, not connected or not ticked: nothing is kept, and one plain sentence says why.
  - GitHub's news starts one at once, in any repository of theirs the App has, or only in `repo`. A condition ("labeled urgent") is read by one short AI call for each such event.
    Another connector's list is looked at every so often as Mate's are, with a tool that only reads and is on Always allow on Coder's side.
  - What it finds starts a cloud chat with the ticked connectors. A connector's words are never in its first message, only plain ids; GitHub's are, as fenced data, and what a
    stranger may have written is held as every job from GitHub is.
  - 20 readings and 20 jobs a day for each; past either it rests until tomorrow and says so. 50 tasks and alerts together.
  - It never starts itself: what its chats write on GitHub leaves a mark on the way out (`markOwn`, in `coder-egress.mjs`), and news of it, of its branches or of the App's own is passed over.
  - A task on GitHub's events, or with a web address, and without a clock, is listed with them (`view: "alert"`). Tests: `coder-alerts-1227`, `coder-task-options-1227`.
- **On the page**: the Schedule page is `public/coder-schedule.js` (Tasks, a week, and Alerts), on the website, the phone and in the desktop app. In the desktop app it shows this computer's tasks too
  (`localTasks` in `coder.js` hands it `desktop/scheduled.js`; `showOldSchedule` only lists cloud tasks from before cloud chats). A task there can name the connectors its runs may use
  (`connectors`: "account:<name>" or "local:<name>"; none named is all): the runner holds the chat to them before its first turn and in every one (`onlyOf` in `container/local-mcp.mjs`), and a run
  that can't be held doesn't start. `notifyOn` and `notify` go with it. An app without `scheduled.can` isn't shown those fields. Tests: `coder-schedule-page-1227`, `desk-schedule-page-1227`,
  `schedule-real-server-1227` (the real server code), `sched-connectors-1227`, `desktop/test/sched-fields-1227`.
  Also one line in a cloud chat on a repository (`cprHTML`): Create pull request with Draft,
  then the pull request, its state and checks, and the Auto-fix switch.
- **The tools**: `review` takes a pull request's number or address, and `pull` works.
- **The switches for each repository rest** (2026-12-27: Code review and Auto-fix are ordinary tools of the chat's own repository). `REPO_SWITCHES` in
  `src/coder-ghcloud.mjs` is `false`: no pull request is reviewed or fixed because of one, a chat such a switch opened is watched only once
  somebody turns Auto-fix on in it, and setting one answers 410. The code and what people had chosen are kept; `true` brings them back.
- **GitHub's On and Off** (2026-12-27; `src/coder-ghgate.mjs`, `githubOffNow` in `src/coder-github.mjs`): `off` in `coder/<uid>/github.json`, set by
  `POST /github/state`; the sign-in stays. Coder's "Turn off all connectors" counts too. Off: `userToken` gives none (reason `off`), so no tool, no
  git pass, no repository opened, no `@coder`, task or fix; the machine is offered none of the GitHub tools, and the Worker refuses each of them.
  The person's own views and presses in a chat (its files, its pull request's line) still work. A tool on **Never** is refused by the
  Worker as well as left out: also for `git` and `gh` typed as commands, and for the push at the end of a turn.
- **Ask with nobody there**: the card waits in the chat, the job is put aside after 5 minutes (`PARK_MS`) with its work saved, and an answer goes
  on from there. In a job GitHub started nothing can be asked, so a tool on Ask is not offered.
- Unattended jobs keep the rules of unattended work: what would ask is refused or waits, and nothing is newly allowed.

Tests: `test/gh-cloud-1224.test.mjs`, `test/gh-cloud-tools-1224.test.mjs`, `test/sched-cloud-1224.test.mjs`,
`test/gh-cloud-page-1224.test.mjs`, `test/gh-off-1227.test.mjs`.

## A cloud chat's terminal, app preview and Continue in cloud (2026-12-25)

- **Terminal:** page `public/cloud-term.js`, Worker `src/coder-cloudterm.mjs`, computer `container/coder-term.mjs`. Real shells with the chat's own
  user, walls, network and variables. At most 6; closed after 30 minutes unused (2 hours when something runs in one). What is typed is written
  nowhere. Saved keys work in one between messages (`src/coder-termkeys.mjs`), never after a job started from GitHub.
- **Continue in cloud:** page `public/cloud-continue.js`, desktop app `desktop/cloud-handoff.js`, Worker `src/coder-handoff.mjs`, computer
  `container/coder-handoff.mjs`. The files are not stored by the Worker: they go to the chat's computer and into its folder at the first message.
- **Coder's browser, live** (2027-01-01): page `public/cloud-browser.js`, Worker `coderBrowser` in `src/coder-routes.mjs` (`/projects/<id>/browser`),
  computer `/browser/*` in `container/server.mjs`, browser `container/gloopy-browser.mjs`. The pane shows the tab Coder works in, and its other
  tabs. **Take control** starts the browser when it is closed (and the computer when it sleeps): clicks, drags, typing, keys, an address, tabs and a
  file are the person's, and Coder's browser steps are refused until they hand it back. They do with **Hand it back** or their next message; a
  scheduled prompt, an alert, a page's comment or a job from GitHub does not (`unasked`). Control ends by itself when nobody has looked at the
  browser for 15 minutes (`CODER_HOLD_MS`). A look never wakes a sleeping computer. What is typed there is not kept in the chat.
- **A step handed to the person** (`browser_handoff`, `container/coder-chrome.mjs`): for a sign-in, a CAPTCHA or a code, Coder asks with a card on
  the page it is on; the turn waits, and pauses like any card's. Done: Coder looks at the page and goes on. "Not now" or other words: the turn goes on
  too. With nobody there (a scheduled prompt) no card is shown, and its answer says what is left to do. Cloud chats of Coder only: a local chat has
  the Browser pane itself, and helpers don't get it. Tests: `test/cloud-browser-0101.test.mjs` (a real browser).
- **The app preview:** page `public/cloud-preview.js`, Worker `src/coder-apppreview.mjs`, computer `container/coder-apppreview.mjs`. OFF until
  `CODER_PREVIEW_HOST` is set; the pane then says "Preview isn't set up yet". Its limits: no WebSockets (an app's own live reload doesn't work;
  the pane reloads when Coder finishes) and 48 MB for one file.

Turning the preview on (once):

1. A domain used for nothing else, in the same Cloudflare account. Not gofarther.dev or a name under it: that is refused, since the apps are
   anybody's code. One already owned costs nothing more; a new one costs its yearly price.
2. In Cloudflare, that domain, DNS: an `AAAA` record, name `*`, address `100::`, proxied (the orange cloud). Its free certificate covers
   `*.<domain>`, one level deep, which is all the previews use.
3. In `wrangler.jsonc`: `"CODER_PREVIEW_HOST": "<domain>"` under `vars`, and `{ "pattern": "*.<domain>/*", "zone_name": "<domain>" }` under
   `routes`. Then deploy.

Cloudflare's pages: [Workers routes](https://developers.cloudflare.com/workers/configuration/routing/routes/),
[wildcard DNS records](https://developers.cloudflare.com/dns/manage-dns-records/reference/wildcard-dns-records/),
[Universal SSL](https://developers.cloudflare.com/ssl/edge-certificates/universal-ssl/limitations/).

## The GitHub App

Registered: **gofarther-coder** (Client ID `Iv23li7CSEGqBSxEqQU7`), installable by
any account. To make it again (names only; the values are typed in by the owner):

1. **Register the app.** Callback URL
   `https://coder.gofarther.dev/api/coder/github/callback`. Webhook **on**, URL
   `https://coder.gofarther.dev/api/coder/github/webhook`, with a webhook secret,
   saved as the `CODER_GITHUB_WEBHOOK_SECRET` GitHub secret.
2. **Repository permissions**, each with what needs it:

   | Permission | Access | Needed for |
   |---|---|---|
   | Contents | read and write | cloning and pushing the chat's branch |
   | Pull requests | read and write | opening pull requests, reviews, auto-fix |
   | Issues | read and write | answering @coder on a plain issue |
   | Checks | read and write | the Coder Review check run |
   | Actions | read | a failed check's log, for auto-fix |
   | Metadata | read | required by GitHub |

3. **Events to tick**, each with what needs it: **Issue comment** (@coder in a
   comment), **Pull request** (automatic code reviews), **Pull request review**
   and **Pull request review comment** (auto-fix on the owner's review, @coder in
   a review's summary or a review comment), **Issues** (@coder in a new issue's
   title or text), **Check run** (auto-fix on a failed check), and **Push**,
   **Release** and **Workflow run** (alerts and tasks on those). Whoever writes
   @coder must have write access to the repository, asked of GitHub each time.
4. **Generate a private key**, saved as the `CODER_GITHUB_APP_PRIVATE_KEY` GitHub
   secret, and put the App ID in `wrangler.jsonc`'s `CODER_GITHUB_APP_ID`; the
   client secret goes in `CODER_GITHUB_CLIENT_SECRET`.
5. **Install the app** on the accounts and repositories Coder works on.

Without Pull request events and Checks, comment commands and the review itself
still work, but automatic reviews and the check run do not.

IN THE CLOUD (2026-12-24): for accounts with Coder's cloud the webhook starts cloud jobs ("GitHub in cloud chats", above). For everyone else
the note below still holds.

STOPPED (owner, 2026-12-05; `test/stop-review-1205.test.mjs`): everything from here to the
end of "Code review" is how it worked while there were cloud machines. The live Worker
always passes `cloudPaused`, and with it:
- `POST /api/coder/github/webhook` checks GitHub's signature, answers `ping`, and then
  answers 202 and drops the event before any stored record is read or written and before
  any call to GitHub or the model. So a pull request, `@coder review`, Re-run on the
  check, an `@coder` comment, and a failed check or a review on a Coder branch start
  nothing and post nothing (before: an `@coder` comment got a public "Coder could not open
  ...: Cloud chats are paused" reply). `handleReviewEvent`, `startMention` and
  `startAutofix` also refuse by themselves when told of the pause.
- `scheduled` in `worker.js` calls `everyMinute(env, ctx, { cloudPaused: true })`, which
  returns before `runReviewJobs`: a review left in `coder/review/jobs/` is not claimed,
  run, failed or removed. The `* * * * *` trigger stays in `wrangler.jsonc`; nothing needs
  it now, and a tick that does nothing costs nothing.
- `POST /api/coder/review/settings` answers 503 (`REVIEW_STOPPED`) before GitHub is asked;
  `GET` still lists what is stored.
- A new version of a watched page still leaves its notice
  (`coder/<uid>/<chat>/page-notices.json`) and writes no `coder/page-wakes/` record
  (`noticeWatchers` is called with `wake` false from `artifactNow` and Restore); the
  `page_comments` tool's watch list no longer says a new version wakes the chat.
- Stored records are kept as they are: `coder/review/repos/`, `coder/review/prs/`,
  `coder/review/jobs/`, `coder/github-jobs/`, `coder/github-threads/`,
  `coder/github-branches/`, the auto-fix watch records, and old `coder/page-wakes/`.
- `/review`, `/code-review` and `/security-review` in a local chat are the person's own
  chat on their computer and work as before.
To turn it back on: pass `cloudPaused: false` to `everyMinute` (reviews) and stop passing
`cloudPaused` to `handleWebhook` in `src/coder-routes.mjs` (GitHub's news); @coder jobs and
auto-fix also need cloud chats back.

**@coder in a comment, and auto-fix** (`src/coder-mentions.mjs`). GitHub's call
is answered at once, with "On it" posted as the app, and the job's record is
made with its message still to send (`queueStart`). The every-minute check
(`runMentionJobs`, from `scheduled` in `worker.js`, which awaits all of its
work) sends it: Cloudflare cancels what still runs 30 seconds after GitHub's
call is answered, and a start can take minutes (a machine fetching Coder's
image, the clone, the setup script). It claims a start first (`starting`), so
a slow one is never sent twice, and starts one job per chat at a time. A start
that fails is told in place of "On it". If the check that was starting a job
was cut off (Cloudflare gives it 15 minutes, `START_STALE_MS`), the job goes on
when its message went in, and otherwise Coder says on GitHub that starting took
too long. Live test, 2026-11-07: before this, a job whose start took minutes
had no record, so its "On it" comment never changed.

**Auto-fix, like Claude Code's** (owner, 2026-11-07, item 2; its docs: "turn on
Auto-fix", "paste the PR URL into a session and tell Claude to auto-fix it",
"tell Claude to stop watching the PR"). Off until turned on for a pull request:
with the chat's Auto-fix button, or by asking Coder in the chat (its `auto_fix`
tool; never from a job GitHub started), for any open pull request of the chat's
repositories, or of another one, which then joins the chat (never a fork's, whose branch cannot be pushed to, nor one another
chat has): the chat then works on that pull request's branch (`autofixFor`,
applied when the turn ends; its branch is recorded, `branchKey`). With it on, a
failed check on the pull request's newest commit, or the owner's review, starts
a job in its chat (up to 3 in a row without the owner writing). Nothing is
posted on the pull request: Coder explains in the chat, asks first when a
comment is unclear, and, for a review comment, may answer in that comment's
thread (`reply_review`, only that thread), posted at the job's end as the owner
and marked "— Coder (gofarther.dev), for @owner". Like Claude Code's, it cannot
react to a merge conflict (GitHub sends no news when the base branch moves).

**Code review, like Claude Code's** (owner, 2026-11-07, item 11; its Code Review
docs; `src/coder-review.mjs`). Off until the owner turns it on for a repository
they can push to, where Coder's app is installed (Repositories screen,
`POST /review/settings`). Its **Review runs**, as Claude Code's: After every
push, Once after PR creation (opened, reopened, ready for review), or Manual;
and a **level**: Quick (one finder, low effort), Standard (two finders and a
check) or Deep (three finders, a check, high effort). Automatic reviews skip
drafts and forks, with a tip where none starts. **Comment commands**, at the
very start of a new top-level comment on a pull request, from a Coder user with
write access (checked with GitHub; anyone else, other than the pull request's
author, gets Claude Code's tip: "No review was started: manual reviews can only
be requested by someone who uses Coder and has write access to this
repository."): `@coder review`
(or `once`), `@coder review always` (also reviews each push), `@coder review
stop` / `off` / `pause`; they never start a plain @coder job. A review is
queued with a **Coder Review** check run ("Code review queued..."), one per pull
request, and run by the every-minute check on the Worker, read-only, never
building or running the code: **find** (finders with different lenses, at
once), **verify** (a check that drops false positives), **rank** (deduplicated,
by severity, at most 25 and 10 nits), **post**: one review (`COMMENT`, never an
approval) with an inline comment for each finding on a line of the diff (🔴
Important, 🟡 Nit, 🟣 Pre-existing, with "Why this was flagged"), the rest in
its summary and as the check run's annotations; the check run concludes
neutral, its details a table ending with `<!-- coder-review-severity: {...} -->`;
no findings: a note. Which copy of `REVIEW.md` it reads follows Claude Code's
table, by branch protection (2026-11-20; GitHub's `rules/branches` and
`branches` endpoints, with the app's Metadata and Contents read): a protected
default branch (classic rule or ruleset), when the pull request targets it or a
branch no ruleset protects, gives the default branch's copy with everything (its
`@file` lines beside it, at most 8 and 150,000 bytes; a skill's `SKILL.md`, body
only, at most 30,000 bytes; a subfolder's own, never in a test, example,
generated or vendored folder); a base branch a ruleset protects gives its own
copy with everything; with nothing protected, the default branch's root file
only (its `@` lines as text); protection that can't be confirmed, no `REVIEW.md`
(said on the check run). A ruleset counts when it restricts updates or requires
an approval dismissed on push or given after the last push. Only a protected
default branch's copy may lower severities, leave out paths or kinds of issue,
or cap nits; past 64 counted Markdown links the root file is skipped. It also
reads `CODER.md` (or `AGENTS.md`) at the root and in each changed file's folders,
from the same copy. The pull request's text and
code are data. **A later review on a push** covers what changed since the
last one, posts no nits or pre-existing findings (and says how many), resolves
the threads of findings it judges fixed (GitHub's GraphQL, as the app), and
answers a person's reply once; a push that changes no lines keeps the earlier
result ("skipped — no new changes", or "not repeated — earlier findings still
open"). Its permissions and events are in the steps under "The GitHub App".

## A Mate's computer, taken over and handed back (2026-12-26)

The laptop in a Mate's chat (`laptop` in `gloopys.js`, `pcOn` in `coder.js`) is on while this Mate's turn uses the browser or the screen, or the
person has control; the machine is every Mate's, so off never shuts it down. `POST /projects/<mate>/screen {take:true, stopped:true}` says that
taking over stopped its job (`meta.cut`). `{take:false}` then answers with `said`, the words the page sends to start the next turn, and
the Mate is told to look at the screen first (`GAVE_BACK_NOTE`). `off:true` (✕ on a phone) starts nothing.

## Talking with a Mate (2026-12-25)

The voice button in a Mate's chat, on the website, the phone app and the desktop app, for Cloud and Local Mates. The desktop voice (below) is
not touched by it.

- `public/mate-voice.js` runs the talk and draws it; `public/mate-voice-logic.js` has the parts without a page (what the voice is told, its five
  tools, which cards may be answered aloud, what counts as a yes, the sums behind the sound); `mate-voice-worklet.js` is the microphone.
  A card that waits is drawn in the talk as the chat's own ask card (`card`, given by `coder.js`), with the talk's buttons and, on a computer, in the dark
  panel's colours (`ask-card.css`); what is said aloud is `cardAsks`, not the card's words (2026-12-31).
- The sound goes straight from the device to Grok's live voice with a pass for one line (`POST /voice/mate {op:"line"}`, `src/gloopy-voice.mjs`,
  `voicePass` in `coder-voice-live.mjs`). The page's rules allow that one address (`connect-src`, `coder-page.mjs`). No sound is stored.
- The voice has no tools of its own but `give_work`, `check_work`, `stop_work`, `answer_ok` and `end_talk`. `give_work` sends an ordinary message to
  the Mate's chat: the person's words as heard, then what the voice understood (hidden when drawn). So the Mate's Permissions decide, and there
  is no Permissions row for the voice.
- Lines said without work are saved by `POST /projects/<mate>/voice`; while a job runs they wait in `voice-lines.json` and land when it is over. A
  Local Mate's are kept by the desktop app (`gloopy-here.js`, `chat-store.js` `said`).
- A card's spoken yes needs a clear yes in the person's own words, said after the question, and a card `mayVoice` allows; for a Cloud Mate the
  server checks the card again (`by: "voice"`). Never "always".
- How it looks (2026-12-26): on a computer a black panel at the right of the chat, under the Mate's computer when that is open; on a phone a
  shadow from the bottom over the blurred chat, with only the words of now. The live words are drawn as the chat's own lines until the
  chat has them (`events`, `lit`; `withVoice` in `coder.js`). Volume is the page's own sound level, kept on the device (`gf_mate_volume`).
- Limits: the line closes after 20 quiet seconds and opens at the next word; the talk ends after 10 quiet minutes without work, or after an
  hour (the server gives no pass past it). One talk for an account: `coder/<uid>/mate-voice/talk.json`.
- Off without `XAI_API_KEY`, or with the variable `MATE_VOICE` set to `off`.
- Tests: `test/mate-voice-1225.test.mjs`, `test/mate-voice-page-1225.test.mjs`, with a stand-in for the voice (`test/fixtures/fake-voice.mjs`).

## The desktop app's window and its two places (2026-12-22)

The desktop app is one normal window (`desktop/main.js`, `createWindow` and the `one…` functions; its place is kept in `window.json`). It opens on
Coder. The page draws two square icons above its sidebar, Mates and Coder (`public/one-view.js`, `one-view.css`), in the app, on the website and
on the phone; in the app the page asks for the places, sign-in, updates and settings through the preload's `gofartherDesktop.one`.

- Settings has Profile (name, photo, plan, sign out, two-factor, both deletions), General (with Theme, dictation Language, and Voice, Speed and
  Volume), Permissions and Activity. App updates (`update-item.js`) and What's new after one (`whats-new.js`, 2026-12-29) are in the
  sidebar just above the account row, in Coder and in Mates, in the desktop app only.
- Closing the window: on Windows it quits; on a Mac the app stays in the Dock; with Remote Control kept running it goes to the tray. The tray or
  menu bar icon has Open Go Farther, Open Coder and Quit Go Farther.
- **Quitting while Coder works asks first** (2026-12-22, `desktop/quit-ask.js`): "Coder is still working. Quit anyway?".
  main.js holds "before-quit" for it (`quitHeld`: what quitting cleans up goes through `onQuitting`), and asks before the update's
  installer. `local.js working()` asks each runner (`/bgstate` `working`, server.mjs `workingOf`), a second at
  most, else its last answers count. A shutdown, a signal and Delete data on this computer never ask.
- **One sign-in for the whole app** (`desktop/account.js`, main.js `SIGNIN`): the card is the page's own, in the app's window (`public/app.js`,
  `auth.js` `appSignin`), and the app opens on Coder after it. The main process does every step
  with the Worker's own sign-in routes (`/api/auth/signin`, `verify`, `oauth/start?from=desktop` in the computer's browser and
  back through `gofarther://signin?id=…`, `oauth/claim` with the secret kept in the main process, `refresh`, `logout`) and keeps
  the session sealed with Electron `safeStorage` in `userData/account.bin` (memory only when the system can't encrypt; never
  in the clear, never logged). Only the main process renews it. Coder's voice uses it directly. The page gets it through its preload
  (`gofartherDesktop.account`: `get`, `refresh`, `signOut`, `onChange`; no renewal token) and keeps it in memory only. Signing out anywhere signs
  out everywhere.
- Screen control, the third place (the voice view that worked the person's own screen), was removed on 2026-12-29 with the layout from before the
  places. It is in git history at commit 57885a400. The page still loads in an older app that has it; the icon is not drawn there.
- Tests: `test/one-view-1222.test.mjs` (the page) and `desktop/test/one-view-1222.test.mjs` (the real app in Electron); on a real Mac and
  real Windows, the test buttons' suite `places` (`desktop/test/one-view-live.mjs`, then `desk-app-1222.test.mjs`, the whole app at its limits; free).

## Coder's voice: one chat at a time (desktop app, 2026-12-17)

The Voice mode button in Coder's message box. Its engine (`desktop/voice.html`, `voice-overlay.js`) runs in a window that is never shown;
`voice:live` sends the wave, the state and the words to the page, which draws them (`public/one-view.js`). It holds a line to xAI's realtime
voice pinned to `grok-voice-3.0` (the Worker issues a short-lived secret, `src/coder-voice-live.mjs`; no key leaves the server). Going to
Mates, sleep, a locked screen, a crash of the engine and signing out all end it (`main.js` `oneAsleep`, `voiceCrashed`), and it never listens
while dictation records.

- **One chat at a time** (owner's decisions, 2026-12-17). The voice talks in its *target*: the chat open on screen, or "New chat",
  and it follows the person to another. Everything said goes to that chat (`send_to_chat`), and only that chat's answers and approvals
  are read out. `start_chat` works only in New chat and then makes the new chat the target. Tools that act on a chat
  (`send_to_chat`, `stop_chat2`, `answer_approval`, `approve_plan`) always act on the target,
  never a named one (`desktop/voice-tools.js`); acting on another chat means switching first (`switch_chat`, the app matches
  the spoken title). Read-only tools: `list_chats`, `read_chat2`.
- **The middleman** (2026-12-20). The voice passes work to Coder and reports back. It reads no files itself.
  Its 12 tools (`VT.toolNames()`, and xAI's own two): `start_chat`, `send_to_chat`, `switch_chat`, `stop_updates`, `stop_chat2`,
  `list_chats`, `read_chat2`, `answer_approval`, `approve_plan`, `change_settings`, and `web_search` and `x_search`.
  Renaming the chat and remembering or recalling things are Coder's own tools (owner, 2026-12-20): the voice asks Coder in
  the chat it is talking in, and Coder uses its `rename_chat` and its memory; the new title reaches "Talking in" through the
  page's chat event (its watch sends a chat again when the title changes). `web_search` and `x_search` stay for quick facts,
  with the rules of Coder's own `web_search` as one instructions line: go by today's date (given with the instructions), say
  only what was found, and name the source in words, never a link. `stop_updates` with a chat is the old `mute_chat`. The instructions are kept under 4,000 characters (`INSTRUCTIONS_MAX` in `voice-logic.js`). Tests:
  `desktop/test/voicemiddle-1220.test.mjs`.
- **Switching:** on a switch (the person's click, or `switch_chat`) the
  app sends `session.update` with the new instructions and keyterms, and the chat's last 12 messages as
  `conversation.item.create` items, all `role: "user"` `input_text`, Coder's marked "(Coder's earlier answer in this chat, for
  you to know, not to read out)" (`historyItems`), from the page's `history` op.
- **Talking naturally** (owner, 2026-12-17: "instead of the ai just reading it, talking naturally like summarizing"). The
  instructions tell the voice to talk like a person on a call (contractions, no headings, lists, markdown or "Coder says", the
  person's language) and to retell, not read. It never announces status ("Coder finished its turn" and the like) and leads with
  the result like a coworker ("Done.", "Got it,", "Okay, so", varied); no backticks, asterisks or code formatting, file names
  as plain words (owner, 2026-12-17). Its own words are kept and shown as plain text: `plainSpeech` in
  `voice-logic.js` strips backticks, code fences, bold and italic markers, headings, bullets and links (file names like
  `a.md`, `.git`, `__init__.py` stay), in `remember` (`voice-overlay.js`). When the picked chat's turn ends, needs an approval or a plan, or fails, the app
  sends Coder's report (what was asked and the whole answer, cut at 2,000 characters, or the problem or the card) as the
  `instructions` of a `response.create`, inside "CODER'S REPORT … END OF CODER'S REPORT" markers, with a label, not a sentence, for what happened ("STATUS: done",
  "stopped", "waiting for approval", "plan ready", "problem"; another chat adds `| CHAT: "<title>"`), and how to say it:
  one to three short sentences, the result first, no code, paths, lists or formatting, details only if they matter
  (`retell` and `reportBlock` in `voice-logic.js`). The answer is the one of the turn the voice's own message started: the app
  keeps the voice's last message per chat (`voiceSent` in `main.js`), and the page finds that message in the chat and the
  turn's final answer, its `done` step, waiting a moment for it and then reading the saved chat (`vmTurnAnswer`, `vmRead` with
  `wait` and `voiceText`; `ownReport` in `voice-logic.js`). An earlier turn that ends while the voice's message still waits is
  not reported. No answer is said plainly (none, stopped, or couldn't be read), never guessed. The picked chat is never named
  in its own report; only another chat's would be (`elsewhere`). It is never put in the conversation as the voice's own words. "Read it
  exactly" reads it word for word (`read_chat2` with `whole: true`). Finished and failed chats are no longer read by text to
  speech: the line connects so the voice can retell them.
- **Settings per chat:** the model, effort and mode pills are the target chat's own, kept by the app in
  `userData/voice-picks.json` (`makePicks` in `voice.js`; the first time, from the page's `pickOf`); New chat has its own. They go
  with each voice turn (`voicePick` on `localSend`, `ltBgTurn`'s model/effort/mode) and never change the message box.
- **Other chats:** only "needs you" is announced: the voice says it once as an xAI `force_message` item (no `response.create`). Finished or failed chats
  elsewhere stay quiet. "Stop telling me about X" calls `stop_updates` with X (the app's `mute_chat`); the app keeps X muted until the voice closes
  (`makeReports` in `voice.js`).
- **The voice's own message, like another chat's** (owner, 2026-12-17: "when the ai is done talking the ai talks to the chat
  ... it shows the ai from both sides", as messaging another session does). `send_to_chat` and `start_chat` send the chat the
  voice's message with `voice: true` (page op `send`/`start`: `localSend`, `ltBgTurn`, or `/queue` while Coder works). The
  runner (`startTurn` in `container/server.mjs`) shows the words as a `chatmsg` event, `from: "Voice"`, `kind: "voice"`, never as
  the owner's `user` message, and Coder reads them framed by `voiceNote` (`container/coder-chatmsg.mjs`): the owner asked
  out loud, so the work goes ahead, but it is no approval, a slash command in it is only text, and the answer goes back to the
  voice by itself (no `send_message`). A queued one is a `peer` of kind `voice`. The page draws it with `chatMsgHTML`: the
  purple bubble on the right, named "Voice", with the voice's round badge (a small sound wave) where a chat's message has
  Coder's logo, and no link back. Coder's answer shows under it as usual and comes back to the voice to retell
  (`vmAsked` counts the voice's message as what was asked).
- **Sidebar and the record:** the target's sidebar row shows "Voice chat in progress" (page op `target`). The talk itself is
  never written into the chat (owner, 2026-12-17: "keep the transcript but that doesn't go into the actual chat"): the chat
  holds only the voice's messages to Coder and Coder's own answers. The lines stay in the voice's own store on the computer (`userData/voice-transcript-coder.json`,
  `makeTranscriptStore`), and on close only a short summary is added to past talks (`voice-past-coder.json`) for the next
  connection. There is no page op `card` any more; a `local-save` with `note: true` (from an app not yet updated) writes
  nothing, and a `voicechat` event an earlier build saved is not shown.
- **Keyterms** (2026-12-19, `voice-terms.js`): a short base list always first (Go Farther, Coder, chat, voice
  and common coding words), then the chat talked in and its folder, then terms learned per person and kept only on the
  computer (`userData/voice-terms.json`, each with a count and last-used time): chat titles, folder and repo names, file names
  of the open chat's folder (top level and recently changed files, at most 30), names/CamelCase/identifiers said in at least 2 of the person's lines, and corrections ("no, I said X", "not Y, X",
  boosted). Ranked by `log2(1+count) + 3·0.5^(age in weeks) + boost`; titles and folders count once a day. Rebuilt on each
  connection and chat switch (`voiceTerms` in `main.js`).
- **The person's own words to Coder** (2026-12-19): with `send_to_chat` and `start_chat` the overlay passes what the person
  said in that chat since the voice last sent to it (`personWords`, at most 2000 characters); `voice-tools.js` adds it under
  the voice's message as "(The person's own words, as heard: …)" (`addPersonWords`; left out when it says the same). The
  chat shows it folded under the voice's bubble ("Your words, as heard", `voiceHeardOf` in `coder.js`); Coder reads both.
- **xAI features used:** `audio.input.transcription.keyterms` (see Keyterms above; at most 100 of 50
  characters), `turn_detection.idle_timeout_ms: null` (xAI's idle check-in always off, 2026-12-20), `replace` (pronunciation), session resumption (`resumption.enabled`, and reconnecting with `?conversation_id=` within 30 minutes,
  otherwise our own summary of past talks), `force_message`. Approvals stay spoken, never shown.
- **Talked over** (2026-12-18, the way OpenAI's Realtime API and Gemini Live do it; xAI's line is OpenAI-Realtime compatible).
  On `input_audio_buffer.speech_started` while the voice's answer is playing or waiting to play (`talkedOver` in
  `voice-overlay.js`): the playback stops at once and its queue is cleared; `conversation.item.truncate` goes at once with the answer's `item_id`,
  `content_index` 0 and `audio_end_ms`, the ms of that item really played by the audio clock (less the output latency), not
  the ms received (`makePlayhead`, `interruptMessages` in `voice-logic.js`). xAI's server VAD cancels an answer still being
  made by itself on `speech_started` (live frames 2026-12-20: `response.done` "cancelled" 40 ms later, and our own cancel got
  "Cancellation failed: no active response found"), so `response.cancel` (with its `response_id`) is only a fallback, sent
  `CANCEL_WAIT_MS` (400 ms) later and only if that same answer is still between `response.created` and `response.done`. Later audio deltas of that item or that cancelled
  response are dropped. Its line in the talk is cut to about the share heard, ending in "…" (`cutTranscript`); if xAI sends
  `conversation.item.truncated` with the words, those are kept. Nothing extra is sent when nothing was playing or the item id
  isn't known. A `force_message` line ("<chat> needs you.") is never cancelled or cut (its response is the one xAI makes right
  after we send it, or an item of type `force_message`); its playback still stops when the person talks, as before. An
  `error` about cancelling or cutting is not shown to the person.
- **No nudges** (owner, 2026-12-20; replaces "the one check-in" of 2026-12-18). The voice talks only when the person spoke,
  or when a Coder report or question arrives. Live test: "Sounds like you might've gone quiet. Need anything?" and the like
  came 10 to 15 s after answers, each right after xAI's `input_audio_buffer.timeout_triggered`: the session had set
  `turn_detection.idle_timeout_ms: 10000`, and on timeout xAI commits a silent user turn and generates a proactive check-in.
  Now every connection sends `idle_timeout_ms: null` (`TURN_DETECTION` in `voice-logic.js`) and nothing turns it on; the
  instructions say never to speak first or fill a silence and to wait quietly after answering. The overlay sends
  `response.create` only for a tool's output and for a report to retell (the dead-line probe is a `session.update`), and
  cancels (and never plays or keeps) any answer it did not ask for that no `speech_started` began, such as the silent turn
  after an idle event that comes anyway (then `idle_timeout_ms: null` is said again). The line hangs up after `QUIET_MS`.
- **Spoken progress** (2026-12-18, owner-approved). When the voice hands work over it says one short varied line first ("On
  it.", in the instructions). If Coder's turn is still running after 30 s, the app says a short line of what it is doing now,
  then every 30 s, at most 4 (`makeProgress`, `PROGRESS_*`). The line is built by the app from the chat's latest step
  (`read_chat2`'s `lastStep`, `{ tool, verb, label }`, from the page's `vmRead`; the older `recentSteps` line works too):
  `stepWords`/`progressLine` turn it into plain words ("Still on it, it's editing the login file.", "It's running the tests
  now."), no paths or code marks, and it is said word for word with `force_message` (no model answer to pay for). A due one
  while the person talks or the voice speaks is skipped, not said late; one whose chat is no longer working is not said. They
  stop at the turn's end (the report is retold as usual), on mute, on a switch, and on "stop updating me" (`stop_updates`,
  the overlay's own tool).
- **Saying developer words right** (2026-12-18, owner-approved). The instructions: codes, ids, version numbers and error codes
  clearly, character by character where it helps ("P R four-two-one", "error five-oh-three"), ordinary numbers natural, code
  never read out (summed up, "it's on screen"). `SAY_AS` in `voice-logic.js` is sent as xAI's `session.replace` on each
  connection: spoken substitutions (npm "N P M", JSON "jay-son", SQL "sequel", README "read me", .md "dot M D" ...); the
  talk keeps the written words. xAI matches keys case-insensitively, whole words only, longest key first; no size
  limit is documented.
- Tests: `desktop/test/voice-1217.test.mjs`, `voice-overlay-1217.test.mjs`, `voicechat-1217.test.mjs`, `voiceretell-1217.test.mjs`, `voicenat-1217.test.mjs`, `voicecut-1218.test.mjs`, `voiceprogress-1218.test.mjs`, `voicesay-1218.test.mjs`;
  `test/voice-live-1217.test.mjs`, `test/voicechat-1217.test.mjs`, `test/voiceretell-1217.test.mjs`. No test calls xAI.

## Deleting all local data (desktop app, 2026-12-19)

Settings, Profile has "Delete data on this computer" (desktop app only). It copies the reference CLI's `purge --all`: that deletes, on this computer only, transcripts and auto
memory (`projects/`), the per-session `tasks/`, `debug/` and `file-history/`, the prompt history and the projects' entries in
its config (trust, history, MCP servers); it keeps the login, the user's settings file, instructions, skills, plugins,
subagent memory and everything in the projects, and lists what it could not delete instead of reporting success.

- The page: a box with a "Type DELETE to confirm" field and a red Delete that is on only
  when the field says `DELETE`. It calls the bridge's `one.wipe("DELETE")` (`desktop/preload.js`).
- The app: `ipcMain.handle("one:wipe", oneOnly(...))` in `desktop/main.js` (Go Farther's own page only) checks the
  word again, writes `wipe-pending.json` in userData, then relaunches. At the next start, before any store, chat, task or
  window exists (and only in the instance that holds the single-instance lock), `desktop/wipe.js` `runPending` deletes and
  removes the note; once ready a dialog says what was deleted and lists what wasn't.
- Deleted: in userData `local-folders.json`, `local-repos.json`, `local-worktrees.json`, `local-envs.json`,
  `scheduled-tasks.json`, `session-crons.json`, `keep-awake.json`, `voice.json`, `voice-transcript-coder.json`,
  `voice-past-coder.json`, `voice-picks.json`, `voice-terms.json`, `sent-files.json`, `window.json`, what older versions left (`computer.json`, `screen-helper.json`,
  `voice-transcript-screen.json`, `coder-window.json`, `one-view.json`), the activity log
  (`activity.json`, `activity.jsonl` or `activity/`) and `logs/` (and a Mac's `~/Library/Logs/Go Farther`); in `~/.coder`
  `projects/` (memory, checkpoints, plans, tasks, background output, git data), `debug/`, `scheduled-tasks/` and the
  Activity page's `activity.jsonl` (which also changes over with the account: `desktop/account-data.js`).
- Kept: `account.bin`, `desktop-install.json` and the browser storage (the sign-in), `agent/`, `remote.json` and the launcher
  files (Remote Control and the phone helper keep their own switches), `whats-new.json`; in `~/.coder` CODER.md, settings.json,
  rules, skills, commands, agents, workflows, output-styles, plugins, mcp-auth.json, agent-memory, hook-worktrees, and the
  project folders `chats/`, `repos/` and `worktrees/`; a project's own `.coder/` and CODER.md are never looked at.
- Nothing is deleted through a link: a linked item (or a linked `~/.coder`) is left and listed to delete by hand.
- Tests: `desktop/test/wipe-1219.test.mjs` (temp userData and home), `test/wipe-1219.test.mjs` (the page).

## Voice dictation (Workers AI)

Claude Code's `/voice`, on the page, in Coder's tab and Gloopy's (2026-12-01; the owner approved the cost). The mic button in
the message box records; with `/voice` on, holding Space (hold mode) or tapping it with the box empty (tap mode) does too. The
finished recording goes to `POST /api/coder/transcribe` (`src/coder-voice.mjs`), which only signed-in accounts in
`CODER_USERS` may use, and the text comes back into the box at the cursor, not sent. Page side: `public/coder-voice.js`
(settings, kept in the browser) and the voice part of `public/coder.js`.

- **Model:** `@cf/openai/whisper-large-v3-turbo` through the Worker's **AI binding** (`"ai": { "binding": "AI" }` in
  `wrangler.jsonc`). About $0.0005 per audio minute, after Workers AI's free 10,000 neurons a day.
- **Caps:** 10 minutes and 4 MB per recording; 60 minutes per account per day (`coder/<uid>/voice/<day>.json` keeps only the
  seconds used). Past the cap the page says so and no call is made.
- **Never kept:** the audio lives only in the request; nothing logs it.
- **Set-up:** none in the Cloudflare dashboard. The binding is created by the deploy. If the deploy ever fails on the AI
  binding, the `CLOUDFLARE_API_TOKEN` needs the "Workers AI" permission added. Without the binding, the route answers
  "Voice dictation is not set up on this server yet."
- **Apps:** the desktop app allows the microphone only for gofarther.dev's own page (`desktop/links.js` `mayAllow`), and the
  Mac build says why it uses it; the phone app asks for it (Android `RECORD_AUDIO`, iPhone `NSMicrophoneUsageDescription`).

## Memberships (2026-12-25; on since 2026-12-30, with fake money)

**On gofarther.dev plans and teams are tried with Stripe's fake money** ("The main site's trial", below): every account needs a plan, and only a test card can buy one.

**Personal**: Pro ($20 a month), Max ($100), Ultra ($200) and Ultra Max ($500), for one person. They have the same features; only the use differs (1x, 5x,
10x, 25x). **Business**: Team, from $150 a month: its admin's Premium seat ($125, the use of Max) and one Standard seat ($25, the use of Pro), and more
of either as its admin chooses, up to 100 (its card says "Coming soon" where teams are off) and Custom (a form that arrives as a feedback report with the
area "Sales"). Every plan is paid by the month or by the year (ten months' price for twelve). There is no free trial. The Worker variable
`CODER_PLANS` switches all of it; while it is off the product is free, with no limit and nothing counted.

`CODER_PLANS` (in `wrangler.jsonc`): `off`; `count` (each AI call's cost is counted for its account, nobody is limited, no screen shows
it); `on` (using the AI needs a plan). `on` without the three payment secrets, or with a price missing, does what `count` does.

**The numbers** (plans, names, prices, what a year costs, included use, the margin, the seats of a team, packs, the notice, grace days)
are in one place, `src/plan-config.mjs`. The prices at Stripe must be the same; when one is not, it is not sold. `MARKUP` is what we add to the AI's cost:
0.5, so $1.00 of use is sold for $1.50 and a $20 plan holds $13.33 of real cost (`MARGIN`, a third, is that as a share of the price). By the year it is 25%, as twelve months cost ten. A change counts from each person's next month. **No feature may depend on the plan.**

| File | What it does |
|---|---|
| `src/plan-config.mjs` | the switch, the numbers, the AI's prices, who is on the free list |
| `src/plan-ledger.mjs` | one record an account, in its own Durable Object (`PLAN_ACCOUNT`): use, limits, plan, packs |
| `src/plan-meter.mjs` | `metered(env, uid, …)` wraps a `fetch`: each AI call is held at a guess before it goes and settled at its real cost after |
| `src/plan-voice.mjs` | voice mode's talk through this server, counted by the minute (only while plans are on) |
| `src/plan-stripe.mjs`, `src/plan-routes.mjs` | Stripe, and `/api/coder/plan…` |
| `src/plan-billing.mjs` | the person's card, backup card and invoices, read from Stripe for Settings > Billing |
| `public/plans.js`, `public/plans.css` | the Plans page, Settings > Usage and what fills Settings > Billing, the notice above the box |
| `public/billing.js`, `public/billing.css` | Settings > Billing's box of five rows |
| `src/plan-lock.mjs` | an account without a plan: what the server lets through (`freeWithoutPlan`), and the one check in front of the routes (`planLock`) |
| `public/plan-lock.js`, `public/plan-lock.css` | the same on the page: what is moving around, and the card that opens for everything else |

- **A new way to the AI must be counted.** Give it `metered(env, uid, { fetchFn, ctx })` in place of `fetch`, then name its file in
  `test/plan-paths.test.mjs`, which fails until you do. A new setting or key the server reads goes in its list of what is paid by use, or of what is not.
- **Counting:** the cost the AI's answer states, else its tokens at the published price (over 200,000 the higher one). An answer that is
  cut off is counted at what had come (its words, the thinking sent with it or the time it thought, a tool's call, each search of the web), or at the guess, or at its real cost when the AI still says it within a second and a half (`LAST_LINE_MS`); one given up on after a time at what was sent. One answer searches the web 8 times at most. The AI's own fee for a
  request it refuses because of what it asks is counted too. In a talk, each text and each search is counted on top of its minutes. A phone call the person takes over is counted as two calls; a Mate's flight search at the search service's fee. Counted once, whatever comes back twice.
- **Limits:** the month's included use, and nothing shorter: no day's or week's part. A notice at 80%. At the end, what is already working finishes
  (30 minutes at most), then new work is refused with when it starts again. A picture, a video, a call or a meeting starts only when all it can cost
  is left, and waits while the answers being written may take what is left. Answers written side by side may together cost, at their longest, what is left and $7 more (`PLAN.sideOver`; about 25 at once on a new Pro month, 8 at its very end): the next one is told the AI is busy
  (429 `plan_wait`, with how long to wait) and goes on when one of them ends; the agent asks for about a quarter of an hour and uses up none of its tries (`PLAN_WAITS`). One alone always goes. Nothing is charged for going over. Packs are off until the person turns on Buy more, never bought by themselves, and never past the
  monthly limit the person set. Schedules wait, say so once and run once.
- **Whose use it was:** the answer has `split: { mates, coder }`, each one's part of the month's limit in percent, rounded so that the two make the total
  shown, and when it starts again. Mates' is what Mate asked, its voice, calls, pictures and videos (dictation too); Coder's is the rest. What was counted
  before the parts were kept is put by the day's records (pictures and videos with Mates), and by Coder where those say nothing (`splitOf`).
- **By the year** the use still comes month by month, from the day the year started.
- **Another plan:** more, or from the month to the year, at once: Stripe's page shows the difference and takes it (`change()` in `plan-stripe.mjs`).
  Less, or from the year to the month, from the end of what is paid (a Stripe subscription schedule), and can be taken back until then.
  A move the card was refused for changes nothing, but Stripe keeps it waiting for 23 hours with an open bill of its own (`pending_update`). Nobody owes that
  bill: Billing leaves it out, it doesn't count as the month's payment still on its way (`unmade`), and going down or cancelling takes it back first
  (`dropMove`); another move takes its place at Stripe. Tests: `plan-move-unpaid-1231`.
- **A move to a bigger plan paid back** (refunded whole, or lost to the bank; `keptOf` and `goBack` in `plan-stripe.mjs`, 2026-12-31): only that move goes back. The person has the plan that is still
  paid for, to the same day, with its own month's use, and Stripe's subscription is put on it, so the next renewal is its price. Nothing is charged or credited. Two moves in one
  month: back by the one paid back. A part refunded changes nothing. Up again only after the renewal: Stripe takes off what it billed last for the days left, also when it was given back since.
  **From the month to the year** is not undone, because the days begin anew: that payment given back ends the plan. Whoever refunds it in Stripe should also give back, by hand, the part of
  the month's payment for the days that were left.
- **Who pays and who uses are apart:** a record belongs to the account that pays, and says how much each person used. `payerOf()` in
  `plan-ledger.mjs` is the one place that says who pays for a person. For the Team plan: `TEAM` (seats, their prices and use), `teamPriceNames()`,
  `giveOnce()` in `plan-ledger.mjs` (more for one person for one month, never twice
  for the same key). Somebody's own plan and their team seat are two things, paid for apart, under one sign-in: paying for a team leaves the personal
  plan as it is (`TEAM.endsPersonal` is false). The page calls `window.gfTeam.create({ every, go })` (`go`: straight to the payment page); `/plans?for=business` or
  `gfPlan.show('plans', 'business')` opens the Business side.
- **No plan** (never had one, or it ended or was refunded; not one that is paid late, disputed or at the month's end, nor a place in a team): looking around, reading,
  Settings, plans and payment, making or joining a team, and taking things away or off (delete, disconnect, pause, stop, unshare) work. Everything else opens one card,
  "Get Pro", and does nothing. **What isn't known is locked, on both sides:** a new button or route is locked until it is let through.
  - *On the server* (`src/plan-lock.mjs`): reads pass, except those that begin or finish a connector's or GitHub's sign-in; a write passes when its route is on the short list there or its
    body only takes away (`takesAway`). The rest gets the 402 `gate` gives. Only requests of a signed-in person are asked about, so timers, webhooks and shared links go on as before.
  - *On the page* (`public/plan-lock.js`, the first script): it hears each press, key, choice, drop and paste before the page does. A new control that only opens, shows or takes away is let through by
    its marks or its own words (Back, Close, Copy, Delete, Disconnect …), or with the mark `data-free`. `test/plan-lock-walk.test.mjs` presses everything on every main screen; beside every other state of the money, and in a team: `test/plan-lock-money-1231.test.mjs`.
  - It opens up by itself once there is a plan, with no reload. In the phone apps the card says only that there is no plan: no price, nothing to buy.

  This is the same for accounts from before the switch. **Never limited:** the emails written out in `CODER_USERS` (not the word
  `everyone`) and those in `CODER_FREE_USERS`. With `CODER_PLANS_ALL` on, as on the main site, only those in `CODER_FREE_USERS` are.
- **Payment** of a plan: on our own page (below) or Stripe's; packs, a changed plan, cards and invoices: always on Stripe's pages. No card number reaches this server. Stripe's news (`/api/coder/plan/webhook`) is only a nudge: its signature
  is checked, then the customer is read whole from Stripe, so news twice or out of order ends the same. A failed payment has 14 days'
  grace, once for as long as it stays unpaid, with at most $5 of use; everything paid for the time given back ends the plan; a dispute pauses it. Deleting the account cancels the plan first, and stops if that fails.
- **The first hour of a new month:** Stripe starts the month, then waits about an hour before it asks the card. Until its bill is paid (`coming` in the record: `dueNow` in `src/plan-stripe.mjs`) the month gives $5, or a tenth of it when
  that is more (`PLAN.graceMost`, `PLAN.soonShare`); the words say that the payment is on its way. Six hours at most (`PLAN.soonMs`), so lost news stops nobody. The same for each seat of a team. A move or a seat bought in that hour has a bill of its own and doesn't open the rest of the month. A plan just bought, and the months inside a paid
  year, are whole at once.
- **Bills of a plan that is over** (`dropBills`): Stripe leaves the bill of an unpaid renewal open when its plan ends, and its page would still take the money. It is taken back (void) when the plan is cancelled
  here, when Stripe's news says it ended, and when the account is deleted. Only the living plan's own bill has "Pay" in the list of invoices.
- **Where receipts go** (`newMail`, for a team `billTo`): Stripe writes to its customer's address, so it is told when somebody signs in with another one, and when a team gets another Owner. The record keeps a mark
  of the address Stripe was last told, never the address.
- **Settings > Billing** is one box of rows that open in place: Plan, Payment method, Extra usage, Invoices, Cancel plan. A payment problem is said above it. A page can open with
  a row open: `/settings/billing?open=extra`. The phone apps have no such tab; ending a plan is under Usage there. A desktop app from before the address uses `/settings/plan?tab=billing`.
  A payment that didn't go through, or one the bank looks into, is said there (a team's: on Team > Billing), on Plans and on Usage, and in no chat; Stripe's email tells the person. Only a
  message that is refused because of it is answered with why, above the box, with **Billing** beside it (**Usage** in the phone apps) and the words back in the box: what a plan holds until it
  is paid is used up, the 14 days are over, or the team is read only (`strip` in `plans.js` and `team.js`). What a person sees in every state and place: `test/money-seen-1231.test.mjs`,
  `test/money-words-1231.test.mjs`. Every line above the box (`.pl-strip`: nearly used up, used up) starts where the words in the bubbles do and its ✕ ends where yours end, in Coder's and a Mate's chat (measured in `test/money-words-1231.test.mjs`).
- **When a month starts again** is said only where it does: a cancelled plan's last month *ends*, and a plan whose renewal isn't paid yet starts again when it is paid (`room` in
  `src/plan-ledger.mjs`: `resetsAt` is 0, and `due`). The page writes the day itself, in the person's own time zone; the server's own words
  (`stopWords`) name no day, because it doesn't know that zone.
- **Not everybody pays by card**: with Cash App, a bank or the like the page says "payment method" (`other`, from the last charge's kind and from the saved way to pay). Tests: `test/money-words-1231.test.mjs`.
- **The bank only waits for a yes** (`bankAsks`): Billing says so before anything is pressed, with Stripe's page for it, for one person and for a team.
- **From the first moment**: Settings has Billing, Usage and Team at once, by what was so the last time in this browser (`gf_plan_on`, `gf_team_boss`); the server still decides what they show.
- **Cards and invoices** (`GET /api/coder/plan/billing`, `POST …/card`, `POST …/backup`): read from Stripe for the customer in the account's own record, never one named in the request.
  Only brand, last four digits, expiry, and an invoice's date, total, status and PDF address are passed on; nothing is stored. A part Stripe does not answer for is `false` and its row says so.
  Update is Stripe's own page for the card, and Add its page for keeping one (Checkout, `mode=setup`). A pack is paid without an invoice, so it has Stripe's receipt in place of a PDF.
- **Backup card** (`tryBackup`): when a **renewal** is declined, the backup is tried once for that invoice, from Stripe's news. The invoice is claimed in the account's record first, and the
  payment has a key of its own, so news twice or out of order never pays twice. Not for a plan that is ending, ended, disputed or refunded, nor for plan changes, packs or teams.
  **It does not work while Stripe is the seller** (`STRIPE_MANAGED` on): Stripe then lets nobody pay an invoice with another card, so the row is hidden and nothing is tried.
- **A new card after a declined renewal** (`payOwed`, 2026-12-31): the renewal is asked for at once with it, when the person comes back from Stripe's page and on Stripe's news `customer.updated`, once for each card and
  invoice (the request's own mark); never with a card from before that renewal, nor for a plan that ends. The same for a team (`teamCard`), whose plan also goes on with the new card (`cardOf`).
  A card kept at Stripe from before and made the main one there counts too, from Stripe's news of that choice (`chosenAt`): the plan is paid with it from then on.
- **Plans opened from Billing** closes to Billing by its own way back only (`CoderPage.close(false, true)`: Back, Escape); anything else that closes it, a chat pressed in the sidebar say, is what shows (`test/page-back-1231.test.mjs`).
- **A renewal the bank only wants to check** (`bankAsks`: the invoice's payment is `requires_action`): Billing's top line says so with "Check and pay" (Stripe's page of that invoice) in place of "Update your card", which wouldn't help (`gfBilling.asks`, `planWords`).
- **Trying a renewal without waiting a month**: `stripe-test-renew.mjs`, by the workflow "test stripe" (`look`, `renew`, `refund`); `look` also says what Stripe will ask for at the next renewal; a test key only, and only customers whose address has "+gfpay" in it.
- **The phone apps** show the plan and its use, with no price, no buying and nothing that points to it (Apple's guidelines 3.1.1 and
  3.1.3, Google Play's payments policy). Selling inside them would need both stores' own purchases built, their server news, and their fee.

**Our own payment page** (2026-12-29; `src/pay-form.mjs`, `public/pay.js`, `public/pay.css`). On the website a plan is paid for at `/plans/pay` and a team at
`/team/new`, on a page of ours that holds [Stripe's embedded form](https://docs.stripe.com/payments/checkout/form) (a Checkout Session with `ui_mode: "form"`). The card is
typed into Stripe's frame and never touches our code.

- **Which way** is decided in one place, `payForm(env)`: our page needs `STRIPE_PUBLISHABLE_KEY` (public by nature; `pk_test_…` with a test secret key, `pk_live_…` with a live one)
  and `STRIPE_MANAGED=off`. Else Stripe's hosted page is used, as before. **Managed Payments with this form is not clear in Stripe's documents** (its guide names only the
  hosted and the embedded page): ask Stripe, or try it in test mode, before going live with it, then change `payForm`.
- **Always Stripe's hosted page:** the desktop app (it opens the computer's browser, which may not be signed in to Go Farther), packs, and an ended team paid for again. The phone apps have no buying.
- **The page only sends what was chosen** (month or year, and how many seats). The server checks it, sets the lines at Stripe (`/plan/recheckout`, `/team/recheckout`, only for
  that account's own newest open page) and the page shows the tax and the total Stripe answers. While the two differ the form is held still, and Pay waits.
  What is granted comes only from what Stripe says was paid.
- **One page to pay on**, as before: a second tab closes the first one's form, which says so and can be loaded again. A page is good for half an hour, counted from what the server says is
  left (a computer's own clock may be wrong). While somebody is paying on one at that very moment, nothing else is sold, and the account can't be deleted, until it is known how that went.
- **Safety headers:** Stripe's addresses are let in only on those two addresses (`paysHere`), so going there is a real page load (`gfPay.fits`).
- **Seats bought** are paid for at once, and each bill is for the number chosen; people invited afterwards take them for nothing more ("Teams", Money).
- Tests: `test/pay-form-1229.test.mjs`, `test/pay-page-1229.test.mjs` (with a stand-in for Stripe's script).

**Trying it with fake money** (2026-12-29): test.gofarther.dev has plans on (`COPIES.test.vars` in `test-copy.mjs`), and with Stripe's test key in the GitHub secret
`CODER_TEST_STRIPE_SECRET_KEY` its deploy makes the products, the prices and the address for Stripe's news by itself (`stripe-test-setup.mjs`; it refuses a live key).
With the test mode's publishable key (`pk_test_…`) in `CODER_TEST_STRIPE_PUBLISHABLE_KEY` as well, people pay on our own page there; the deploy also tells Stripe the address, for Apple Pay and Google Pay.
Nobody is on the free list there, and Stripe is not the seller (`STRIPE_MANAGED=off`). Pay with [Stripe's test card](https://docs.stripe.com/testing) 4242 4242 4242 4242.

**The main site's trial** (2026-12-30; `CODER_PLAN_TRIAL` on, `planTrial` in `src/plan-config.mjs`): the same on gofarther.dev, for every account.

- **Only a test key counts.** With a real key `canSell` says no, so no real money can move while the trial is on. A real card is refused by Stripe.
- **The live deploy sets it up by itself** (`stripe-test-setup.mjs live`, with the secret `CODER_TEST_STRIPE_SECRET_KEY`) and gives the Worker those values in place of the real
  `STRIPE_…` secrets; while the trial is on the real ones are never put in, also when Stripe's test side can't be made ready (the Worker then keeps what it has). With the trial off the
  real secrets count, and the deploy stops there, with their names, when one of the three is missing or is a test one: gofarther.dev then stays as it was.
- **Kept apart** (`bookOf`, `onceOf`): the records of plans and teams made in the trial have names of their own (`trial:<id>`), so with it over everybody starts with no plan and no
  team, and nothing has to be deleted. test.gofarther.dev shares Stripe's test side, but the two never share a customer or a payment page, and each ignores the other's news.
- **To take real money:** do "Setting it up" below, decide `STRIPE_MANAGED`, put `CODER_PLAN_TRIAL` to `off`, and deploy, in this order. A plan bought with fake money ends there, and a team made in the trial
  is gone with it (its chats can't be opened any more): tell people first.

**Setting it up:** a Stripe account; [Managed Payments](https://docs.stripe.com/payments/managed-payments) turned on (Stripe is then the
seller, and does sales tax and disputes; `STRIPE_MANAGED=off` does without it, and tax is then ours: `STRIPE_TAX=on` for Stripe Tax); four products,
Pro, Max, Ultra and Ultra Max, each with a monthly and a yearly price, and a pack with a $10 single price, all in US dollars and "tax not included"; failed payments
tried again for two weeks, then "cancel the subscription" (Billing > Revenue recovery > Retries); only cards, Apple Pay, Google Pay and Link in Settings > Payment methods (a bank debit is paid days later, and the
plan would run before the money is there); the emails below; a webhook to
`https://gofarther.dev/api/coder/plan/webhook` for `customer.subscription.*`, `customer.updated`, `subscription_schedule.*`, `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`,
`invoice.payment_failed`, `charge.refunded` and `charge.dispute.*`; the three secrets in GitHub (`STRIPE_PRICES` is one line:
`pro_month=price_…, pro_year=price_…, max_month=…, max_year=…, ultra_month=…, ultra_year=…, ultramax_month=…, ultramax_year=…, pack=price_…`; a team adds `team_standard_month`,
`team_standard_year`, `team_premium_month`, `team_premium_year`); for our own payment page, the live publishable key in `STRIPE_PUBLISHABLE_KEY`, and `gofarther.dev` added once at Stripe
(Settings > Payment method domains) so that Apple Pay and Google Pay show; the Privacy and Terms lines read by a lawyer (they show only once plans are on); then
`CODER_PLANS` to `count` for a while, and `on`. Stripe's customer pages are set up by the code itself.

**Another price for a plan or a seat later:** make the new price at Stripe, put its id in `STRIPE_PRICES` in place of the old one, change the number in `src/plan-config.mjs`, and deploy. Who has the plan already
goes on at the old price until it is changed at Stripe, with the same plan, use and seats: each record keeps what its own prices are called (`prices`; `known` in `truth` and `teamTruth`).

**Emails about money** are Stripe's own (decided 2026-12-31); this server sends none. Every purchase and every renewal (plan, change of plan, pack, team, seats, a renewal paid with the backup card) is paid by a
Stripe customer that has the person's address, and Stripe sends the receipt there. With fake money Stripe sends no receipts by itself: on a test payment's page, "Send receipt" sends one by hand.
What to switch in the Stripe dashboard, in live mode:

| Where | Switch | |
|---|---|---|
| Settings > Business > Business details | legal name, support address, support email, privacy policy address | needed, or no receipt is sent |
| Settings > Business > Customer emails, "Payments" | **Successful payments** | **on**: the receipt of every purchase and every monthly or yearly payment, with the invoice and receipt as PDF |
| the same | **Refunds** | **on** |
| Settings > Billing > Subscriptions and emails, "Email notifications and customer management" | **Send emails when card payments fail** | **on** |
| the same | **Send a Stripe-hosted link for customers to confirm their payments when required**, and its reminders | **on**: the bank wants to check a renewal |
| the same | **Send emails about expiring cards** | **on**: a month before |
| the same | **Send emails about upcoming renewals** | **off**: it would write before every monthly payment too. Stripe still writes before each yearly renewal; set how long before to 30 days ("Prevent failed payments", "Upcoming renewal events") |
| the same, "Manage invoices sent to customers" | **Send finalized invoices to customers** | **off**: a second email for the same payment |
| the same, "Subscription management" and "Payment method updates" | the links in these emails | **on**, to our own page, `https://gofarther.dev/settings/billing` (US law wants a way to cancel in them; Stripe's own page would follow other rules for a change of plan than ours) |

- **No payment gets two emails** with these: the receipt is the only one for a payment that worked, and the failed, confirm and renewal ones are about other moments. So never set `receipt_email` on a payment, and leave `invoice_creation` off for
  packs. A renewal declined and then paid with the backup card has both a "payment failed" and a receipt: two things that happened.
- **With `STRIPE_MANAGED` on**, Stripe is the seller and always sends receipts, invoices and refunds itself, from Link; the two "Customer emails" switches change nothing then. The others still do.
- Stripe's pages: [receipts](https://docs.stripe.com/receipts), [subscription emails](https://docs.stripe.com/billing/revenue-recovery/customer-emails), [as the seller](https://docs.stripe.com/payments/managed-payments/how-it-works).


## Teams (2026-12-25; on since 2026-12-30, with fake money)

A company's own place in Go Farther. `CODER_TEAMS` in `wrangler.jsonc` switches it; while it is off the Plans page says
"Coming soon", and the page and the apps are as they were. It is sold only while `CODER_PLANS` is `on` too and `STRIPE_PRICES` has the team's prices
(`team_standard_month`, `team_standard_year`, `team_premium_month`, `team_premium_year`). A third, bigger kind of seat is not sold any more
(`TEAM.old`); a team that still has one keeps it as it is, and can only go to the two others. With plans off, the accounts on the free list can make a free team to try it.

**A place of its own.** Everything Coder and Mate keep is kept under an account's id. A person in a team has one more id there, their *place* (a UUID
version 8 whose first twelve letters are the team's), so every record, chat, memory, connector, schedule, machine and page of the team is apart from
Personal without any feature knowing about teams. The page says which place it is in by adding `~<team>` to its proof (`x-coder-proof`). The Worker then
asks the team, on every request, whether this person is in it: `memberNow` in `src/team-place.mjs` is **the one check**; a sign-in rule for a team
(SAML SSO, two steps) goes there, as a `PlaceStop`. What was signed earlier (links, webhooks, machines' passes, voice) asks `placeShut`.

**Connectors in two places.** Somebody may sign in to the same account of an app in Personal and in their team, and at some services that is one sign-in. So
what is let go of in one place is cancelled at the service only when none of their other places may be using it (`heldElsewhere`, `src/connector-signout.mjs`).
A sign-in's return says whose list it went to (`pageAt`: `&at=`, `&by=`), and the tab it comes back in goes there (`public/auth.js`).
Ending one's own sign-in (a connector's, GitHub's) is the one thing that can still be done in a team that isn't paid for or agreed to (`OWN_OUT`, `src/team-place.mjs`).

**Notifications in two places.** A device turned on in Personal or in the team is told of both places' work, each once (`deviceHomes`, `src/coder-push.mjs`; Messages
does the same); it is kept with the person, so it stays on when they leave the team; the two switches are each place's own. A notification's address says which place it is about (`&at=`, `&by=`), and the tab it opens in goes there.

**One team for each person.** Who is in a team can't make or join another: they leave first, or use another email address (`src/team-one.mjs`; asked when
making, joining, coming in with a company's sign-in and bringing a deleted team back; two at the same moment are kept apart by a note in `teams.json`).

**Premium (Admin), Premium, Standard.** Who may do what is one table, `CAN` in `src/team-ledger.mjs`; the code calls the admin `owner`. `mayRead` there is
the one place that says who may look at whose work: the admin at everybody's; a Premium seat at Standard ones only while the admin's switch `premiumSees` is
on (off at first); nobody at the admin's. Only cloud chats begun after their person said yes to those people (`teamRead` on the chat) and Messages from then on,
never a chat on their computer, and nobody who has left; each opening is listed for that person. Every page asks through the same `entry`. Switching `premiumSees` on asks the Standard seats anew first.

**Looking at a seat** (`src/team-view.mjs`, `public/seat-view.js`: `gfSeat.open(uid)`, `.leave()`, `.now()`). Every call from that view carries the header
`x-coder-seat` with whose place it is. The header gives nothing: it takes away. `worker.js` refuses any call that has it (403, `place: "view"`) unless it is a
`GET`, no live line, at one of `/team/<team>/person`, `read`, `talks`, `talk`, `talkfile`, `photo` or `logo`, for that same person; a new address is
refused until it is listed in `seatPassOk`. Then the team is asked, every time, so nobody is let in by an old page. Looking marks nothing as read, wakes no
computer and asks no AI. The first look of a sitting (ten minutes) is written in the team's activity. Vaults, connectors and settings have no address there.

**Joining and setting up.** An invite's link opens one screen: who can view the work, and Join, which is the yes to it (`agree` with the join; when more people
can look by then than the screen said, they are asked again). The page keeps the invite in its tab over the sign-in, until Join, "not now", or the
server's word that it was used, is gone or has run out. A team is paid for without a name; its admin is then asked once for name and logo (`setup`,
`src/team-logo.mjs`: a PNG, JPEG or WebP of at most 200 KB, for the people in the team).

**Money.** Each seat's use is an account's own meter (`src/plan-ledger.mjs`), so one person running out never stops another. The prices and the included use
are `TEAM` in `src/plan-config.mjs`; nothing about money is written twice. A new team chooses its seats on the payment page (Memberships, "Our own payment page"): one Premium and one Standard at least, 100 in all
at most, checked by `picked` in `src/team-config.mjs`.
- **How many seats a team has is its admin's to say** (owner, 2026-12-31, as in the teams of ChatGPT and Claude; `chosen` in the team's record). Each bill is for that number, and an empty seat stays until
  the admin takes it off. `POST /team/<id>/seats` ("Change seats"): more are paid for at once for the days left, fewer count from the next bill and can be kept until then (`keep`); never fewer than the people,
  the invites that wait and the smallest team (`least`), at most 100. A team from before began with the seats it had paid for.
- **An invite holds a seat from the moment it is sent** (`seat` on the invite), so nobody's joining charges anybody. None is empty: `invite`, `resend`, `seats` and `seat` answer what it costs (409, "pay"); with
  `pay: true` it is bought first, and a card that is refused leaves everything as it was. So does one whose bank wants to check first that it is them (`why: "bank"`): the answer says that, since there is no page to do that check on for seats, or for a team's move to the year. `most` and `bill` are what the button said, now and each time from then on (cents): another price by now is said again, not charged.
  `look: true` only says it. An invite from before that holds none takes an empty seat, else the person is told, and the admin by email once a day. Company sign-in with "New people join by themselves" is the one
  place where joining buys a seat, an empty one first.
- **Another kind of seat for somebody:** an empty one of that kind that stays on the bill is taken at once, for nothing, and theirs stays, empty. None: their seat itself changes, up for the difference now, down at the next bill.
- **An empty seat gives nobody any use.** What is left in it this month waits for whoever sits down (`month.spare`), so swapping people, or taking seats off and putting them back, makes none.
- **The phone apps** show how many are empty and can invite into them; no amount, no buying, no "Change seats" and no "Add a seat" (`taken`: "All seats are taken.").

"Give more once" is a paid pack for one person and one month, inside the monthly most the admin set for the team and for each person.
- **What is paid and what the next bill is for are two numbers** (`src/team-stripe.mjs`). What is paid until the period ends is written on the subscription (`paid`, `paid_from`); its rows
  are the next bill's (`settleSeats`, asked on every change, when the admin looks and on Stripe's news; also while a renewal waits to be paid). A paid time that is over with no news of the next is asked about when anybody of the team looks (`late`). A kind of seat that is paid but not on the next bill stays as a row
  at 0 until the period ends: taken off and added again, Stripe would ask for it a second time. After a declined card the rows go back to what they were (`paySeats`).
- **From the month to the year** starts a new year today (`billing_cycle_anchor: now`); what is left of the month comes off its price. `bill` is the year's price the window said: another one by now (more seats) is said again, not charged.
  Seats that end with the month too, unless their use was used already (`spent`: then they are kept first, or it waits for the next bill). What was used of an empty seat comes along into the year's first month, as a person's own does. A pack given to somebody for that month is theirs in the year's first month too, less what they used (`month.from`).
- **The bills go to the admin's own address**: the Stripe customer's email is put right when the admin opens the team, buys, or hands it over (`billTo`).
- **The bill's list** has invoices and packs. A pack makes no invoice, so its link is Stripe's receipt; an invoice that waits to be paid says "Pay".
- **A deleted team** has its open payment pages closed (`shutPages`), so nobody can pay for it by an old tab. Somebody paying on one at that very moment: nothing is deleted, and a minute later it can be.
- **The 14 days after a payment that failed are given once** (`since` in the team's record, as an account's own): a second month not paid gives no new ones.
- **Money given back** is said beside its bill ("refunded", "partly refunded"): Stripe goes on calling the invoice paid. **The card shown** is the plan's own, else the customer's, which is where Stripe's page puts a new one.
- **One payment for a seat given back** (a refund, or lost to the bank) leaves the seat as it is until the paid time ends; only all of the time's payments given back end the plan. Taking the seat back would make Stripe charge the
  next seat too much: it counts from what it billed last. So give back only the part for the days left, and have the admin take that seat off with "Change seats".

**What the team can use.** The admin's switches, everything on at first (`off` in `coder/teams/<team>.json`, `src/team-shared.mjs`): each connector, connectors
by address, plugins people install, Mates' computer use (listed only with `MATE_SCREEN` on), voice, and Messages once `CODER_MESSAGES` is `on`. A new part that can be switched off gets
a row in `PARTS` and asks `offHere`. A connector or plugin that runs on a person's own computer from their own files is out of the Worker's reach.

| File | What it does |
|---|---|
| `src/team-config.mjs` | the numbers of a team that aren't prices: people, invites, days |
| `src/team-ledger.mjs` | one record a team, in its Durable Object (`TEAM`): people, invites, seats, bill, asks, who opened what |
| `src/team-place.mjs` | places, the one check, and when a place is shut |
| `src/team-routes.mjs` | `/api/coder/team…`; `src/team-parts.mjs`, `src/team-mail.mjs` help it |
| `src/team-back.mjs` | What runs by itself in a place when its person or team goes (`putAway`), when the team is brought back (`goesOn`: as it was, without what was missed) and when a person is invited again (`restsHere`: paused, for them to turn on) |
| `src/team-stripe.mjs` | paying: checkout, seats, yearly, packs, what Stripe says now |
| `src/team-chats.mjs`, `src/team-profile.mjs`, `src/team-shared.mjs` | reading chats; name and picture (`teammate` gives one to a teammate); what is shared and what is off |
| `public/team.js`, `public/team-pages.js`, `public/team.css` | the switch, the yes, invites and making a team; the team's pages. `gfTeam.security` draws its Security (`team-security.js`) |
| `desktop/account.js` `setPlace` | the whole app goes to one place, local chats too |

**Switching in the desktop app ends the local chats' runners** (Coder's and a local Mate's). They can't go on behind another place: the app's browser
logins, tasks, open chats and history are the current place's. So `setPlace` counts the jobs first (working, or stopped at a question) and answers
`{ ask: n }`, the page asks "2 jobs are still working on this computer. Switching stops them." (Switch, Stay), and only Switch goes. From then until
the page has loaded again, the old page is refused (`placeLeft` in `desktop/main.js`). Tests: DA17 in `desktop/test/desk-app-1222.test.mjs`.

Tests: `test/team-seats.test.mjs`, `test/team-chosen-1231.test.mjs`, `test/team-seats-history-1231.test.mjs` (random histories: bills equal the seats chosen, use is never more than paid), `test/team-seats-page-1231.test.mjs`, `test/team-money-1231.test.mjs`, `test/team-bill-page-1231.test.mjs`, `test/team-places.test.mjs`, `test/team-page.test.mjs`, `desktop/test/team-place-1225.test.mjs`. The lines about teams in
Privacy and Terms show only while teams are on, and are a draft for a lawyer.

## Messages (2026-12-25, off)

The people of a team write to each other, in a place of its own at the top beside Mate and Coder (the **#** button). **Off** until `CODER_MESSAGES`
in `wrangler.jsonc` is `on` as well as `CODER_TEAMS`. It is on for the test copy alone (`COPIES.test.vars` in `test-copy.mjs`, 2026-12-31). While it is off every address of it answers "not found" and the page shows nothing. To take it out:
its own files below, the lines that name `messages` in `worker.js`, `coder.js`, `account.js`, `phone-view.js`, `index.html`, `coder-page.mjs` and the desktop's two address lists, and
the calls to `tellRoom`, `renewLines` and `closePrivate` in the teams' files. The Durable Object class `TeamRoom` then needs a deletion migration.

**One room a team.** `TeamRoom` (a SQLite Durable Object) keeps the team's chats and messages, puts them in one order, and holds the open lines
(hibernating WebSockets). Files, groups' pictures and shared copies are in the bucket under `coder/teamroom-<team>/`, sealed like the rest (below). Every request goes through the
teams' one check (`memberNow`) and then the room's own: is this person in this chat. Anything else is "not found", the same for a chat that isn't there.

**Never twice, never out of order.** A message carries a number its writer made (`nonce`), so sending it again changes nothing. Every change gets the
next `rev`; a page that was away asks for what came after the last one it has (more than 300 changes: it starts anew). Without a line the page asks
every 8 seconds. A new chat, and an archived one that comes back, reach every open page with its first message. A new group takes a `nonce` too: asked for
again after a lost answer, it is the same group. From a search's hit far back the page reads on with `chat?id=&after=<n>`, while the answer says `cut`.

**Only chats that somebody began** (2026-12-31): one with a person (`dm`) or a group. Nobody is put into a chat by joining the team; a chat with a person shows for the
other one with its first message.

**The page** (`public/messages.js`, `messages.css`; its look since 2026-12-31) is drawn in the look of the Mates' chats and uses their own classes: windows, tiles and pills are
`gloopys.css` and `mate-groups.css` (`.gls-dlg.is-mate`, `.mg-pick`, `.mg-new`), the menu of the + in the box is `plus-menu.js` with one row more, the phone's search is the Mates'. What is changed there
changes here too. New chat, New group and Chat settings stand beside the chat on a computer (`win(…, { side: true })`) and are a whole screen on a phone. The + is in `#gfTopRight`, where Mates and Coder have
theirs, and on a phone the round button at the top. Do not disturb and Save a copy are a page of Settings (`/settings/messages`, under General), there only in a team with Messages. Each piece of a chat is drawn
again only when it changed (`patch`), so a long chat, words picked in it and the keyboard's place stay as they are.

**A group with no name** is called by the others in it, for each reader their own ("Kim and Leo", "Kim, Leo, Mia and 4 others"): the chat then carries
`unnamed: true`. It can be named later; a name can be changed, not taken away.

**Who is told on their devices.** Those whose choice for the chat says so (every message till they choose; or Only @me: their name, `@everyone`, a reply to them; or Off), unless a page of theirs is in front of them. A page that has not been heard
of for 75 seconds (`heardMs`) is not. A blocked account is told nothing.

**Signing in still counts.** An open line carries nothing after ten minutes: the page takes a new one, and so passes the teams' check again. When
the admin changes how people sign in (`src/team-secure-routes.mjs`), every line is closed at once (`renewLines`).

**Who reads what.** In Messages themselves, only the people in a chat; somebody added to a group sees what is written from then on. Looking at a seat (Teams,
above) also shows that person's chats here, read only, through operations of the room that write nothing (`seat.chats`, `seat.chat`, `seat.file`): only what was
written since they agreed, and for a Premium seat not a private chat with somebody they may not look at. Nobody writes here before they agreed.

**Stored encrypted, not end-to-end** (`src/messages-seal.mjs`). The room and the Worker seal everything people write or put there before it is kept, and
open it for the people in that chat. AES-256-GCM with a key for each team, made (HKDF-SHA256) from the secret `CODER_TOKEN_KEY`; each value has its own
random 12 bytes, a version number, and is tied to its team, chat, record, writer and field, so nothing opens in another's place. Files are sealed in parts
of 1 MB, so any stretch can be asked for (`Range`).

| Kept | Sealed | Plain, and why |
|---|---|---|
| Room, `msgs` | the words (`text`); in `extra` files' names and kinds, notes, a Mate's name, answer, state, pages and error, a shared chat's title | ids, chat, writer, time, order (`n`, `rev`), kind, version, edited, deleted, the sender's number, which message it answers, a shared copy's id: to put in order, look up and check who may see it. `low` is empty |
| Room, `reacts`, `chats`, `files`, `jobs` | the reaction; a group's name; a file's name, kind and picture size; a Mate's name and what it was sent | who, when, which chat; a file's length (the team's limit); a Mate's chat id and turns, and the ids of the Coder chats it gave work to |
| Room, `people`, `inchat`, `kv` | | the team's list as the team itself keeps it (names, roles), who is in which chat, read up to where, notification choices, quiet hours, counters |
| Bucket | files, groups' pictures, shared copies | the address (ids only), length and time. The kind is always `application/octet-stream` |
| Not kept | | a push is encrypted to the device and sent at once; searches and files' names go in the body, never in an address or header, which the Worker's logs keep; the logs never hold words |

- **An ask of a Mate leaves Messages.** The message, its files and the lines it replies to are kept in that person's own chat with the Mate
  (`coder/<place>/…`), stored like every other chat with the AI, and go to the AI provider.
- **The key.** `CODER_TOKEN_KEY` must not be lost or replaced: what is sealed with it can never be opened with another one. When it is missing or is
  another one than the room was sealed with (`kv.seal` tells), Messages answer "can't be opened right now" (503) and keep nothing. For a new key, give it a
  new version number in `messages-seal.mjs` and keep the old one for reading.
- **Damaged or moved in the storage:** the message says that it can't be read; it is never empty. What can't be seen: a row that was deleted, or an older
  version of the same message put back.
- **One turn at a time.** Sealing waits, so each thing asked of the room has its `turn`; what it writes is sealed first and then written in one go.
- **A search** looks in what was written and in the names of files (2026-12-31). It opens messages one by one, at most 10,000 (or 8 MB) for one question; the page asks on from `next`.

**@ calls the writer's own Mates only**, by the names they gave them; `@Coder` is only text. The Mate gets the message and those before it in its chain
of replies (at most 20, and at most `askMax` characters: the start is left out and that is said; at most three Mates for one message), marked as things others wrote, in its own ordinary chat: its person's usage, permissions and questions. The room follows it and puts the answer in the
chat. In that Mate chat, a Premium reader sees "Part of a private conversation" in place of the others' lines (`withoutLines`).

- **One at a time for each Mate.** An ask waits while that Mate works, asks its person something, has words waiting or has its computer off (`wait`), at
  most a day. Only what the Mate wrote for this very message comes back: what its person writes in that chat meanwhile, and what the Mate does by itself
  (a routine, news from Coder), never does. When that can't be told apart, the message only says that the answer stands in the Mate's own chat (`elsewhere`).
- **Work it hands to Coder** (`lookLater`). The first answer comes as always and carries `ai.coder: "working"`, or `"waits"` while Coder or the Mate needs its
  person (what for, `ai.coderNeeds`, is told only to them). When Coder is done and the Mate has written what came of it, that comes as a new message
  (`ai.after`) that answers the same one, with its pages. Only hand-overs this ask began count (`from` and `news` in `coder/<uid>/gloopy/coder.json`); if their
  person wrote to Coder or the Mate in between, it stays in their own chats (`"elsewhere"`). Stopped, deleted, or not done after a day: said once.
  A deleted message, or an asker who left, ends the following; Coder is not stopped.
- **Files it gives with an answer** (`giftOf`, `carry`) become files of that message: sealed, 25 MB each, 10 at most, in the team's 20 GB, deleted with it.
  Never one it only read, one from another turn, or one its person sent it. Keys in a text file are hidden as in its words; a text over 5 MB is not
  looked through and does not come. What did not come is said in `ai.left`. Inside a PDF, an Office file or an archive nothing is looked for.
- **Not followed:** a command a Mate left running, a phone call or meeting, and work it handed to another Mate. What comes of those stands in its own chat.

| File | What it does |
|---|---|
| `src/messages-config.mjs` | the switch, the limits, where files are kept |
| `src/messages-seal.mjs` | sealing and opening words and files |
| `src/messages-room.mjs` | the room: chats, messages, lines, leaving, deleting, a person's copy |
| `src/messages-routes.mjs` | `/api/coder/messages…`: the checks, files, sharing |
| `src/messages-ai.mjs` | handing a message to a Mate and following it; copies of shared chats |
| `src/messages-notify.mjs` | who is told of what; do not disturb |
| `public/messages.js`, `public/messages.css` | the place, its list, the chat |

Tests: `test/messages.test.mjs`, `test/messages-sealed-1225.test.mjs` (what is in the storage), `test/messages-ai.test.mjs`, `test/messages-backend-1231.test.mjs`, `test/messages-later-1231.test.mjs` (Coder's outcome and files), `test/messages-page.test.mjs`, `test/hunt-5-*.test.mjs` (every limit, and what was found on 2026-12-26; scripted answers, no AI call). The guide's part is in
`docs.html` in a comment, to be shown when it is turned on. `test/messages-runtime-1231.test.mjs` runs the whole Worker on the real runtime (workerd) on this
machine, with no network; it is skipped unless `MINIFLARE_FROM` names a `node_modules` folder with `miniflare` and `esbuild` in it (wrangler's has both).

**What it costs in a month**, by Cloudflare's price pages read on 2026-12-25
([Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [R2](https://developers.cloudflare.com/r2/pricing/),
[Workers](https://developers.cloudflare.com/workers/platform/pricing/)). An estimate, not measured. Each person: 40 messages a workday, 120 times
reading, 20 loads, two 1 MB pictures; the room awake for 5 to 10 hours of a workday. The Mates' own work is not in it: it counts in each person's usage.

| People | While the $5 plan's included amounts are free | With those used up by the rest |
|---|---|---|
| 10 | $0 | about $1.50 |
| 100 (one team) | about $0 to $1 | about $6 |
| 1,000 (ten teams) | about $22, about $33 after a year of files | about $45, about $55 after a year |

Most of it is the time the rooms are awake, not the messages.

## Deploy

The **deploy coder** button (`.github/workflows/deploy-coder.yml`), pressed by
the owner, or by Claude when the owner says deploy. It reads these GitHub secrets
(names only):

| Secret | Needed for |
|---|---|
| `CLOUDFLARE_API_TOKEN` | deploying the Worker (required) |
| `CLOUDFLARE_ACCOUNT_ID` | deploying the Worker (required) |
| `XAI_API_KEY` | Grok, Coder's model (required) |
| `CODER_GITHUB_CLIENT_SECRET` | GitHub sign-in and the token key (required) |
| `CODER_GITHUB_WEBHOOK_SECRET` | checking GitHub's webhook calls (required) |
| `CODER_GITHUB_APP_PRIVATE_KEY` | acting as the GitHub App (required) |
| `CODER_TEST_TOKEN_SEED` | optional (2026-12-18): the test copies' token key is made from it instead of the client secret |
| `CODER_TEST_XAI_API_KEY` | optional (2026-12-18): the test copies' Grok key instead of the live one |
| `AGENT_SIGNING_KEY` | optional (2026-12-19): signs the agent's code for installed apps; without it the code goes out unsigned, with a warning (see "Signed agent updates") |
| `FEEDBACK_EMAIL_TO` | optional (2026-12-22), live only: where the email about each feedback report goes (see "An email for each feedback report") |
| `FEEDBACK_EMAIL_FROM` | optional (2026-12-22), live only: the address that email is sent from, on a domain set up in Cloudflare's Email Sending |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICES` | optional (2026-12-25), live only: selling plans (see "Memberships"); the test copies take `CODER_TEST_STRIPE_SECRET_KEY`, `CODER_TEST_STRIPE_WEBHOOK_SECRET` and `CODER_TEST_STRIPE_PRICES`, and never the live ones |
| `STRIPE_PUBLISHABLE_KEY` | optional (2026-12-29), public by nature: with it people pay on our own page, without it on Stripe's; test.gofarther.dev takes `CODER_TEST_STRIPE_PUBLISHABLE_KEY` |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | optional (2026-12-31): Go Farther's own app at Microsoft, for the six connectors of Microsoft 365 (see "Connectors of our own"). While either is missing they are nowhere to be seen |
| `ADMIN_EMAILS` | optional (2026-12-29), live only: who may change something from the admin site, one address or several with commas (see "The admin site's door"); without it that site can only look |
| `APNS_KEY_ID`, `APNS_KEY_P8`, `APPLE_TEAM_ID` | optional (2026-12-25), live only: notifications in the iPhone app; `APPLE_TEAM_ID` is sent only beside the key (see `coder/mobile/README.md`) |
| `FCM_SERVICE_ACCOUNT` | optional (2026-12-25), live only: notifications in the Android app (see `coder/mobile/README.md`) |

**The alerts' database** (2026-12-27). The button makes it at the first deploy and brings its tables up to date at every one, before the Worker (`alerts-db-config.mjs`):
`gofarther-alerts` for the live app, `gofarther-alerts-test` and `gofarther-alerts-jessica` for the copies. Once, by hand: in Cloudflare, My Profile, API Tokens, the token
the button uses, Edit, add the permission Account, D1, Edit, and save. Without it the deploy goes on with a warning, and without Coder's alerts. Once there is a database,
one that can't be reached or brought up to date stops the deploy.

The first six stop the deploy when missing. "live" goes only from `refs/heads/main`
(a tag named main does not pass), and the Worker and its keys are sent with the
pinned wrangler the test copies use (no third-party action, 2026-12-18); a live
deploy whose `/health` never answers fails the run. The token
key is derived from the client secret during the deploy. It also signs the
sign-in proofs, so a new client secret means everyone connects GitHub and signs
in again.

**The tests run on nineteen machines at once** (four from 2026-12-13, sixteen from 2026-12-26, nineteen since 2026-12-30). A deploy is four jobs
in a row: "allowed to deploy" (live only from `main`, and every secret is
there), then "tests, part 1 to 16 of 16" and "root-only safety tests" side by
side, then "deploy", which runs only when all of those are green. Each part
runs `node run-tests.mjs --shard=N/16`: `run-tests.mjs` deals the test files
into even parts by how long they take (`test/slow-files.json` lists the slow
ones; a new test file needs no entry), every file in exactly one part.
`npm test` runs the same runner over every file. A test file that fails is run
once more, alone; the run passes only when it passes then, and the file is
named at the end of the log (on GitHub also as a warning and in the run's
summary) so it gets fixed. More than 10 failed files is a real break: nothing
is run again. A test file that runs for more than 8 minutes is stopped and
counts as failed (it used to hold the whole run). The tests' screenshots go to a temp folder; only
`UPDATE_SCREENS=1` writes them into `docs/screens` (`test/shots.mjs`).

## The admin site's door (2026-12-29)

The admin site is a Worker of its own (`gofarther-admin`, in its own repository) with no storage and no keys. All it can do is call the methods of
`AdminDoor` on this Worker, over a service binding: a line inside Cloudflare with no internet address. `coder/entry.js` is what `wrangler.jsonc`
runs: `worker.js` as it was, its Durable Objects, and `AdminDoor` (`cloudflare:workers` can't be imported by the tests, which import `worker.js`).

- **The methods** (`src/admin-door.mjs`): `overview`, `people`, `person`, `block`, `unblock`, `reports`, `report`, `reportDone`, `history`, `note`; and for
  the skills people send ("People's skills in the Marketplace") `skills`, `skill`, `skillFile`, `skillApprove`, `skillChanges`, `skillRefuse`, `skillDown`, `skillCategory`,
  `skillFeature`, `skillNote`, `skillCheck`, `senderBlock`, `senderUnblock`, `skillsStop`, `skillsOpen`. Each takes
  one plain object and answers `{ ok: true, … }` or `{ ok: false, error }`. None gives a chat, a file, a key or a report's conversation, and of skills only what was
  sent for the Marketplace. What isn't known is `null`.
  A page of a list may be short or empty with more to come: only `cursor: null` is the end.
- **Who may change something:** the emails in the Worker's setting `ADMIN_EMAILS` (a repository secret; the live deploy passes it on; the copies don't get it). Not set:
  nothing can be changed. An admin's own account can't be blocked.
- **The record:** `coder-admin/log/<time counted down>-<random>.json`, written before the change. What can't be written down isn't done; a change that then
  fails gets a second entry. No method changes or deletes one, and no deletion workflow lists that folder.
- **Blocking:** the mark `coder/blocked/<uid>.json`, and one for each of the account's places in teams. Nothing of the account is deleted. `authUser` asks for it on
  every signed-in call (one small read beside the deleted account's), `placeShut` for every pass, ticket and thing that starts by itself, and the host's tick lists the marks once.
  **A new way in that doesn't go through one of these must ask `accountBlocked` (`src/coder-account-scope.mjs`).** Storage that can't be read is asked three times, then the
  answer is "try again in a minute": nobody is signed out and nobody is let in on a guess.
- **Unblocking** passes over what came due meanwhile, so it doesn't all start at once. A report's "done" is a file beside it, so the report itself is never rewritten.
- **How many:** counting and searching hold to about 20,000 people; tried with 10,000. People are known from `coder/people/`, whose files now also say when somebody was last here.

Tests: `test/admin-door-1229.test.mjs`, `test/admin-door-skills-1230.test.mjs`, `test/account-blocked-1229.test.mjs`.

## An email for each feedback report (2026-12-22)

A report sent from `/feedback`, `/bug` or `/share` is kept as `coder-feedback/<receipt>.json` in the bucket. When it is set up,
Coder's makers also get a plain-text email about it (`src/coder-feedback-mail.mjs`), through Cloudflare's own `send_email`
binding. No other company is used.

- **What it says**: title, area, details, app version, system, model, account id, time, receipt, and whether a conversation was
  added; never the conversation itself. Keys stay hidden, and nothing typed in a report can reach the email's headers.
- **The report comes first.** It is kept, the person is told "sent", and only then is the email tried, for up to 15 seconds. The
  record has `emailed: true` once it went; otherwise `emailed: false`, with `emailWhy` when it was tried or was over the limit.
  An email that failed is not tried again.
- **Limits**, by the UTC day: 3 emails about one account's reports and 10 in all, then one "more reports are waiting" email. Every
  report is still kept. A refused email doesn't count. The numbers are at the top of the file.
- **Off until it is set up.** The deploy adds the binding `FEEDBACK_EMAIL` only when both secrets `FEEDBACK_EMAIL_TO` and
  `FEEDBACK_EMAIL_FROM` are there and each is one plain address (`feedback-mail-config.mjs` writes `wrangler.live.json`). If
  Cloudflare refuses that deploy, the ordinary one runs. The test copies never send.

**Setting it up**, once, in Cloudflare and GitHub:

1. Cloudflare → Compute → Email Service → Email Routing → Destination Addresses: add the address that should get the emails, then
   click the link in the email Cloudflare sends it. This changes no domain.
2. Cloudflare → DNS → Records of the domain: look at its `MX` and `TXT` records first (what they mean is below).
3. Compute → Email Service → Email Sending → Onboard Domain: pick a **subdomain used for nothing else** (for example
   `alerts.<domain>`), not the domain itself, and check the records it lists before Done.
4. GitHub → the repository → Settings → Secrets and variables → Actions → New repository secret: `FEEDBACK_EMAIL_TO` (the address of
   step 1) and `FEEDBACK_EMAIL_FROM` (any name at the subdomain of step 3, for example `coder@alerts.<domain>`; no mailbox is needed).
5. Deploy live, then send one report with `/feedback`.

**What it does to a domain's mail** (Cloudflare's docs, read 2026-12-22): Email Sending adds records under `cf-bounce.<the domain
picked>` and `cf-bounce._domainkey.<the domain picked>` only, so the domain's `MX` and SPF records, which decide where its mail goes, are
not touched. It also adds a DMARC record, `v=DMARC1; p=reject;`, at `_dmarc.<the domain picked>` **when there is none**. On the main
domain that could make other services' mail (the sign-in codes, for one) be refused; on a subdomain used for nothing else it can't.
Email **Routing** is a different thing: turning it on for a domain replaces its `MX` records. It isn't needed here; only its
Destination Addresses page is.

**Cost**: none. Cloudflare sends to a verified destination address for free on every plan, outside the monthly and daily limits.

Tests: `test/feedback-mail-1222.test.mjs`, with a stand-in for the binding; no real email is sent.

## Signed agent updates (2026-12-19)

Each deploy also sends the agent's code to installed desktop apps (`make-agent-bundle.mjs` makes it,
`desktop/agent-ota.js` installs it). Like Claude Code's releases, it is signed: the deploy signs the manifest (the
bundle's version, file name, SHA-256 and size; `desktop/agent-signing-key.js` has the exact text) with an Ed25519
private key that exists only as the GitHub secret `AGENT_SIGNING_KEY`. The app carries the matching public key in
`desktop/agent-signing-key.js` and checks the signature before it downloads or saves anything. No signature or a wrong
one: the update is refused, the agent already on the computer keeps running, and the app logs one line ("Coder: refused
an agent update from the site ..."). A version installed before the app had the key is not run once it has it; the
packed copy runs until a signed update is installed.

Until the key is made, `AGENT_PUBLIC_KEY` is empty and updates work as before (hash and size only), and the deploy makes
the bundle unsigned with a warning instead of failing. Once the public key is in the app, a deploy whose secret doesn't
match it stops with an error (those apps would refuse the update).

**Making the key (the owner, once).** The **make signing key** button (`.github/workflows/make-signing-key.yml`) makes
the key pair inside the run and saves the private half straight into the secret; only the public half is shown. Nobody
sees the private half, and it is never a download: this repository is public, and a public repository's run downloads
can be fetched by anyone signed in to GitHub. GitHub's own token for a run can't save secrets, so the run uses a
short-lived token you make for it:

1. On GitHub: your picture, **Settings**, **Developer settings**, **Personal access tokens**, **Fine-grained tokens**,
   **Generate new token**. Name: "signing key". Expiration: tomorrow. Repository access: **Only select repositories**,
   this repository. Permissions: **Secrets**, **Read and write**. Generate, and copy it.
2. In this repository: **Settings**, **Secrets and variables**, **Actions**, **New repository secret**. Name
   `AGENT_KEY_WRITER`, paste the token, save.
3. **Actions**, **make signing key**, **Run workflow** (leave the box empty).
4. Open the finished run. Its summary shows the public key: copy it and send it to Claude, who puts it into
   `desktop/agent-signing-key.js`. From the next deploy on, the agent's code is signed.
5. Delete the secret `AGENT_KEY_WRITER`, and the token itself (step 1's page).
6. The next desktop build carries the key. Apps from before it keep installing updates the old way until they update.

**The cloud machines take the same bundle** (2026-12-24; `host/image/guest/code-updates.mjs`, in the machines' image, with this same
`desktop/agent-ota.js` and public key beside it). They are stricter: with no key in the image they take nothing, an older bundle is
refused (`made`, the time of the deploy, is inside the signed bundle), and new code must start once before a chat gets it. When
`container/server.mjs` comes to need something that older images don't have, raise `MACHINE_LEVEL` in `container/coder-hub.mjs`: older
machines then keep their code and say that their image must be built again. A new key means a new image too. See "New versions" in
`host/README.md`. Tests: `test/cloud-code-updates-1224.test.mjs`.

The run refuses to replace a key that is already there unless its box says REPLACE (apps with the old public key would
refuse every update until they get the new one). Tests: `desktop/test/agent-signing.test.mjs` (SIG1-SIG9).

## Desktop downloads (2026-12-10)

gofarther.dev/download, and the front page's Download buttons, serve the desktop installers from our own address:
`/api/desktop/win32/x64/setup/latest/redirect` and `/api/desktop/darwin/universal/dmg/latest/redirect` send the browser
to `/download/files/<version>/GoFarther-windows.exe` or `GoFarther-mac.dmg`, which the Worker streams (with Range) from the
`gofarther-coder` bucket under `desktop/<version>/`; `desktop/latest.json` names the newest version
(`src/coder-desktop-dl.mjs`). The desktop build's "publish" uploads them and keeps the newest 2. Before the first such
publish the links fall back to the GitHub release. The in-app updater still reads GitHub's `latest.yml`.

**Git in the Windows app (2026-12-14).** The Windows installer carries MinGit 2.56.1.2 (pinned and SHA-256-checked by
`desktop/fetch-mingit.js`, in `resources/git/`), used only when the computer has no git of its own
(`desktop/git-path.js`; details in `desktop/README.md`, "Git, shipped with the Windows app"). Git for Windows is GPLv2:
the app ships `desktop/THIRD-PARTY-NOTICES.txt` with the release, its licence and links to its exact source, and MinGit's
own `LICENSE.txt`.


**The source of the Git in the Windows app (2026-12-14).** `/download/git-source` lists the complete corresponding source of
the MinGit the Windows app carries (one file per source package, from `coder/desktop/mingit-sources.json`) and the
written offer; `/download/git-source/<file>` redirects to that file in the release `mingit-source-<version>`, which the
publish job fills once per MinGit version. Licences and the inventory: `docs/licenses.md`.

## Setting up Google / GitHub / Apple sign-in (2026-12-11)

The sign-in card shows "Continue with Google" and "Continue with GitHub" everywhere, and "Continue with Apple" on a Mac. Each one
works once it is switched on in Supabase; until then the card says "Google sign-in isn't set up yet. Use email for now."
(Code: `src/coder-oauth.mjs`, the card in `public/app.js`, the desktop return in `desktop/main.js`.)

First, in Supabase: **Authentication → URL Configuration → Redirect URLs**, add
`https://gofarther.dev/api/auth/oauth/callback**` (and the same for `test.gofarther.dev` / `jessica.gofarther.dev` if those copies are used).
Each provider's own "callback URL" is Supabase's: `https://<project>.supabase.co/auth/v1/callback` (Supabase shows it on the provider's page).

- **Google:** in Google Cloud Console, APIs & Services → OAuth consent screen (app name, support email), then Credentials →
  Create credentials → OAuth client ID → Web application. Authorized redirect URI: Supabase's callback URL. Copy the
  **Client ID** and **Client secret** into Supabase → Authentication → Sign In / Providers → Google, and switch it on.
- **GitHub:** GitHub → Settings → Developer settings → OAuth Apps → New OAuth App. Homepage `https://gofarther.dev`,
  Authorization callback URL: Supabase's callback URL. Generate a client secret. Copy the **Client ID** and **Client secret**
  into Supabase → Providers → GitHub, and switch it on. (This is a separate OAuth App, not the Coder GitHub App.)
- **Apple:** needs a paid Apple Developer account. In Certificates, Identifiers & Profiles: an **App ID** with "Sign in with
  Apple", a **Services ID** (this is the client ID) with Sign in with Apple configured for domain `<project>.supabase.co` and
  return URL Supabase's callback URL, and a **Key** with Sign in with Apple (download the .p8 once). In Supabase → Providers →
  Apple, enter the Services ID, and make the secret from the Team ID, Key ID and .p8 (Supabase's Apple page explains how;
  the secret runs out every 6 months and must be made again).

Who may use Coder is still `CODER_USERS`: any account can sign in, but only those emails can use Coder.
The desktop app opens the provider in the computer's browser and comes back through `gofarther://signin` (a new desktop
build is needed for that link to open the app).

## Two-factor authentication (2026-12-19)

Optional, with an authenticator app (TOTP) only: no text messages, no passkeys, no recovery codes. Supabase Auth's own MFA
does the codes; only the Worker talks to Supabase (`src/coder-twofactor.mjs`, the checks in `src/coder-auth.mjs`).

- **Supabase setting:** TOTP ("App Authenticator") MFA is on by default in every Supabase project. Check it is not turned off:
  Supabase dashboard → Authentication → **Multi-Factor** → **TOTP (App Authenticator)** must be **Enabled** (a setting of
  "Verification Disabled" switches off the challenge and verify steps, and nobody with two-factor could sign in). Supabase limits
  MFA challenges and verifications to 15 a minute per address (Authentication → Rate Limits); the Worker also allows 5 code checks
  per account per 15 minutes (`coder/mfa-tries/` in the bucket).
- **Routes** (`/api/auth/mfa/*`, POST, with the session and the Worker's proof): `status` ({ on, needed }), `enroll` (Supabase's
  QR code as an SVG picture, and the key), `enable` (the first code), `verify` (the sign-in step; with `trust.key` it also hands
  back a 30-day trust), `trust` (a trusted computer's pass for this session), `off` (a current code first, then the factor is
  removed with the aal2 session). Turning it on makes Supabase sign the account out of its other sessions.
- **Enforcement:** `authUser` reads the account's factors from Supabase's `/user` answer and the token's `aal` claim. With a
  verified factor, a session that is not `aal2` and has no valid pass gets `{ mfa: true }`, and every signed-in route (all of
  `/api/coder/*`, the desktop credential, the voice's token, Remote Control, the local runner's model, git and pages routes)
  answers 401 `{ error: "Two-factor code needed.", mfa: true }`. The desktop app turns that into the card's code step; the
  website into its own code step.
- **Trust this computer for 30 days:** the computer makes its own ECDSA P-256 key pair (desktop: `device.bin` next to
  `account.bin`, sealed with safeStorage, kept after signing out; website: a non-extractable WebCrypto key in IndexedDB). After a
  right code with the switch on, the Worker returns a trust signed with the proof key: { account, factor, SHA-256 of the public
  key, until }. At a later sign-in the computer signs `go-farther-trust-v1\n<session id>\n<account>\n<time>` with its private
  key; the Worker checks the trust, the key's hash, the signature and that the time is within 5 minutes, and gives a pass for that
  one session (sent after the proof, `<proof>.<pass>`). A stolen session token is useless on another machine: it has no pass,
  and without the private key no pass can be made; a pass only works for its own session; turning two-factor off and on makes a
  new factor, which ends every old trust and pass. Without safeStorage the desktop app keeps no trust.

## A team's security: company sign-in and two steps for everyone (2026-12-25, off)

Off with the teams (`CODER_TEAMS`). Security in the team's own Settings, for its Owner alone; `public/team-security.js` draws it, through
`gfTeam.security` (`team-pages.js`).

**Where the rules are**

- `src/team-secure.mjs`: the rules on the team's own record, inside its Durable Object. `gate()` is asked on **every** call in a team's place
  (`team-place.mjs` memberNow), not only at sign-in. It keeps hashes of sessions, never a token.
- `src/team-sso.mjs`: the sign-in itself (`/api/auth/sso/start` and `/callback`), and `admin()`, the only place the service key is used.
- `src/team-domains.mjs`: domains (a TXT line, asked of two public name services) and reading a company's metadata safely.
- `src/team-secure-routes.mjs`: the page's calls (`/api/coder/team/<id>/security/*`).

**What holds**

- Supabase checks the signed answer. The Worker then reads who it is from Supabase, never from the address or from what a person can edit. An
  address outside the domains the team proved is refused, whatever the company says. One team has a domain at a time; public mail domains
  are refused.
- A company account and an email account with the same address are two accounts, and are never joined. The team's record knows both as one
  person with one place. A company session comes with its team's place, and the server refuses it anywhere else, Personal too.
- The company's own id for a person is pinned the first time. Another id at the same address is refused until the Owner lets it in.
- A company sign-in lasts 12 hours (`SSO_MS`). Schedules go on for 7 days after a person's last one (`WORK_MS`). Being removed, switching it
  off and disconnecting end access on the next call.
- "Everyone uses it" needs a test that worked and a second step for the Owner, who keeps a way back in: an email code and
  that step, so a set-up that went wrong never locks the team.
- Deleting a team disconnects its company and frees its domains; brought back, its Owner sets them up again.
- A second step asked to come off waits 24 hours (`RESET_MS`); its owner is told and can stop it, and using it stops it.
- A metadata link must be https to a public address, each hop looked up again, at most 512 KB. XML is left to Supabase; a DOCTYPE is refused.

**Setting it up (nothing is set yet)**

1. Supabase on the Pro plan or above. Dashboard > Authentication > Sign In / Providers > SAML 2.0: on.
2. Dashboard > Authentication > URL Configuration: add `https://gofarther.dev/api/auth/sso/callback**` to the redirect list, and the same
   for each test copy. Without it people land on the first page instead.
3. The Worker's secret `SUPABASE_SERVICE_KEY`: Supabase's service (secret) key. Without it the page says "Not switched on at Go Farther yet".
4. The invites' email (the teams' own set-up): it also sends the word that a second step will come off.
5. A new build of the desktop app. The phone app needs 1.1 or newer, whose sign-ins already come back (`public/phone-app.js`).

The price is Supabase's: 50 people a month through company sign-in are included, then $0.015 each
([their page](https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users-sso)). Two-step sign-in with an app costs nothing.

Tests: `team-secure-1225` (attacks, through the real Worker), `team-security-page-1225` (the page, end to end), with `secure-fakes.mjs`.

## The Permissions page (2026-12-15)

Settings, Permissions (`showTools` in `public/coder.js`, rows in `container/coder-toolchoices.mjs`, route
`/api/coder/tool-choices` taking `{ id, value, list }`). A **Manual | Auto** switch at the top picks only which list is
edited. The stored choices (`coder/<uid>/tools.json`, `v: 2`) hold the Manual list under each row's id and the Auto list
under `auto:<id>`; choices saved before are moved once (`migrateChoices`): the Manual list keeps them unchanged, the Auto
list takes Never as Never and the rest as Always allow, an old Bash or PowerShell row becomes the command rows. Plan uses
the Manual list. `applyToolChoices` returns the Manual list's rules with `forAuto` holding the Auto list's;
`coder-agent.mjs` takes the one for the chat's mode at each tool call (`rulesFor`, `takeRules`).

- **Tools**: as before, minus `ask_user` (always allowed), plan approval (always asks) and the Glob/Grep switch (now
  automatic: on Windows, or when Bash can't run). In the Auto list a tool's Always allow adds no rule, so Auto's checker
  decides.
- **Bash commands / PowerShell commands** (`CMD_ROWS`): locked read-only rows; ordinary rows (Ask / Always allow); nine
  risky rows (Ask or Never only, an ask rule asks in every mode); **Any other command** (Always allow is a whole-shell allow
  rule; Never is checked by the machine, `otherDeny`, `otherNeverWhy`). Command rules are never "page-made" (`ruled`), so
  they apply as written rules do.
- **Connectors**: `/connectors` and `/connectors/<id>/perms`, one choice per tool for every mode; `setPerms` refuses Always
  allow for a tool marked `always` (MCP `requiresUserInteraction`).
- **Folders**: "Reading files outside this chat's folders" (`FOLDER_ROWS`, `folder:outsideRead`; Manual Always allow /
  Ask / Never, Ask to start; Auto Always allow / Never, Always allow to start; runCoder `outsideReadOf`: Never refuses in
  every mode with `outsideNeverWhy`, Always allow reads with no card, Ask is the outside card), network drives
  (`prefs.netReads`); working folders and trust stay under Rules below.
- **Sandbox**: inside (`autoAllow`), outside (`allowUnsandboxed`), other sites (shown, fixed Ask).
- **Special permissions** (`SPECIAL_ROWS`, Ask or Never, Manual Ask, Auto Never): the safety checker (`guardEvery`: it now
  runs in Manual and Plan too on a command that would run without a person; Ask shows `checkerAskWhy`), its switch
  **Check every Always allow command** (`guardAll`, on by default, as `classifyAllShell`), password and key folders
  (`KEY_FOLDERS`, `keyFolderOf`, `keyFolderInCommand`; commands and file tools), deleting important folders (the
  dangerous-removal check; Ask now waits for a person in Auto), changing files outside this chat's folders
  (`special:outsideWrite`, Ask in both lists to start: the outside card, as before, in every mode; Never refuses, even in
  bypass permissions). editing safety hook scripts (`special:hookScripts`, Ask in both lists to start: a change by
  Write, Edit, NotebookEdit or a command to a script a PreToolUse/PermissionRequest command hook runs (coder-hooks.mjs
  hookScriptPaths, `hookScriptHit`) asks with `hookScriptAskWhy` in every mode, even where the page allows the edit;
  Never refuses with `hookScriptDeniedWhy`). It replaced the switch `prefs.hookScriptCheck`.
  A command row's Ask yields to the person's own allow rule for the command (`softAsk`), as their rule set the old Bash
  row aside.
- **A skill's own command lines** (`` !`…` ``, `verdictOf` in coder-agent.mjs `skillText0`), checked before one runs: a deny
  rule, a row on Never or a protected file keeps the skill from loading. One that needs a yes doesn't run by itself: outside
  Auto the skill doesn't load; in Auto it loads with the instruction to run that command first, as Coder's own call.

Tests: `test/permissions-1215.test.mjs`.

## Mate's shopping, booking and paying (2026-12-25)

- **Results** (`container/gloopy-buying.mjs`, tool `options`): rows in the chat with a picture, price and Choose. A price is refused unless it is
  in something Mate read in that chat. Pictures come through `/api/coder/gloopy-pic/<signature>/<address>`, for signed addresses only.
- **Orders** (`src/gloopy-purchases.mjs`): `pay` writes the order down in `coder/<uid>/gloopy/purchases.json` before anything is paid, with its
  total read from the page. An order goes `ready`, `placing`, then `paid` or `failed`. The last button is pressed only for a `ready` order, once.
  While one is `placing`, nothing else is bought at that shop until its page (or the person, in Vault, Purchases) says how it went. The Permissions
  choices and the spending limits are checked on the server at each step, and a saved card leaves the Vault only for a `ready` order at that shop.
- **Asking** (Buy or pay, or Book or reserve, on Ask): the order's card comes first (Pay, Cancel), and only after Pay the person's payment card,
  when none is saved. That yes is for this total, these things and this address, and for one press of the last button (`saidYes`; in the cloud it is
  written on the order by the person's answer alone, `yesPurchase`); anything else is asked about again. Cancel ends the order.
  A booking's yes is for its day, time and number of people too (`whenKey`), its last button isn't pressed while the page shows only another day or
  time (said once, `otherWhen`), and one for another day or time isn't "already booked".
- **After Done** on this computer the app looks whether the boxes have something in them (`boxFilled`, never what): an empty one is asked for again,
  and one that can't be looked at is never said to be filled in. It needs a desktop app from 2026-12-28 on; an older one can't tell.
- **Photos and prices from the shop's own page:** each page Mate opens is read for its pictures and prices (`PHOTOS_JS`, `photoFor`, `priceOnPage` in
  `container/gloopy-shop.mjs`), with nothing more fetched. An item gets one only by its own link or name.
- **Other currencies** are compared with a limit by the European Central Bank's daily rates (public, no key), kept for a day.
- **Switches, all off until set on the Worker:**

| Name | What it turns on |
|---|---|
| `SHOP_SEARCH` = `on` | Product search in Shop's catalogue for agents (no key, no cost) |
| `DUFFEL_KEY` (secret) | Flight search with Duffel |
| `DUFFEL_STAYS` = `on` | Hotel search with Duffel Stays (after Duffel opens it for the account) |
| `LINK_CLIENT_ID`, `LINK_PUBLISHABLE_KEY`, `LINK_CLIENT_SECRET` (secret) | Paying with Link |
| `SHOP_PAY_CLIENT_ID`, `SHOP_PAY_CLIENT_SECRET` (secret) | Paying with Shop Pay, at shops that aren't on Shopify |

  Link and Shop Pay return to `https://coder.gofarther.dev/api/coder/gloopy-pay/callback` (`src/gloopy-wallets.mjs`).
  The person approves each order there: the chat asks with the order card (`order` in `public/gloopy-shop.js`), as for Pay and Book.
- Tests: `test/mate-shop-1225.test.mjs`, `test/mate-shop-page-1225.test.mjs`, `test/mate-buy-fixes-1228.test.mjs` (`SHOTS=<folder>` keeps their pictures).

## The first page of gofarther.dev (2026-12-25)

Someone signed out, in a browser, sees `#gfLanding` (`public/index.html`, `landing.css`, `landing.js`). `public/landing-boot.js` decides before the first
paint: never in the desktop app, the phone app, an installed page or split view's pane, and never as a flash for someone signed in. **Sign in** and **Get
started** open today's card (`app.js`), under the same top bar; Back and the browser's own Back return to the page. The phone app's own first page is still
the older bar and ask box in `#gfGate`.

- **Two parts wait behind a switch**, off until set to `on` on the Worker: `LANDING_TEAMS_ON` (Teams) and `LANDING_PLANS_ON` (Plans, with its prices), each
  with its menu link. `src/coder-landing.mjs` writes the ones that are on into the page as it is served. To follow a feature's own switch, change its line
  in `PARTS` there.
- **The recordings** (`public/landing/`) are made by `node make-landing-clips.mjs` from the real page and the real agent with written answers in place of the
  AI: no network, no cost. It needs ffmpeg and Playwright. It also writes the files' version into `landing.js`; the Worker lets browsers keep
  them a year with that version, and answers in parts (`Range`), without which Safari plays no video.
- Its font, DM Sans, is the whole app's (`@font-face` in `public/app.css`) and is served from here; its licence is in `public/landing/dm-sans-LICENSE.txt` and the notices file.
- Tests: `test/landing-1225.test.mjs` (`SHOTS=<folder>` saves a picture at each width).
