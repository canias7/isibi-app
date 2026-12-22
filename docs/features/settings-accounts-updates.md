# Settings, sign-in and accounts, Changes and the terminal, app updates

Checked on 2026-12-22 against stand-ins only: no paid model call, no real account, nothing published. "Before" means a test showed it
wrong on the old code. New tests: `coder/test/changes-terminal-1222.test.mjs` (CT), `coder/test/settings-limits-1222.test.mjs` (SL),
`coder/desktop/test/changes-limits-1222.test.mjs` (CL), `accounts-1222` (AC), `updates-1222` (UP), `terminal-1222` (TM), and the parts
`terminal`, `changes`, `two` and `updates` of the real app's test (`coder/desktop/test/gap-app-live.mjs`, button suite `gapapp-dry`: APP).

The real app's parts (APP): Windows 36 of 36 (run 51091069709); Linux the same parts, all passed; Mac 36 of 36 (run 51095433784).

## Settings

| What | Expected | Result | Test |
|---|---|---|---|
| Every setting on General, each value it takes | Kept, and there after the page opens again | Works | SL2 |
| One past a limit, another kind of value, empty, 200,000 characters | Refused in words; what was saved stays | Works | SL2 |
| Two devices, or several switches at once | Every change is kept | Fixed. Before: the last one saved could undo the others | SL1, SL6 |
| A switch flicked while another is still being saved | Stays as flicked | Works | SL6 |
| A setting that can't be saved | Goes back, and the page says why, though another one was saved after it | Fixed | SL7 |
| Typing in a number box while something else is saved | The words and the cursor stay | Fixed. Before: the box was drawn again and lost them | SL7 |
| Damaged or odd saved settings (`null`, a list, a word) | The usual values, and the next change is saved | Fixed. Before: some gave an error | SL3 |
| An odd request (empty, `null`, a list) | Changes nothing | Fixed | SL3 |
| Keep chats for: 7, 30, 90, 365 days, Forever | Chats past it go; the edge is exact | Works | SL4 |
| Keep chats for: a saved time this version doesn't know | Deletes nothing | Fixed. Before: counted as 30 days, on the server and in the app | SL4, AC6 |
| Light and Dark, the languages (command center) | Kept by the app, told to Coder's page | Works | existing `look`, `voice-settings-1220` |
| The Memory page: another folder picked before the first was read | Only the picked folder's files | Fixed. Before: the first one's files could show, and be saved, under the second | SL9 |
| Settings opened with a typed command, then Esc | Closes | Fixed. Before: Esc went to the chat's box behind it | existing `typed-cmds-1206` TC5 |
| Delete data on this computer | Takes everything of Coder's, the other accounts' put-aside files too | Fixed for the new folder | AC7 |

## Sign-in and accounts

| What | Expected | Result | Test |
|---|---|---|---|
| The emailed code, copied with a space or a dash | Works | Fixed. Before: "wrong code" | SL5 |
| An empty or odd request | Refused in words | Fixed. Before: an error | SL5 |
| Wrong, old and reused codes, too many tries, accounts not on the list, two-factor, Google and GitHub | As the guide says | Works | existing `auth-proof`, `signin-1219`, `twofactor-1219` |
| Two accounts on one computer: scheduled tasks, the voice's past talk and choices, sent files, timers | Each person's are put aside at the change, and back when they sign in | Fixed. Before: the second person saw the first one's, and their tasks ran | AC1, AC4, APP two |
| The computer stops in the middle of that change | Finished at the next start, nothing mixed or lost | Works (tried at each step) | AC2, AC3 |
| Two accounts and Keep chats for | One account's list never deletes the other's chats | Fixed. Before: the first one's old chats were deleted | AC5 |
| A request made for one account, answered after another signed in | Never repeated for, and never signs out, the second | Fixed | AC8 |
| The name in the command center after a quick change of account | The right person's | Fixed | AC9 |
| Words typed when a session ended, then another person signs in | Not shown to them; the same person gets them back | Fixed | SL8 |
| Another account signs in, in another tab or in the app | The page starts again as that account | Fixed | APP two |
| Sign-out | Chats, terminals and popped-out terminals stop; the app lets its credential go | Fixed (the last two) | AC10, TM4 |

