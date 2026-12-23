# Permissions: the page, the cards, the modes and trusting a folder

2026-12-22. No paid call: a scripted model, Coder's real local runner, real commands and files, the real page in Chromium.

Tests: `perms-live` = `coder/test/perms-live.mjs` (`npm test` runs it in three parts, `perms-live-1222.test.mjs`, `-1222b` and `-1222c`; on the Mac and Windows
buttons: suite `modes-dry`, its own "checks:" line), `PM1222…` = `coder/test/permissions-1222.test.mjs`, `PC…` =
`coder/test/perm-cards-1222.test.mjs` (browser), `TH…` = `coder/desktop/test/trust-home-1222.test.mjs`. "Earlier" = a test that was
already there.

Runs of `perms-live`: Linux 413 of 413; Windows run 51150606765 (all four groups: 760 of 781, every
one of the 240 row checks passed; the 21 others are fixed below) and run 51158985435 (special, typed and folder again: 541 of 541).
**Not run on a Mac**: suite `modes-dry` (the scenarios box can name groups: `rows,special,typed,git,folder`).

## The Permissions page

| What | Expected | Result | Test |
|---|---|---|---|
| Every row, each choice, the Manual list and the Auto list | Always allow runs it, Ask shows a card, Never refuses | Works | perms-live (rows) |
| Risky and special rows | Ask or Never only; an "allow" sent another way counts as Ask | Works | perms-live (rows, special) |
| The last rows of the list set to Never, with rules of your own too | Still Never | **Fixed**: only the first 400 rules counted, and the page alone makes about 400. A few rules of yours, or of the folder, pushed the last rows off | PM1222, perms-live |
| "Reading files outside this chat's folders", for a command (`cat ../x`, `Get-Content`) | As for the reading tool: Ask shows a card, Never refuses, in every mode | **Fixed**: only the reading tools followed it | PM1222, perms-live |
| "Password and key folders", for a command | Followed by any path to them: `cd` first, `*`, a link, a variable | **Fixed**: some spellings got past | PM1222, perms-live |
| "Deleting important folders", for PowerShell (`Remove-Item -Recurse` on the chat's own folder) | Ask or Never, as the row says | **Fixed**: it asked in Manual whatever the row said, and ran in Auto | perms-live (Windows) |
| "Reading files outside" on Always allow, for `Get-Content` | Runs with no card | **Fixed**: still asked | PM1222k, perms-live (Windows) |
| Copying a file in from outside, with reading outside on Always allow | Asks | As before, on purpose | perms-live |
| Changing a row while a card waits | Never closes the card; anything else leaves it | Works | earlier (IC, PM) |

## Rules typed by hand

| What | Expected | Result | Test |
|---|---|---|---|
| Never, Ask and Allow for the same thing | Never wins, then Ask | Works | perms-live (typed), earlier |
| Rules a folder brings | Never and Ask always count; Allow only once its settings are trusted; never wider than yours | Works | perms-live (folder), earlier |
| Rules a list holds | 1,000 of a kind; a full list says so | **Fixed**: at 200 the oldest was dropped without a word, a Never too | PM1222 |
| A folder with more than 1,000 rules | Its allow rules are left out, and the chat says so | **Fixed**: cut at 200, without a word | PM1222, earlier (CD392) |
| 600 rules of each kind | Works, about 2 seconds a step on a busy machine | Works | perms-live |
| The same command written another way: joined with `;` `&&` `\|`, quotes, a full path, `env`, `sudo`, `xargs`, `bash -c` | The rule still counts | Works | perms-live, earlier |
| `eval`, `trap`, `su -c`, text fed to a shell, `cmd /c`, `powershell -c`, `busybox`, `caffeinate` | The rule still counts | **Fixed**: not looked into | PM1222, perms-live |
| Letters: `CURL` on a Mac or Windows | The same program | **Fixed** | PM1222 |
| `Read` and `Edit` rules, for the files a PowerShell command names | Count, short names (`gc`, `sc`), `cmd /c type`, `[IO.File]::…` too | **Fixed**: bash only | PM1222, PM1222k, perms-live |
| A program that opens a file from its own code (`python -c`, `node -e`) | Not seen by a file rule | A known limit: "Any other command" decides, and in Auto the safety checker looks | - |
| File names on Windows: `SECRET~1`, a dot or space at the end, `file:stream`; accents written two ways | The same file | **Fixed** | PM1222 |
| A name worked out while the command runs (`$(echo curl)`, `/usr/bin/cur?`, a copy of the program) | Can't be known beforehand: "Any other command" decides, and in Auto the safety checker looks | A known limit, now in the guide | perms-live |

### The git rows and typed git rules (2026-12-22)

| What | Expected | Result | Test |
|---|---|---|---|
| git's own options before the command: `-C`, `-c`, `--no-pager`, `-p`, `--git-dir`, `--work-tree`, `--exec-path`, `--namespace`; `GIT_DIR=` in front; `git.exe`, a full path, `git-push` | Every git row (commit and add, push, force push, throw away changes) and typed rules such as `git push:*` still count, on Never and Ask, in Manual and Auto, Bash and PowerShell | **Fixed**: counted as "Any other command" | GO1, GO2, perms-live (git) |
| A forced push in any place: `--force` last or in the middle, `-uf`, `+main`, `--mirror` | The force push row | **Fixed**: only some places | GO5, perms-live (git) |
| `git reset -q --hard` | Throw away changes | **Fixed** | GO5 |
| An alias: `-c alias.x=push`, `GIT_CONFIG_KEY_0`, `git config alias.x push` earlier in the command, or in the repository's or your own git settings, an alias of an alias, a `!` alias | The rule for what it stands for | **Fixed** | GO4, perms-live (git) |
| What git runs for others: `rebase -x`, `submodule foreach`, `bisect run`; `cmd /c git push` and `bash -c` from PowerShell | The rule counts | **Fixed** | GO2 |
| An allow rule for `git status` or `git tag *` | Never allows `-c`, `--exec-path`, `--git-dir` or an alias | As before | GO3 |
| The push card, a GitHub chat's "never to main", and the secret scan before a push | See the same ways of writing it | **Fixed** for `git.exe`, a full path, a folder with a space | GO6 |
| An alias only known while the command runs (`-c alias.x=$(…)`), or made by a script or another program | Can't be seen: "Any other command" decides | A known limit | - |

`GO…` = `coder/test/git-rows-1222.test.mjs`. `perms-live` group `git`: Linux 70 of 70; Windows run 51170823783, 152 of 152 (and the 240 row checks again, all passed). Not run on a Mac: suite `modes-dry`, scenarios `git`.

## Approval cards

| What | Expected | Result | Test |
|---|---|---|---|
| Yes | That once; the same kind asks again | Works | PC3 |
| No, and a note | Refused, and Coder reads the note | Works | PC1, earlier |
| Several calls at once | One card after another | Works | PC3 |
| A double-click, or Enter held down | Answers one card | **Fixed**: the second click or press answered the next card before it could be read | PC2 |
| A line of 9,000 letters, 300 lines, a name of 220 letters | The buttons stay in view, nothing goes sideways; 1280, 1024 and 390 wide, light and dark, both looks | **Fixed**: an opened command was underlined all through, and on a phone or a low window it pushed No off the screen | PC1 |
| The page closed with a card open | The same card on return, and it works | Works | PC4 |
| A card left for hours, the app closed | Still there, still works | Works | earlier (CP1 to CP13) |
| Two windows, both press Yes | It runs once; both go on to the next card | Works | PC6 |
| Stop while a card waits | The card goes, nothing runs, the next message works | Works | PC4 |
| The mode changed while a card waits | The card stays; the next call follows the new mode | Works | PC5 |

Pictures: `docs/screens/permissions-1222-card-before.png`, `-card-after.png`, `-card-phone-before.png`, `-card-phone-after.png`.

## Modes

| What | Expected | Result | Test |
|---|---|---|---|
| Manual, Plan, Auto: each row and typed rule | The mode's own list decides | Works | perms-live |
| Bypass | Not on the page; a chat, a task or a folder's settings that ask for it start in Manual or as they are | Works | earlier (modes-1222, permissions-1215) |

## Trusting a folder, read only, the first time

| What | Expected | Result | Test |
|---|---|---|---|
| Trust, Read only, Cancel | As written on the buttons; Cancel trusts nothing | Works | PC7, earlier (RO7) |
| Esc on the question | Cancel | **Fixed**: did nothing | PC7 |
| A folder that asks for 60 hooks, 60 rules and 60 folders; a very long path | All listed in a part that scrolls, buttons in view | Works | PC7 |
| The home folder, by a link or in other letters; a folder that has it inside (`/Users`, `C:\Users`, the disk) | Can't be trusted or read only, and says why | **Fixed**: only the exact home folder was refused, so the whole disk could be trusted | TH1 to TH5, PC7 |
| A folder that moved, a link, a missing folder | Refused, with the reason | Works | earlier (desktop `folders`) |
| Trusted later | From the next message | Works | earlier (RO7) |
| Read only: every writing tool, and any command | Not offered, and refused | Works | earlier (RO1 to RO7) |
| The first screen, with no folder yet | Fits, light and dark, phone, both looks | Works | PC7 |

## Compared with Claude Code's documentation

- Stricter here: its command rules don't look at a full path, `bash -c`, `git -C` or an alias, and its documentation says they are not a security border.
- Its cards can save up to five rules at once from a joined command. Coder's have Yes and No only; what always runs is set on the page.
- It has Bypass, started with a warning. Coder has none.
- It lets the home folder be trusted for one session. Coder never does.

## Choices (nothing changed)

1. In Manual with "Any other command" on Always allow, a command whose program is worked out while it runs is not stopped by a Never rule. It could ask instead.
2. Copying a file in from outside asks even with reading outside on Always allow.
