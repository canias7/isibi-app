# Starting chats, GitHub projects, rewind, split view and summaries: every setting and limit, tested

2026-12-22. No paid call and nothing sent to GitHub: the real page in Chromium, the real folder list and the real local runner, a
repository on the same disk in GitHub's place, and a scripted model. On Linux and on real Windows (GitHub's machine). Not run on a Mac.

Tests: `SF` = `coder/desktop/test/start-folders-1222.test.mjs`, `SG` = `coder/test/start-github-1222.test.mjs`, `RW` and `SP` =
`coder/test/rewind-split-1222.test.mjs`, `AS` = `coder/test/auto-summary-1222.test.mjs`, `TF` and
`DP` = `coder/test/gh-decided-1222.test.mjs`; `pr-…` = scenarios of the github-dry suite. "Earlier" = a test that was already there.
On Windows: the Windows button, suite `github-dry`, scenarios `app-folders,app-start,app-rewind,app-summary`: 50 of 50 (run 51170613814);
with `app-decided` and the whole suite, 596 of 596 (run 51196241428).
For a Mac: the same files with `node --test`; not run there yet.

## Starting a chat

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| No folder picked | A fresh empty folder of its own, one chat | Works | SG5, earlier (no-folder-1210) |
| Enter twice fast with no folder | One folder, one chat, one message | **Fixed**: the second said "The chat could not be started" over the first | SG5 |
| The new chat can't be made (offline, or the server says no) while another chat was open before | The message stays in the box with the reason; Enter tries again | **Fixed**: the message was sent to the chat open before, in another folder | SG7 |
| A private chat that failed to start, tried again | Still private | **Fixed**: with another chat open before, the switch went off, and the next try was a saved chat | SG7b |
| Another chat clicked while the new one opens | It stays open; the message waits in the new chat's box, and the chat is in the list | **Fixed**: the message went to the chat clicked | SG8 |
| More than 50 folders and no-folder chats | The list shows the 50 newest; every folder you trusted stays trusted (2,000 kept) | **Fixed**: the 51st pushed the oldest out, and its chats said "Only a trusted folder can be used" | SF1, SG6 |
| A recent folder that is gone | Not in the list, can't be used; back, it is as it was | Works | SF2 |
| Names with spaces, quotes, accents, emoji; a path over 260 characters | Added, trusted, used | Works | SF3 |
| A folder that can't be written | Opens; writing says why | Works | SF12, earlier (files at their limits) |
| Your home folder | Never trusted | Works | SF14, earlier |
| The whole drive, or any folder your home folder is in | Never trusted | **Fixed**: it could be, and your home folder with it. One trusted by an older version no longer counts | SF14 |
| An environment with several folders | The chat starts in the first; the others are open to it | Works | earlier (local-env-1202) |
| An environment's chat that failed to start, then "This computer" | No folder of the environment left picked | **Fixed** | read, no test |
| A network folder, a cloud-synced folder | As any other folder | Not run | – |