## Changes and Files

| What | Expected | Result | Test |
|---|---|---|---|
| New, changed, deleted, renamed, empty, not text, only permissions, very long | Listed, each says what it is | Fixed. Before: "No lines to show" for most, and a rename was a new and a deleted file | CL, CT1, APP changes |
| Names with spaces, accents, brackets, `$` | Right file, right counts | Fixed | CL, APP changes |
| Windows line endings, no last line ending | Only the changed lines; saving in Files keeps the endings | Fixed | CL, APP changes |
| No git, no commit yet, a folder inside a repository, git failing | Said in words | Fixed | CL |
| 2,000 files at most, a file's part 400,000 characters, 20 million in all | The first ones, with the true count | Fixed. Before: each file was a separate git run, and a big change could take minutes | CL, CT2 |
| A slow answer for the chat or file you left | Never shows in this one | Fixed | CT3 |
| The file list | Read again when Files opens, and after a turn | Fixed. Before: new files didn't show | CT4 |
| A file in an old text format | Opens to read, not to edit | Fixed. Before: saving it broke its letters | CL, CT5 |
| The disk is full while saving | The old file stays, and it says so | Fixed | CL |
| Staging, undo, comments on lines | Not offered (comments were taken out on purpose on 2026-12-12) | A choice, see below | |

## The terminal

| What | Expected | Result | Test |
|---|---|---|---|
| The system's own shell, in the chat's folder | zsh or bash; PowerShell on Windows | Works | APP terminal |
| 20,000 lines, accents, Chinese characters, Ctrl+C, a new size | As in any terminal | Works | APP terminal |
| A long paste | Whole, up to 10 million characters, then refused in words | Fixed. Before: cut at 100,000 without a word | TM1, CT9, APP terminal |
| Many tabs | Each its own shell; closing one stops only its own; the one on show is in sight | Fixed (the last one) | CT8, APP terminal |
| A tab closed before its shell started | No shell left running | Fixed | CT7 |
| Another chat's folder | Its own tabs; the first one's shells go on | Fixed. Before: the first folder's shell showed under the second chat | CT6 |
| A shell that ends | Says so, and its last words stay until the tab closes | Fixed | TM2, CT8 |
| Popped out and docked back | Same text, nothing lost between | Fixed | TM2, APP terminal |
| The page read again, or Coder closed | No shell left running unseen; popped-out windows go | Fixed | TM4, APP terminal |
| Dark | Dark screen, follows a change at once | Fixed. Before: white | CT10 |

## App updates

| What | Expected | Result | Test |
|---|---|---|---|
| Found, downloading, ready, twice clicked, checked during a download, versions skipped, one taken back | One download, the newest version | Works | UP2, UP5 |
| Check for Updates while offline | Says it couldn't check | Fixed. Before: "up to date" | UP1, APP updates |
| A failed download: no space, a bad checksum or signature, no connection | Says why, and can be tried again; nothing installed | Fixed. Before: went back without a word | UP3, APP updates |
| Restart to update, but the file is gone | Back to Download; the app is not left half closed | Fixed | UP4 |
| The agent's own code: odd lists, a cut download, no space | What is here stays, nothing half made | Fixed (leftovers cleaned) | UP6, UP7 |
| A file held by a virus scanner on Windows | Waited for | Fixed | UP8 |
| An update during a running chat | The chat keeps its version, the next one gets the new | Works | UP9 |
| The agent's code with a bad signature | Refused | Works | existing `agent-signing` |
| What's new after several versions | The newest one's notes; the skipped ones under All updates | Works | UP10 |

## Choices

- Changes shows; it doesn't stage, undo or take comments on lines.
- What's new after skipping versions shows only the newest notes. It could show all the skipped ones.
- A letter by a deleted or renamed file in the list (D, R) would be a new look; now it says so when opened.
