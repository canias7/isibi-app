# Go Farther: Coder

**gofarther.dev is now only Coder** (owner, 2026-11-05: "delete everything except
the new coder we are building"). The website builder, the site serving on
gofarther.app and every other part of the old app were deleted from this
repository on 2026-11-05. The full old tree is in git history (the commit before
"Delete the old website builder").

> **At the start of every session, read
> [`docs/owner-preferences.md`](docs/owner-preferences.md).**
> [`docs/owner-notes.md`](docs/owner-notes.md) is the owner's running log, newest
> first: the current month only; earlier months are in `docs/owner-notes/`, one
> file per month. Search it; don't read it whole. Add a dated, plain-English
> entry for each change.

## What Coder is now

In the released app Coder is **local** (since 2026-12-03): a chat runs on the
person's own computer, in a folder they trust, inside the desktop app for Mac
and Windows, and its history is kept only on that computer (since 2026-12-24).
The Worker serves the page, signs people in, passes the AI calls on to Grok and
keeps account data.

**On since 2026-12-24, on the owner's own computer** (the host): cloud chats for
Coder and for Gloopy, each account with one machine for Coder and another for
Gloopy (`coder/host/`). The desktop app offers Local and Cloud; the website and
the phone app offer cloud chats only. Gloopy is called **Mate** in everything
people read; the code keeps the name Gloopy.
Gloopy on the person's own computer is built too, behind its own switch, off
(`gloopy-here.*`, `gloopy-local.mjs`), and so is Gloopy handing coding work to
Coder (`gloopy-coder.*`).
Remote Control is hidden, not deleted. Keep Gloopy's code (owner, 2026-12-13:
"Dont delete gooopy code tho").

## What is here

