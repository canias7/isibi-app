# Licences: everything Coder ships (2026-12-14)

**This is not legal advice.** It is an engineering inventory, written so a lawyer can check it quickly. Before charging
for Coder, have a lawyer review it (see the end).

## The short version

- Almost everything Coder ships is under **permissive** licences (MIT, ISC, BSD, Apache-2.0, BlueOak, Python-2.0, 0BSD,
  CC0). These only ask for the copyright and licence text to travel with the app. Coder now ships a complete notices file
  in both desktop apps, both phone apps and on the page.
- The one **strong copyleft** part is **MinGit** inside the **Windows** app: Git is GPLv2, and inside MinGit there are
  GPLv3 programs (bash, coreutils, grep, sed, gawk, findutils, diffutils, readline, docx2txt-rs) and LGPL libraries (gmp,
  mpfr, libiconv, libintl, libxcrypt, libunistring, libtasn1, libidn2, gettext). These require that we give the
  **complete corresponding source** of exactly what we ship. A link to someone else's copy (GPLv2 §3(c)) is only allowed
  for non-commercial distribution, so once Coder is sold we must offer it ourselves. That is now built (below), plus a
  written offer as a backup.
- We **do not change** any of these programs and we only **run** MinGit as a separate program (we don't link it into our
  code). That keeps the GPL to MinGit itself: Coder's own code stays ours.
- **Electron** carries **FFmpeg** (LGPL-2.1) as a separate library file. That is the normal Electron set-up and
  is generally fine; see the table.

## MinGit: the source we host

The Windows app carries MinGit 2.56.1.2 (`MinGit-2.56.1.2-64-bit.zip`, release `v2.56.1.windows.2`, SHA-256
`e9a9cad9…6f30d28`). MinGit's own `etc/package-versions.txt` lists 61 packages. "Complete corresponding source" means the
source of every one of them at exactly that version. Packages are built from **source packages** (a recipe, the patches
and the upstream source archive). Several packages come from one source package (for example `git`, `git-gui`, `gitk`,
`git-credential-wincred` all come from `mingw-w64-git`), so 61 packages need **50 source files, 703 MB**.

Where each comes from (all 50 were downloaded and checked from here on 2026-12-14):

