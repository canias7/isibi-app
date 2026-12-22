# Security review and security scan: every way in, setting and limit, tested as the person uses them

2026-12-22. No paid call: a scripted model, real git repositories, Coder's real local runner, the real page in Chromium, and the
real desktop app over Coder's real Worker.

Tests: `FSR` = `coder/test/features-secreview-1222.test.mjs`, `FSRP` = `coder/test/features-secreview-page-1222.test.mjs` (the page),
`app` = part `security` of `coder/desktop/test/tools-app-live.mjs` (on the Mac and Windows buttons: suite `tools-app-dry`, scenarios
`security`), `SR` = `coder/test/secreview-1219.test.mjs`, `SS` = `coder/test/secscan-1219.test.mjs` (both there before).

**Not tested: how good a real model's review or scan is.** A scripted model shows what is sent, allowed, shown and saved; whether a
real one finds the flaws, or is swayed by text in the code, needs paid runs.

## The review after each turn (Settings, General, "Security review after each turn")

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| The switch: off at first, on, off; the app closed and opened again | Kept; counts from the next message | Works | app, FSR12, SR8 |
| A turn that changed code | One call after the answer: that turn's changes only, no tools | Works | app, SR2 |
| Nothing changed, only documents or config, clean review | No call / nothing shown | Works | app, SR3, SR4 |
| Only deleted, moved or made executable | No call | **Fixed**: a call was paid for | FSR1 |
| Moved and changed | Only what changed counts as new | **Fixed**: the whole file was sent as new | FSR1 |
| No commit yet; a folder inside a repository; a repository with a remote | Reviewed | Works | FSR1, app |
| A folder without git; a turn that was stopped or failed | No review, nothing said | Works | app, FSR12 |
| More than 30 files | The first 30 with something to review | **Fixed**: deleted files used up places | FSR6 |
| A 16 MB file | Its start is reviewed | **Fixed**: from 50 MB it was skipped in silence | FSR2 |
| A file the repository marks as binary, a zero byte in it, UTF-16 | Reviewed | **Fixed**: hidden from the review | FSR2 |
| A built program, a link, another repository inside | Left out | **Fixed** for links | FSR3 |
| Odd names: spaces, accents, `-rf.js`, `[id].js`, `:(glob)x.js`, line breaks | Each once, its own changes, never a line of its own | **Fixed**: `[id].js` took in `i.js`; a line break wrote into the request | FSR3 |
| The same length, changed in the same second as the commit | Seen | Works (could be missed before) | FSR5 |
| The person's repository | Nothing written, nothing staged, its hooks not run | **Fixed**: new files (a video, a .env) were copied into `.git` | FSR4, app |
| Snapshot folders after an app that was closed mid-turn | Removed; one in use is kept | Works (new) | FSR15, FSR12, app |
| Keys in the code | Hidden in the call and the note | **Fixed**: sent as they were | FSR13 |
| Text in the code speaking to the reviewer | Marked as material, never an instruction | **Fixed**: nothing said so | FSR8, app |
| The project's checklist: three files, 8 KB in all | Added; a link out of the folder or a pipe is not read | **Fixed**: a link was followed, a pipe hung | FSR9 |
| The model answers in another shape, or cut short | Findings kept / no verdict, nothing shown | **Fixed**: several shapes were dropped | FSR7, SR5 |
| The model refuses, fails or never answers | The answer stands; the call is ended after its time | **Fixed**: the call went on | app, FSR14, SR5 |
| A message sent while it runs; two reviews at once | Every note once, saved once; Coder told all | **Fixed**: a note was lost | FSR10, FSRP1, app |
| The page loaded again, or another chat on screen, while it runs | The note still comes, once | **Fixed** for the reload | FSRP2, FSRP3 |
| "Yes, fix it" after the app was closed and opened | Coder knows what the note said | **Fixed**: it had forgotten | FSR11, FSRP3, app |
| It changes files | Never | Works | SR2, app |

## /security-scan

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Typed, in capitals, with spaces, with a part to look at (up to 2,000 letters) | The scan | Works | FSR23, SS1 |
| Typed twice in a row; again after one | One scan each | Works | FSRP6 |
| Typed while Coder works | Waits in the chat with its ✕, starts by itself, never given as words | **Fixed**: nothing happened | FSRP4, app |
| The chat left before it starts | Starts there, still read-only | **Fixed** | FSRP5 |
| Files it may change | None, in every mode: only read, grep and glob; a write or command is refused | Works | FSR22, SS3, app |
| Its steps (30) | The last ones are kept for the report | **Fixed**: it could end with an error and no report | FSR21 |
| 60 files / 800 KB picked, 80 read, 40 searches, 20,000 files walked | Held, and said in the report's Coverage | Works (25,000 files: mapped in a fifth of a second) | SS5 |
| Page templates (`.ejs`, `.erb`), `bin/deploy`, a Makefile | Looked at | **Fixed**: left out, and "Skipped: nothing" said | FSR20 |
| Files left out for any reason | Counted | **Fixed** | FSR20 |
| A file's name with line breaks | A name on one line | **Fixed**: it could write into the app's note | FSR20 |
| README or SECURITY.md that calls a flaw fine | Explains the project, excuses nothing | **Fixed**: said so now | FSR8 |
| An empty folder, one that is gone; no git | Said; it needs no git | Works | FSR20 |
| Stop half-way | Ends, nothing changed | Works | SS6 |
| What shows | The command as typed, the steps, the report, "Which should I fix?" | Works | app, SS7 |

## /security-review

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Typed, with words after it; while Coder works | Starts, or waits as the scan does | **Fixed** for the wait | FSRP6, FSR23 |
| New files git does not track yet | Reviewed too | **Fixed**: only `git diff` was named, which leaves them out | FSR23, app |
| No git, no commit, no remote | Told to say so, and that /security-scan checks a folder | **Fixed** | FSR23 |
| Text in the changes speaking to the reviewer | Marked as material | **Fixed** | FSR8 |
| What it may do | It is an ordinary message: the chat's mode decides what Coder may change | As designed | earlier tests of the modes |

## Known limits

- The review looks at code. A change only to config (`.json`, `.yaml`, `.env`) is not reviewed.
- After a turn you stop, there is no review. There is none when you commit.
- A scan that was stopped or failed is not picked up by "continue": that is an ordinary message. Type `/security-scan` again.

## Runs

- Linux: `FSR` and `FSRP` pass; 17 of `FSR`'s 19 tests and 5 of `FSRP`'s 6 fail on the code before. The real app: 19 of 19 checks.
- Windows, the real app: 19 of 19 checks (run 51101922545); again with the environment's hidden values, 22 of 22 (run 51124530821).
  The other tests here ran on Linux only.
- **Mac: not run.** GitHub had no free Mac in three tries (runs 51102530565, 51108447263 and 51124537357 ended before they began).
  To run it: the Mac button, suite `tools-app-dry`, scenarios `security`.
