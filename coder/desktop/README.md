# Go Farther for Mac and Windows

The desktop app (owner, 2026-11-06). Like Claude's desktop app, it is
gofarther.dev in its own window, so every feature built on the site is in the
app at once. On top: its own icon and window, a menu with the usual shortcuts
(copy and paste on a Mac need it), one window only, links to other sites open in
the browser, GitHub's sign-in pages stay inside (Connect GitHub must come back
to the app), a small "Can't reach Go Farther" page when offline. The page hides
its "Download for Mac / Windows" buttons inside the app.

| File | What it is |
|---|---|
| `main.js` | The app: window, menu, link rules, permissions (only notifications and copying) |
| `links.js` | Which addresses stay in the app; which may open in the browser |
| `offline.html` | The page shown when there is no internet |
| `route.js` | Gloopy's browser through this computer (2026-11-11): the link to Gloopy's computer, each connection opened from here, never to a private or VPN address |
| `updater.js` | Automatic updates (2026-12-03): checks GitHub Releases on launch, every four hours and from "Check for Updates…"; downloads when the page's "Download update" is clicked, then restarts |
| `whats-new.js`, `release-notes/` | What's new after an update (2026-12-15): one notes file per version (`release-notes/<version>.md`, lines starting `Fixed:` or `New:`), bundled into the app; after the app's own version went up (never for the agent's over-the-air updates) they show in the voice view, not Coder (2026-12-20): the update icon in the left menu with its dot, a "What's new ›" tab in its panel and the box "What's new in Go Farther <version>" beside it, opened by itself once, kept until Got it; "See all updates" opens the GitHub releases page. Coder's `/changelog` lists them all. Publishing stops if the version's file is missing (`node whats-new.js --check <version>`) |
| `build/entitlements.mac.plist` | What a signed Mac app may do (JIT for Electron, the microphone for dictation) |
| `preload.js` | What the page may ask of the app: only the link's start, stop, nudge and status (for gofarther.dev's own pages) |
| `build/icon.png` | The GF icon (the Mac and Windows icons are made from it) |
| `test/` | `npm test` |

Run it here: `npm install`, then `npm start`. To try it against the test copy:
`GOFARTHER_HOME=https://test.gofarther.dev/ npm start` (only a gofarther.dev address is taken).

Build it: the **build desktop apps** button in GitHub Actions makes
`GoFarther-mac.dmg` and `GoFarther-windows.exe` on GitHub's Mac and Windows
machines (free: the repository is public). Tick "publish" to put them in a
public release for the front page's Download buttons.

Until the signing secrets below are added: signing needs the Apple Developer Program ($99 a year) and,
optionally, a Windows code-signing certificate. Until then the Mac asks once in
System Settings → Privacy & Security → "Open Anyway", and Windows shows
"Windows protected your PC" → More info → Run anyway.

## Saved environments (2026-12-11)

The environment button under the message box lists This computer and the saved environments (`envs.js`, kept in
`userData/local-envs.json`). Each holds a name, folders (the first is the chat's working folder, the others are added
like `/add-dir`) and environment variables, encrypted with the system keychain (Electron `safeStorage`) and opened only
in the main process when a chat's runner starts. Only chats started from an environment get its variables, and a name
already in the environment the runner starts with keeps its own value (`withEnvVars` in `container/coder-local.mjs`).
None are made automatically. The choice is made before the first message and stays with the chat.