- **6 built by Git for Windows itself**, from its own package repository's releases
  (`github.com/git-for-windows/pacman-repo/releases/download/<date>/…`): `bash 5.3.020-1`, `mingw-w64-curl 8.23.0-3`
  (curl-winssl, curl-openssl-alternate), **`mingw-w64-git 2.56.1.2-1`** (holds Git's own source,
  `git-v2.56.1.windows.2.tar.gz`), `mingw-w64-git-credential-manager 3.1.0-1`, `mingw-w64-git-extra 1.1.729.489bfc71c-1`,
  `msys2-runtime 3.6.12-1` (Git for Windows' fork, 148 MB, the biggest file). Which ones Git for Windows builds was read
  from its repository's `*.versions.json` files.
- **44 from MSYS2**, `repo.msys2.org/msys/sources/` and `repo.msys2.org/mingw/sources/`: coreutils, dash, diffutils,
  filesystem, findutils, gawk, gcc (for gcc-libs), gettext (libintl), gmp, grep, heimdal, libcbor, libfido2, libiconv,
  libxcrypt, mpfr, ncurses, openssh, openssl, pcre2, readline, rebase, sed, sqlite, zlib, and the mingw-w64 brotli,
  ca-certificates, docx2txt-rs, expat, gcc (libgcc, libstdc++, cc-libs), gettext, libffi, libiconv, libidn2, libpsl, libssh2
  (libssh2-wincng), libtasn1, libunistring, nghttp2, openssl, pcre2, winpthreads, zlib, zstd.

The full list, with each file's address, SHA-256, size, licence and the packages it covers, is
`coder/desktop/mingit-sources.json`. A test checks that every package in MinGit's list is covered exactly once and that
the pin matches the one the build uses.

What could not be reached from Claude's sandbox: GitHub's release **pages** and API (403), so the list of Git for
Windows' releases was read through `git ls-remote` and its repository's files instead; the **downloads** themselves
worked.

**How it is hosted.** The publish job of the "build desktop apps" button (`.github/workflows/build-desktop.yml`) runs
`coder/desktop/fetch-mingit-source.js`: it downloads every file from its pinned address, refuses any other bytes, and
attaches them (plus `SHA256SUMS.txt` and `README.txt`) to their own GitHub release, `mingit-source-2.56.1.2`. That release
is made **once per MinGit version** (a later build sees it complete and skips the step), is never deleted, and is not marked
"latest", so the updater and the download links never see it. If the step fails, no installers are published.

Why one release of its own and not a copy on every installer release, as first proposed: 703 MB would be uploaded on
every build, and the source has to stay up as long as any copy of that app is out there (three years for the written
offer), while installer releases can come and go.

**On gofarther.dev:** `https://gofarther.dev/download/git-source` lists every file (versions, licences, sizes, SHA-256,
the original address) and carries the written offer. `/download/git-source/<file>` sends the browser on to the file in our
own release (`coder/src/coder-git-source.mjs`). The link we give is gofarther.dev's; the download itself then comes from
GitHub. If you want the download bar to show gofarther.dev too, the same files can be copied to our storage like the
installers (703 MB, within the free storage) — say if you want it.

**Nothing is uploaded yet.** The files go up on the next build with "publish" ticked. Until then the per-file links on
the page answer "not found" from GitHub, and the page's "original" links (MSYS2 and Git for Windows) work.

**The written offer** (in `THIRD-PARTY-NOTICES.txt` and on the page): for at least three years after we last distribute
that version, to any third party, a complete machine-readable copy of the source on a medium customarily used for software
interchange, for no more than our cost of physically distributing it; write to **support@gofarther.dev**. That mailbox
must exist and be read.

**When MinGit is updated**, `mingit-sources.json` must be made again from the new MinGit's `etc/package-versions.txt`
(the test fails if the pin and the list disagree).

## The inventory

"Meets it" is about Coder as of this change. Licence names are SPDX.

### Desktop app (coder/desktop; Mac and Windows)

| Component | Version | Licence | What it asks | Meets it? | Fix / note |
|---|---|---|---|---|---|
| Electron (with Node.js) | 44.10.2 | MIT | Notice | Yes | electron-builder ships `LICENSE.electron.txt` next to the app; also in our notices file. **Check in the next build** that `LICENSE.electron.txt` and `LICENSES.chromium.html` are inside both apps |
| Chromium (inside Electron) | Electron's | BSD-3-Clause and many others | Notices | Yes, via `LICENSES.chromium.html` | same check |
| FFmpeg (inside Electron, `ffmpeg.dll` / `libffmpeg.dylib`) | Electron's | **LGPL-2.1-or-later** | Notice; may be replaced by the user (it is a separate file, so yes); source of the library available | Mostly | The source is Chromium's public FFmpeg; to be thorough, the lawyer can say whether to add it to the written offer. Electron's FFmpeg includes H.264/AAC decoders: patent licensing is a separate question for the lawyer |
| @xterm/xterm, @xterm/addon-fit | 5.5.0, 0.10.0 | MIT | Notice | Yes (new notices file) | — |
| electron-updater, builder-util-runtime, debug, ms, fs-extra, graceful-fs (ISC), jsonfile, universalify, js-yaml, lazy-val, lodash.escaperegexp, lodash.isequal, semver (ISC), tiny-typed-emitter | see lockfile | MIT / ISC | Notice | Yes (new) | — |
| argparse | 2.0.1 | Python-2.0 | Notice | Yes (new) | — |
| sax | 1.6.1 | BlueOak-1.0.0 | Notice | Yes (new) | — |
| node-pty, node-addon-api | 1.1.0, 7.1.1 | MIT | Notice | Yes (new) | — |
| winpty, ConPTY/OpenConsole (inside node-pty, Windows) | node-pty's | MIT | Notice | Yes (new) | — |
| uiohook-napi, node-gyp-build (voice mode's key, 2026-12-17, branch helper-voice-1217) | 1.5.5, 4.8.4 | MIT | Notice | Yes (in the notices file) | — |
| libuiohook (inside uiohook-napi's `uiohook_napi.node`) | uiohook-napi's | **LGPL-3.0-or-later** | Notice; may be replaced by the user (a separate file, unpacked from app.asar, so yes); source available | Mostly | Named in the notices file with where its source is; the lawyer can say whether to add it to the written offer, as for FFmpeg |
| ripgrep (`rg`) | 14.1.1 | MIT OR Unlicense (Rust crates MIT/Apache-2.0) | Notice | Yes (new) | — |
| npm (`resources/node`, both systems, since 2026-12-14) | 11.21.3 | **Artistic-2.0**; its 143 bundled packages MIT, ISC, BlueOak-1.0.0, Apache-2.0, BSD-2/3-Clause, CC0-1.0, CC-BY-3.0 (spdx-exceptions, data only) | Notice; Artistic-2.0 allows unmodified redistribution with the licence | Yes | Shipped unmodified with its own `LICENSE` and every bundled package's licence file; listed package by package in our notices (`coder/desktop/licenses/npm-packages.json`) |
| uv and uvx (`resources/uv`, both systems, since 2026-12-14) | 0.13.12 | MIT OR Apache-2.0 (Rust crates MIT/Apache-2.0 and other permissive) | Notice | Yes | In our notices; source https://github.com/astral-sh/uv/tree/0.13.12 |
| xterm web-links addon (vendored) | not recorded | MIT | Notice | Yes (new) | Record its version |
| pdf.js in the agent code (`coder/container/vendor/pdfjs`) | 6.5.438 | Apache-2.0; cmaps BSD-3-Clause | Licence text, keep notices | Yes (its LICENSE travels with it; also in our file) | — |
| The agent code (`coder/container`, also downloaded by the app) | ours | ours | — | — | No third-party npm packages |
| **MinGit** (Windows only) | 2.56.1.2 | **GPL-2.0** + GPL-3.0 / LGPL / MIT / BSD / Apache parts | Notices; **complete corresponding source** or a written offer | **Yes, after the next publish** | Built above. Before: the notice only linked to Git for Windows' source, which is not enough for a paid product |

The notices file was only in the Windows app and only covered MinGit. It now lists every package and program above and
ships in **both** desktop apps (`package.json` build.extraResources).

### Phone app (coder/mobile; iPhone and Android)

| Component | Version | Licence | What it asks | Meets it? | Fix / note |
|---|---|---|---|---|---|
| @capacitor/core, android, ios, app, browser | 8.5.3 / 8.1.2 / 8.0.5 | MIT | Notice | Yes (new) | — |
| tslib | 2.9.1 | 0BSD | Nothing | Yes | — |
| Capacitor for iOS (capacitor-swift-pm, with its Cordova layer) | 8.5.3 | MIT; Cordova parts Apache-2.0 | Notice; Apache text | Yes (new) | — |
| Apache Cordova for Android | 14.0.1 | Apache-2.0 | Licence text, keep NOTICE | Yes (new) | — |
| AndroidX libraries, Kotlin standard library | see notices | Apache-2.0 | Licence text | Yes (new) | — |

Before this change the phone apps shipped no notices at all. `coder/mobile/www/THIRD-PARTY-NOTICES.txt` is now copied
into both apps by `cap sync`. Optional later: a "Licences" line in the app's settings that opens it (nice to have, not
required).

### The page (coder/public, sent to browsers)

| Component | Version | Licence | What it asks | Meets it? | Fix / note |
|---|---|---|---|---|---|
| xterm.js + fit, web-links, search addons | not recorded | MIT | Notice | Yes (headers kept in the files; and the new `/third-party-notices.txt`) | Record versions |
| pdf.js (legacy build) | 4.10.38 | Apache-2.0 | Licence text | Yes (`/vendor/pdfjs/LICENSE.txt`) | — |
| Simple Icons logos | — | CC0-1.0 | Nothing | Yes | Trademarks stay their owners' |
| DM Sans (Fontsource build) | 5.3.1 | OFL-1.1 | — | Yes | The app's font, `public/landing/dm-sans.woff2`, and the same file in `desktop/vendor/` and `mobile/www/`; its licence is beside each |
| Geist Mono | — | OFL-1.1 | — | Yes | Served by Google Fonts, not by us |
| Libraries people's own pages load from CDNs (SheetJS, Chart.js…) | — | various | — | Not ours to ship | Loaded from the CDNs by the person's page |

### The Worker (coder/src, coder/worker.js)

No npm packages (the lockfile is empty) and it is not handed to anyone: it runs on Cloudflare. Nothing to do. The paused
cloud image (`coder/container/Dockerfile`: Ubuntu packages, Playwright, language servers) is only run by us, never handed
out; if cloud chats come back, nothing in it is AGPL, but recheck then.

### Red flags

1. **MinGit (GPL/LGPL)**: was not compliant for a paid product (link only). Fixed by hosting the source plus the written
   offer; becomes complete on the next "publish" build.
2. **No notices in the Mac app or the phone apps** before this change. Fixed.
3. **FFmpeg in Electron (LGPL-2.1, with H.264/AAC)**: common practice, low risk; ask the lawyer.
4. **Unknown versions**: the vendored xterm files on the page and in the desktop app don't record their version. Not a
   licence problem (all MIT), just bookkeeping.
5. No AGPL anywhere. No package with an unknown licence.

## Keeping it current

- `node make-notices.mjs` (from `coder/`, after `npm ci` in `desktop/` and `mobile/`) writes the three notices files
  from the lockfiles and each package's own licence file. Programs that are not npm packages (Electron, ripgrep, MinGit,
  npm, uv, pdf.js, AndroidX…) are listed in that script; add one there when you add one to an app. npm's own bundled
  packages come from `coder/desktop/licenses/npm-packages.json`, made by `node fetch-tools.js mac && node fetch-tools.js
  licenses` in `coder/desktop/` (do it again whenever the pinned npm changes; a test checks the version matches).
- `node make-notices.mjs --check` fails when a file no longer names every package in its lockfile. The same check runs in
  Coder's tests (`test/git-source-1214.test.mjs`), so a dependency added without regenerating the notices fails the tests.
  It is not added to the build commands themselves: the tests already run before every build.

## What to do before charging

1. **Create the support@gofarther.dev mailbox** and make sure someone reads it (the written offer names it).
2. Press "build desktop apps" with **publish** ticked once, then check that `gofarther.dev/download/git-source` links all
   work and that both apps contain `THIRD-PARTY-NOTICES.txt`, `LICENSE.electron.txt` and `LICENSES.chromium.html`.
3. Rebuild the phone apps so they carry the notices file.
4. **Lawyer review** of this file, the written offer's wording, FFmpeg/codec patents, and Coder's own Terms (which should
   say that third-party parts are under their own licences, and that the GPL parts may be shared and changed under the GPL
   — a paid licence for Coder must not take those rights away).
5. Keep the `mingit-source-*` releases up for at least three years after the last download of an app that carried that
   MinGit.