| Path | What it is |
|---|---|
| `coder/worker.js` | Coder's Cloudflare Worker (`gofarther-coder`): the page and `/api/coder/*` |
| `coder/public/` | The page: sign-in (`auth.js`, `app.js`), then Coder's chat (`coder.js`, `coder.css`; `coder-dark.css` is made from `coder.css` by `coder/make-dark-css.mjs`). The sidebar has Pages, Schedule, Plugins (Skills and Connectors, `coder-plugins.js`) and Memory; Settings has Profile, General and Permissions. A cloud chat's environments are `cloud-env.js` and `cloud-env.css`. Gloopy's tab (Mate, on the page) is drawn by the same code, and hidden for an account Gloopy is not on for; its several Gloopys' look is `gloopys.js` and `gloopys.css` (those on this computer: `gloopy-here.js`; results, receipts, purchases and spending limits: `gloopy-shop.js` and `gloopy-shop.css`), talking with one `mate-voice*.js`. `docs.html` is the users' guide at /docs |
| `coder/src/` | Routes, local chats' records and the desktop app's credential (`coder-local.mjs`), Remote Control from the phone (`coder-remote.mjs`), GitHub (App sign-in, encrypted tokens, pull requests; automation for cloud chats in `coder-ghcloud.mjs`; local chats work on folders only, 2026-12-24), Supabase sign-in, connectors (MCP), pages (`coder-artifact*.mjs`, `coder-page-*.mjs`), plugins and the marketplace, the desktop app's downloads (`coder-desktop-dl.mjs`), the Privacy and Terms pages (`coder-legal.mjs`), Gloopy's Worker side (`gloopy-*.mjs`), the page's headers |
| `coder/src/plan-*.mjs`, `coder/public/plans.*` | Memberships (2026-12-25), off until `CODER_PLANS` and the payment account's keys are set: counting each account's AI use, the limits, Stripe, the Plans page and Settings > Plan and usage; `coder/README.md`, "Memberships". Every new way to the AI must go through `metered` (`plan-meter.mjs`) |
| `coder/src/team-*.mjs`, `coder/public/team*` | Teams (2026-12-25), off until `CODER_TEAMS` is on: a place of its own for each person in a team (`memberNow` in `team-place.mjs` is the one check of who is in it), its people, seats, bill, shared things and pages; `coder/README.md`, "Teams". Every new pass or signed link made for an account must ask `placeShut` |
| `coder/src/messages-*.mjs`, `coder/public/messages.*` | A team's Messages (2026-12-25), off until `CODER_MESSAGES` is on as well as `CODER_TEAMS`: people write to each other in a place of its own at the top (#), and @ calls one's own Mates only; `coder/README.md`, "Messages" |
| `coder/container/` | The agent's code, run by the desktop app's Local mode through `coder-local.mjs` (and by the cloud machines in `coder/host/`; each deploy also sends this code to installed apps, `coder/make-agent-bundle.mjs`). It reads only Coder's own names (`.coder/`, `~/.coder/`, `CODER.md`): the agent loop (Grok, with its tools; it finishes by answering in words), safety checks, git, the sealed room and the admin sandbox, and the optional sandbox for a local chat's commands (`/sandbox`, off by default; `coder-local-sandbox.mjs`, `coder-sandbox-config.mjs`; see "The sandbox" in `coder/README.md`); Gloopy runs on the same loop with its own instructions, tools, browser and checks (`gloopy-*.mjs`) |
| `coder/host/` | Gloopy's host (2026-12-24): the program that runs Gloopy's computers, one for each account, on the owner's own Linux machine; its setup guide is `coder/host/README.md`. On while `GLOOPY_ON` and its companions are set on the Worker (`coder/src/gloopy-cloud.mjs`) |
| `coder/host/` | The program for the owner's own computer that runs the cloud machines: one microVM per account for Coder and one for Gloopy, their sizes, sleep, backups and network rules. Set-up steps: `coder/host/README.md`. On since 2026-12-24 |
| `coder/test/` | `npm test` from `coder/` |
| `coder/desktop/` | The desktop app for Mac and Windows (Electron): gofarther.dev in its own window, and where every local chat runs (`local.js` starts the agent, `agent-ota.js` fetches its newest code, `remote.js` is Remote Control, `scheduled.js` the Schedule page's tasks, `updater.js` app updates; `gloopy-home.js` Gloopy on the person's own computer, off by default; `one-view.js` the switch for the new three-place layout, off by default); `npm test` from `coder/desktop/` |
| `coder/mobile/` | The phone app for iPhone and Android (Capacitor): gofarther.dev in its own app (what the page does with the phone: `coder/public/phone-app.js`; the layout at a phone's width, there and on the website: `phone-view.js`); how to build it, notifications and store steps: `coder/mobile/README.md`; `npm test` from `coder/mobile/` |
| `coder/make-*.mjs`, `coder/test-copy.mjs` | Helper scripts: the agent bundle for installed apps, the dark style sheet (run `node make-dark-css.mjs` from `coder/` after changing `coder.css`), the guide as text for the agent, the tools' sizes, and the two test copies' settings |
| `docs/` | `owner-preferences.md`, `owner-notes.md` (and `owner-notes/` by month), `future-changes.md`, `target/` (the owner-approved target video and frames, 2026-12-12), `screens/` (screenshots the notes point to), older plans and comparisons |
| `.github/workflows/build-mobile.yml` | The phone build button: Android `.apk`; iPhone built for the simulator (TestFlight needs the owner's Apple certificates) |
| `.github/workflows/build-desktop.yml` | The desktop build button: Mac `.dmg` and Windows `.exe`; tick "publish" for a public release |
| `.github/workflows/deploy-coder.yml` | The deploy button (Claude may press it when the owner says deploy): "live" (gofarther.dev, from `main` only), "test" (the copy at test.gofarther.dev) or "jessica" (the copy at jessica.gofarther.dev) |
| `.github/workflows/make-signing-key.yml` | The signing key button (owner's press, once): makes the key the agent's code is signed with, saves the private half as the secret `AGENT_SIGNING_KEY` (never shown), shows the public half; see "Signed agent updates" in `coder/README.md` |
| `.github/workflows/test-windows.yml` | The Windows test button: runs the local runner's real commands on a Windows machine (Git Bash, PowerShell 7, Windows PowerShell 5.1), or, with the suite `places`, the desktop app and the new layout on a real Windows desktop; the suite `own-dry` runs kept chats and local Gloopy in the real app; deploys nothing, no AI call |
| `.github/workflows/test-mac.yml` | The Mac test button: computer control on a real Mac screen (TextEdit driven through the real `computer-mac.jxa`, `coder/desktop/test/mac-computer-live.mjs`); the suite `own-dry` runs kept chats and local Gloopy in the real app; deploys nothing, no AI call |
| `.github/workflows/check-coder-image.yml` | Builds and tries the cloud machine's image when `coder/container/**` changes on a branch; deploys nothing |
| `.github/workflows/test-grok-search.yml` | One paid test call to Grok's web search (`.github/scripts/grok-search-test.mjs`); the owner's press only |
| `.github/workflows/list-old-stuff.yml` | Lists what is left of the old app (read-only) |
| `.github/workflows/delete-cloud-chats.yml` | Lists (default) or, when the box says DELETE, deletes the cloud chats' records and Fly-only records in the bucket `gofarther-coder` (`coder/delete-cloud-chats.mjs`); never local chats or account settings |
| `.github/workflows/delete-local-chats.yml` | Lists (default) or, when the box says DELETE, deletes the old local chats' records in the bucket `gofarther-coder`, from before their history was kept on the computer (`coder/delete-local-chats.mjs`); never the small record of a chat kept on its computer, cloud chats or account settings |
| `.github/workflows/delete-cloud-memory.yml` | Lists (default) or, when the box says DELETE, deletes the old cloud memory in the bucket `gofarther-coder`: each account's `coder/<uid>/memory/` and `coder/<uid>/instructions/` (`coder/delete-cloud-memory.mjs`); never chats, settings or the per-folder permission rules in `coder/<uid>/rules/` |
| `.github/workflows/delete-accounts.yml` | Lists (default) or, when the box says DELETE, deletes every Coder account's data in the bucket `gofarther-coder`: each `coder/<uid>/` folder, the per-person records in Coder's top-level folders, the share records `coder-shared/<id>.json` and `coder-feedback/` (`coder/delete-accounts.mjs`); keeps app-wide config, the voice samples in `coder-shared/voice-samples/` and everything outside Coder's keys |
| `.github/workflows/delete-old-stuff.yml` | Deletes the old app's named Workers, sites, storage and branches (lists in `.github/old-stuff/`); runs only on `main` when the box says DELETE OLD APP, and the run fails if anything is left |

How Coder works and how GitHub is set up: `coder/README.md`.

## Rules

- **Spending:** no paid run or model call without the owner's approval. Coder
  is free for now and open to any account (owner, 2026-12-24: `everyone` in `CODER_USERS`; without that word, only the emails listed).
- **Presses:** Claude may run workflows itself when the owner asks (owner, 2026-11-05: "delete that rule, u can do it"). The deletion workflows still need the owner's word for each run.
- **Git:** work on the designated branch. Merge to `main` only when the owner
  says so. No pull request unless asked.
- **Live data:** stored data from the old app (R2 site files, Neon databases,
  Supabase ledger) is kept. Delete none of it without the owner's word.
- **Secrets:** never read or print a secret's value. The owner types secrets in
  themselves.
- **Never write GitHub's skip-CI marker** anywhere, not even while explaining it.
- **Show UI changes as screenshots in the chat.** The owner directs the design.
- **Test everything in the browser** (owner, 2026-11-08: "we need to test everything in the browser bro, pls, remember that"): every feature and fix is tried live on gofarther.dev in the browser, with Grok. Live tests are recorded on video and sent to the owner; once that thing is done, its recording is deleted (owner, 2026-12-16; replaces "no recordings" of 2026-11-12). Automated tests and checks on Claude's side are not enough on their own.
- **Every change ships with tests**, an owner-notes entry and a push.