**Description and Network access (2026-12-14).** An environment may also hold a one-line `description` (shown under its
name in the menu, in its tooltip and in the chat's environment card) and `network`: `{ mode: "full" | "limited" | "none",
sites }`. One saved before has neither and is Full. `envs.js` checks the sites (a host name or `*.domain`; no scheme, no
path) and refuses the save with the reason. `local.js` sends a Limited or None setting to the runner in `init`, and ends a
runner whose `ready` doesn't echo the mode (an older agent that can't limit the network). The runner enforces it
(`container/coder-envnet.mjs`): the sandbox on with exactly the sites (another site asks; None: refused), web fetch asking
for a site off the list, web search asking first (None: both refused), `/sandbox` unable to loosen it. On Windows the
sandbox doesn't run, so only the web tools are limited; the form and the chat say so. `local:info` carries `envNet: true`
so the page shows the two fields only to an app that keeps them.

## ripgrep, shipped with the app (2026-12-06)

Grep and Glob run on ripgrep, which a normal Mac or Windows PC doesn't have, so the app
brings its own, like the reference app. `npm run dist:mac` / `dist:win` first run
`fetch-ripgrep.js`, which downloads the official ripgrep 14.1.1 release files
(BurntSushi/ripgrep on GitHub: Mac arm64 and x64, Windows x64), checks each against the
SHA-256 pinned in `ripgrep.js` (a mismatch stops the build) and unpacks `rg` into
`ripgrep/<os>/<arch>/` (not committed). electron-builder copies that folder into the app's
Resources (`extraResources`, outside the asar so it can run; on the universal Mac app both
copies are listed in `x64ArchFiles`). The app passes the right one to the runner as
`CODER_RIPGREP_PATH`. Size: about +9.5 MB unpacked on the Mac (two copies), +5.4 MB on
Windows; about +4 MB and +2 MB in the downloads. An app from before has no copy: the
runner uses the `rg` on PATH, as before. `USE_BUILTIN_RIPGREP=0` uses the one on PATH.

## Git, shipped with the Windows app (2026-12-14)

A Windows PC often has no git, and picking a GitHub repository then failed with a wrong "Connect GitHub" message. The
Windows app now carries **MinGit 2.56.1.2** (Git for Windows' minimal copy made for apps to ship). The build's Windows
step runs `fetch-mingit.js`, which downloads `MinGit-2.56.1.2-64-bit.zip` from Git for Windows' release
`v2.56.1.windows.2`, checks it against the SHA-256 pinned in `git-path.js` (a mismatch stops the build) and unpacks it
into `mingit/x64/` (not committed); electron-builder copies that into the Windows app as `resources/git/`
(`build.win.extraResources`). The Mac app carries no git. Size: about +124 MB installed, about +35 MB in the installer.

Which git runs (`git-path.js`, looked at afresh every time, so installing git while the app is open works at once):
the person's own git first (a `git.exe` on PATH, then `%ProgramFiles%\Git\cmd` and `%LocalAppData%\Programs\Git\cmd`,
which PATH can miss right after an install), else the carried copy, else none. Clones, fetches, worktrees, the Changes
pane and environment clean-up all use the chosen one. Only when the carried copy is chosen does its `cmd` folder go first
on the runner's PATH (and `CODER_GIT_BUNDLED=1` tells the runner), so the agent's own git commands find it; it is never put
on the system PATH and writes no system-wide settings (its settings file is inside the app). MinGit has no bash, so with
only the carried copy the AI's commands run in PowerShell, and Coder is told so. None of Coder's own git commands can open
Git Credential Manager's sign-in window (`GCM_INTERACTIVE=never`, no terminal prompt; commands with the app's GitHub token
also set `credential.helper` to nothing). A failed clone now says what happened: git missing, GitHub refused, or git's
own reason.

Licence: Git and Git for Windows are GPLv2 (with GPL-3.0 and LGPL parts inside MinGit). Since 2026-12-14 we host the
complete corresponding source ourselves: `mingit-sources.json` pins one source package per package in MinGit's
`etc/package-versions.txt`, the publish job uploads them once per MinGit version to the release `mingit-source-<version>`
(`fetch-mingit-source.js`, SHA-256 checked), and gofarther.dev/download/git-source lists them with the written offer
(support@gofarther.dev). Both desktop apps ship `THIRD-PARTY-NOTICES.txt` (every package and program the app carries;
made by `node make-notices.mjs` in `coder/`) next to MinGit's own licence files. The inventory: `docs/licenses.md`.

## npm and uv, shipped with both apps (2026-12-14)

Most "On this computer" connectors start as `npx -y <package>` or `uvx <package>`, and a new Mac or Windows PC has
neither. Both apps now carry:

- **npm 11.21.3**, run by the app's own Node (Electron 44.10.2 carries **Node 24.22.2**). `fetch-tools.js` downloads
  `npm-11.21.3.tgz` from the npm registry, checks it against the registry's SHA-512 (pinned in `tool-path.js`; a mismatch
  stops the build) and unpacks it into `node-dist/<os>/lib/node_modules/npm`, then writes three launchers into
  `node-dist/<os>/bin`: `node`, `npm` and `npx` (Mac: small sh scripts; Windows: `.cmd` files). Each starts the app's own
  program (`Go Farther.app/Contents/MacOS/Go Farther`, `Go Farther.exe`), found from the launcher's own place, with
  `ELECTRON_RUN_AS_NODE=1`, the same way VS Code's `code` command does. The app carries it as `resources/node`.
- **uv 0.13.12 with uvx**, from astral-sh/uv's releases, each file checked against its SHA-256 (pinned in `tool-path.js`).
  The Mac app carries the Apple-chip and the Intel copy (`resources/uv/mac/arm64`, `…/x64`) and uses the one for its Mac;
  Windows carries `uv.exe` and `uvx.exe` (`resources/uv/win/x64`). uv fetches Python into its own usual folders the first
  time a connector needs it.

Which one a connector gets is chosen each time a connector starts (`coder/container/local-tools.mjs`): the person's own
`npx` / `uvx` on the connector's PATH (on a Mac that PATH already holds the login shell's, so Homebrew, nvm, volta and
the like set up in the shell profile are seen), else one in the usual install folders PATH can miss (Homebrew,
`/usr/local/bin`, volta, nvm's newest, `~/.local/bin` and `~/.cargo/bin`; on Windows `%ProgramFiles%\nodejs`,
`%AppData%\npm`, Volta, `%USERPROFILE%\.local\bin`, WinGet's links), else the app's own copy. Any folder added goes at the
**end** of that connector's PATH, so a person's own tools always win. Coder's own agent and the AI's commands are
unchanged: `local.js` tells the runner where the copies are (`CODER_BUNDLED_NODE_BIN`, `CODER_BUNDLED_UV_BIN`), and the
runner never passes those names on.

npm keeps its cache and global installs in the person's usual places, never inside the app (read-only on a Mac): the cache
is npm's default (`~/.npm`, Windows `%LocalAppData%\npm-cache`); the launchers set `npm_config_prefix` (unless the person
set one) to `~/.npm-global` on a Mac and `%AppData%\npm` on Windows. A connector package that needs a newer Node than
24.22.2 will say so; the person's own Node is used whenever they have one.

When a connector's program isn't installed at all (Docker, say), the connector's status, `/mcp` and the Connectors page
say "This connector needs Docker, which isn't installed on this computer. Get it from https://www.docker.com/get-started,
then use Reconnect." (Node.js: nodejs.org; Python: python.org/downloads; any other program by its name.) A bare command is
looked up before it is started; a failure afterwards is read from Node's ENOENT, cmd.exe's "not recognized", or exit code
127 / 9009.

Size: about +35 MB in the Mac `.dmg` and `.zip` (+81 MB installed: npm 12 MB, the two uv copies 69 MB) and about +13 MB in
the Windows installer (+46 MB installed). Licences: npm is Artistic-2.0 (its 143 bundled packages are MIT, ISC, BlueOak,
Apache-2.0, BSD and others, each licence file shipped with it); uv is MIT or Apache-2.0. Both are in
`THIRD-PARTY-NOTICES.txt` (`node fetch-tools.js licenses` writes `licenses/npm-*` for `make-notices.mjs` after a version
change).

## Automatic updates (2026-12-03)

Like Claude's desktop app: the app checks for a new version when it starts, every
four hours, and when you pick **Check for Updates…** (the **Go Farther** menu on a
Mac, **Help** on Windows). The source is the newest release that the **build
desktop apps** button published (tick "publish"). Each build is numbered
`0.1.<run number>`, and the release carries `latest.yml`, `latest-mac.yml`,
`GoFarther-mac.zip` and the `.blockmap` files the updater reads.

The page is told through `window.gofartherDesktop.update` (gofarther.dev's own
pages only): `status()` gives `{ state: none | available | downloading | ready,
version, percent, manual }`, `onStatus(fn)` hears each change, and `install()`
downloads and restarts. The "Download update" item at the bottom left of the
page is only a mockup so far (waiting for the owner's approval).

- **Windows:** downloads the new installer, then restarts into it.
- **Mac, signed:** the same, in place.
- **Mac, unsigned:** a Mac app can only replace itself when it is code-signed
  (Squirrel.Mac checks the signature). An unsigned build's item opens the
  release download page instead, and you install the new `.dmg` by hand.

## Signing (2026-12-03)

The build button signs each app when its secrets are in GitHub, and skips that
part when they are not (the build then stays unsigned, as before). Signed, the
Mac app updates itself in place and opens with no "Open Anyway"; Windows stops
showing the SmartScreen warning ("Windows protected your PC").

Notarizing the Mac app reuses the App Store Connect key the phone build already
has (`APPLE_TEAM_ID`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER_ID`,
`APPLE_API_KEY_P8`), so no Apple ID or app-specific password is needed. Only
four new secrets:

| Secret | What it is |
|---|---|
| `CSC_LINK` | The Mac "Developer ID Application" certificate, as a base64 `.p12` |
| `CSC_KEY_PASSWORD` | The password you gave the `.p12` when you exported it |
| `WIN_CSC_LINK` | The Windows code-signing certificate, as a base64 `.pfx` |
| `WIN_CSC_KEY_PASSWORD` | The `.pfx` file's password |

You type these in yourself; nobody else needs to see them.

### 1. Export the Mac certificate (.p12)

1. On the Mac where the certificate was made, open **Keychain Access**
   (Applications → Utilities).
2. On the left pick the **login** keychain, and at the top the **My
   Certificates** tab.
3. Find **Developer ID Application: <your name> (<team ID>)**. Click the ▸ arrow:
   a private key must be under it. (If there is none, the certificate was made
   on another Mac; export it there, or make a new one at
   developer.apple.com → Certificates → + → Developer ID Application.)
4. Right-click the certificate (not the key) → **Export "Developer ID
   Application: …"**.
5. File Format: **Personal Information Exchange (.p12)**. Save it as
   `developer-id.p12` on the Desktop.
6. Type a new password for the file twice. This is `CSC_KEY_PASSWORD`. Then
   your Mac's login password if it asks.

### 2. Export the Windows certificate (.pfx)