## GitHub projects

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| GitHub not connected, checking, check failed | Connect card; Loading; Try again | Works | earlier (gh-ui-1211) |
| The list of repositories can't be read (offline, the sign-in ended, an error) | The reason, with Try again | **Fixed**: it said "No repositories yet." and stayed so | SG1 |
| A list GitHub cut, or hidden by an organization's sign-in | Said under the list | **Fixed**: nothing said so | SG1 |
| Branches with `#`, `@`, `+` or accents | Listed; a chat starts on them; pull and pull requests take them | **Fixed**: they were left out without a word | SG2, SG9, SF8 |
| Names git doesn't allow | Refused | Works | SF8, SG9 |
| 1,500 branches | The first 200 show, with the count; search finds the rest (20,000 at most) | **Fixed**: only the first 1,000 existed, and nothing said more were there | SG2 |
| A repository with nothing in it | Says so, and what to do | **Fixed**: "Couldn't reach GitHub", then a start that failed | SG3, SF9 |
| GitHub away when the chat starts, a copy already here | Starts from the copy, and the chat says it is an old one | **Fixed**: it started without a word | SG4 |
| Access taken away, a full disk, another program's lock | Each said for what it is | **Fixed**: all three said "Couldn't reach GitHub" | SF5, SF6 |
| A lock left by a git that was killed | Cleared after ten minutes, and the copy is brought up to date | **Fixed**: that copy was never brought up to date again | SF6 |
| A clone cut off half way | Made again | **Fixed**: that repository could never be opened again | SF5, SF13 |
| Several chats started at once in one repository | Each gets its own copy, brought up to date | **Fixed**: one failed, or all said GitHub was away | SF4 |
| No disk space for the chat's copy | Says so, leaves nothing half made | **Fixed**: it gave no reason | SF7 |
| The default branch renamed; a branch `x` replaced by `x/y` | Follows GitHub | Works | SF10 |
| A chat's copy let go or removed | Kept when it has a changed, new or committed file, or work inside a submodule. Files git ignores don't count | Works. **Fixed**: names with accents showed as codes | SF11, earlier (chat-worktree-1211) |
| Submodules | Their folders are there, empty, until `git submodule update --init` | Works, as a git worktree does | SF11 |
| Big files (Git LFS) in a private repository | Fetched with the app's GitHub sign-in | **Fixed**: the copy was made without it. Not run against a real LFS server | read, no test |
| The pull request mark, when a branch has an old closed one and an open one | The open one | **Fixed**: a comment on the old one made it win | SG9 |
| Auto-fix: whose review comments count | Yours and teammates' who can push; nobody else's, and their words are never read | **Changed**: only yours counted | TF1 to TF3, TF5, TF7 |
| Auto-fix: a teammate's comment | Marked as theirs, about this pull request's code only; the answer names them | **New** | TF2 |
| Auto-fix: a talkative thread | 6 fixes an hour on a pull request, 20 in all, 3 in a row; the rest waits | **New**: only the 3 in a row | TF4 |
| A pull request asked for in the chat, or as a draft | A normal one; a draft, and the card says so | **Changed**: always a draft | pr-who, pr-open |
| A pull request while you are away (schedule, auto-fix, background) | A draft, until you write in that turn | Works | pr-who, GP2 |
| A plan with no drafts | A normal one, and it says so | **Fixed**: none could be opened | DP1, pr-open-fail |
| Code review and Auto-fix per repository | A switch each; one that can't be saved goes back | **Fixed**: they were On/Off lists | gh-ui-1211 GU8 |

## Rewind and /undo

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| The choices | Files and chat, chat, files, summarize from here or up to here; the files ones only when there is something to put back | Works | RW2 |
| After a change, a new file, a rename by a command, your own edit since | Files Coder's file tools touched go back; what only a command made stays | Works | RW2 |
| After a reload | The same choices, the same result | Works | RW2 |
| A long message | Back in the box whole, its pastes as chips | **Fixed**: only its first 300 characters came back | RW1 |
| The chat can't be saved | Nothing changes, and it says why | **Fixed**: it said nothing, and the removed messages were back after a reload | RW3 |
| Another chat opened while it goes on | Each chat keeps its own messages | **Fixed**: the other chat got this one's messages | RW4 |
| A very long chat (over 4,000 steps or 2,000 messages) | Goes back to the message picked | **Fixed**: it could cut at the wrong one | RW5 |
| Messages with the same words, sent while Coder worked | Each has its own place; "No code restore" | **Fixed**: all went to the last one | RW6 |
| After a summary | Files only, for messages before it | Works | AS1 |
| 100 checkpoints kept; files that can't be put back | Named, with why; nothing deleted then | Works | earlier (undo-memory-1222) |

## Split view

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Open (Alt+click, right-click), close, focus, two chats at once, the same chat twice, under 1,000 pixels wide, a phone | As the guide says | Works | earlier (splitview-1215) |
| A permission card in each pane at once | Each answer goes to its own chat | Works | SP1 |
| Closing a pane whose card waits | The card is still there in its chat | Works | SP1 |
| What is typed in a pane, when split view closes or the window is made narrow | Kept with its chat | **Fixed**: it was lost | SP2 |
| Sizes | Two equal halves | As designed | – |

## Automatic summaries

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Past the limit in the middle of a turn's tools | One summary, then the turn goes on | Works | AS1 |
| What is there after it | The project's instructions and rules, memory, the task list, the files worked on; every message still on screen | Works | AS1; the plan and skills: earlier (autocompact) |
| A summary that fails | The chat goes on with nothing lost, and the next message tries again | Works | AS2 |
| Three in a row | Each holds the one before | Works | AS3 |
| Off, blocked by a hook, or filling up again at once | Says so and stops | Works | earlier (autocompact) |

Pictures: `docs/screens/chats-1222-*`, `docs/screens/github-decided-1222-*`.