If your certificate came as a `.pfx` file already, skip to step 3.

1. On the Windows PC where it is installed, press Start, type
   **certmgr.msc** and press Enter.
2. Open **Personal → Certificates**, and find your code-signing certificate
   (Intended Purposes: Code Signing).
3. Right-click it → **All Tasks → Export…** → Next.
4. Pick **Yes, export the private key** → Next. (If that choice is greyed
   out, see "Certificates that cannot be exported" below.)
5. Pick **Personal Information Exchange – PKCS #12 (.PFX)**, tick **Include all
   certificates in the certification path if possible** → Next.
6. Tick **Password**, type a new password twice (this is
   `WIN_CSC_KEY_PASSWORD`) → Next.
7. Save it as `codesign.pfx` on the Desktop → Next → Finish.

**Certificates that cannot be exported.** Since June 2023, new Windows
code-signing certificates (OV and EV) must have their private key on a hardware
USB token (for example a SafeNet/YubiKey token) or in a cloud signing service
(for example Azure Trusted Signing, DigiCert KeyLocker, SSL.com eSigner). Those
keys cannot leave the token or service, so there is no `.pfx` to export, and the
`WIN_CSC_LINK` way does not work for them. A cloud service needs its own setup in
the workflow (tell Claude which one you have); a USB token only signs on the
computer it is plugged into. Older certificates bought as a file can be
exported as above.

### 3. Turn each file into base64 (one long line of text)

- **Mac** (Terminal): `base64 -i ~/Desktop/developer-id.p12 | pbcopy`. The text
  is now copied; paste it as `CSC_LINK`.
- **Windows** (PowerShell):
  `[Convert]::ToBase64String([IO.File]::ReadAllBytes("$env:USERPROFILE\Desktop\codesign.pfx")) | Set-Clipboard`.
  Paste it as `WIN_CSC_LINK`.

### 4. Add each secret in GitHub

1. Open https://github.com/canias7/isibi-app/settings/secrets/actions.
2. Click **New repository secret**.
3. Name: `CSC_LINK`. Secret: paste the Mac base64 text. Click **Add secret**.
4. Again for `CSC_KEY_PASSWORD` (the `.p12` password), `WIN_CSC_LINK` (the
   Windows base64 text) and `WIN_CSC_KEY_PASSWORD` (the `.pfx` password).
5. Delete the `.p12` and `.pfx` files from the Desktop (keep a copy somewhere
   safe, such as a password manager).

Then press **build desktop apps** with "publish" ticked. The run's log says for
each app whether it was signed, notarized, or built unsigned.
