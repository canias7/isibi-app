# Your own instructions and helpers: every file, field and limit

2026-12-22. No paid call: a scripted model, Coder's real local runner, the real page in Chromium, real files on the disk.

Tests: `ih-…` = scenarios of `coder/test/features-ih-scenarios.mjs` (run by `features-ih-live-1222.test.mjs`; on the Mac and Windows
buttons: suite `helpers-dry`, scenarios `ih-all` or their ids), `IH…` = `coder/test/features-ih-1222.test.mjs` (the readers),
`IHP…` = `coder/test/features-ih-page-1222.test.mjs` (the page). "Earlier" = a test that was already there.

Runs of `ih-all` (57 checks): Linux, Windows (run 51117178122) and a Mac (run 51126414105), all passed.

## Instruction files (CODER.md, rules, AGENTS.md)

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| `~/.coder/CODER.md`, the project's `CODER.md`, `.coder/CODER.md`, `CODER.local.md`, both rules folders | All read, yours first, the local one last | Works | ih-files, earlier |
| The same files in the folders above the project | Read, the highest first, after yours | **Fixed**: not read | ih-files |
| `AGENTS.md` | Only with no `CODER.md` in the folder or above it | **Fixed** for the ones above | ih-files, ih-agents-md |
| A sub folder's own `CODER.md` | With the first file read there, once | Works | ih-files, earlier |
| A file saved as UTF-16 (Notepad's "Unicode"), with a mark at the start, with Windows line endings | Read as any other | **Fixed**: UTF-16 reached Coder as odd characters; a mark at the start turned a rule's `paths` off | IH1, ih-files, IHP4 |
| A picture or another file that is not text | Not loaded, and said | **Fixed**: sent to Coder as thousands of odd characters | IH1, ih-files, IHP4 |
| Empty | Nothing | Works | ih-files |
| 4 MB, and one letter more | Loaded; not loaded, and said | **Fixed** for yours: over the limit it was left out without a word | IH3 |
| A rule with no `paths`, 45,000 letters | Whole | **Fixed**: cut at 40,000 | ih-files |
| A rule with `paths`, or a sub folder's file | At most 40,000 letters, with a note to read the rest | Works | earlier |
| Rule names with spaces or any alphabet; hidden names | Read; never | **Fixed**: only plain English letters were | ih-files, IH3, IHP4 |
| How many rules | 1,000 | **Fixed**: 200 of yours | IH3, earlier (LR3) |
| `paths` written each way YAML allows (one line, several, with notes, empty lines, `{a,b}`), 1,000 patterns | The same patterns | **Fixed**: a list over several lines, a note or an empty line in it made the rule always load or never match; after the 20th pattern the rest were dropped | IH2, IHP4 |
| `paths` that can't be read | The rule always loads | Works | IH2 |
| A folder named `undefined` at the top | An ordinary folder | **Fixed**: read as a rules folder | ih-files |
| `<!-- notes -->` | Left out; words after it stay; one never closed hides nothing | **Fixed**: the rest of the line, or of the file, was lost | ih-files |
| Changed in the middle of a chat, then `/compact` | Read again, imports too | **Fixed**: the imported files and your own were missing or old after it | ih-changed |

## Imports and links

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| `@file`, `@folder/file`, a space written `\ `, `@~/file`, a full path | Found from the file it is written in | **Fixed** for `~/.coder/CODER.md`: its own were not read | ih-files, ih-trusted |
| In code marks | Stays as words | Works | ih-files |
| Four deep, and a fifth | Read; not read | Works | IH4 |
| Two that import each other; one named twice | Once each | Works | ih-files, ih-trusted |
| Missing | Its line stays as words | Works | ih-files |
| A project's import, or a link, to a file outside its folder | Only while "Trust this folder's settings" is on; else the chat says which | **Fixed**: `@~/` files were read without asking, others never, and nothing said so | ih-files, ih-trusted, IH4 |
| A Read deny rule on an imported file | Held back, and said | Works | ih-trusted |
| A rule or a rules folder that is a link inside the project | Followed, on a Mac and Windows too | **Fixed**: only on Linux | ih-files |

## Your own helpers

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Read from | The folder up to the repository's top, added folders, then `~/.coder/agents/`; sub folders; links | **Fixed**: links were passed by, and on Windows without Git Bash none was read | ih-helpers, IH6 |
| Two with the same name | The nearest wins | Works | ih-helpers, IH6 |
| Named like a built-in one | Replaces it, with its own tools | Works | ih-helpers |
| Coder picks one by its description | It is told each one's name and description | **Fixed**: it was told of none, so a helper ran only when you named it | ih-helpers, IH7 |
| Made, changed or deleted during a turn | The next start uses the file as it is | **Fixed**: read once a turn | ih-made |
| How many; how long | All; whole (1 MB a file) | **Fixed**: 50, and 20,000 letters of instructions, the rest cut without a word | ih-helpers, IH5, IH6 |
| No description, broken YAML, no top part, a picture, empty | Not used; `/agents` says why | **Fixed**: nothing said so | ih-helpers, IHP1 |
| `tools`: left out, `"*"`, a list, unknown names among good ones | All; all; those; the good ones | **Fixed** for `"*"`: it never started | ih-fields, IH5 |
| `tools: []`, only unknown names, or all taken away by `disallowedTools` | Refused, naming them | **Fixed**: an empty list gave every tool, and one with nothing left started with none | ih-fields, IH5 |
| `disallowedTools`, also `Bash(rm *)` | Taken away, the whole tool | Works | ih-fields |
| `model` that Coder doesn't have | The chat's; `/agents` says so | **Fixed**: nothing said so | ih-fields, IHP1 |
| `effort`, `memory`, `isolation`, `background`, `color`, `permissionMode` with unknown values, unknown fields | Passed by | Works | ih-fields, IH5 |
| `maxTurns`: 2, none, below 1, over 40 | Stops there and says so; no limit; passed by; its number | **Fixed**: over 40 became 40 | ih-fields, IH5 |
| `memory` | Its own folder, also for names in other alphabets | **Fixed**: two such names could share one folder, and a name of dots led out of it | ih-helpers, IH7 |
| `omitClaudeMd` | Without the project's instructions | Works | ih-fields |
| `permissionMode: dontAsk` | What would ask is refused; it goes on | **Fixed**: it asked | ih-fields, IH7 |
| `permissionMode: acceptEdits`, `auto` in your own | Holds while the chat is in Manual | **Fixed**: had no effect | ih-fields |
| The same in a project's, before you trust its settings | The chat's mode, and said | Works now that it has an effect | ih-fields |
| `permissionMode: bypassPermissions` | Never widens the chat's mode | Works | ih-fields |
| `hooks`, `mcpServers`, `skills`, `isolation: worktree`, `background` | As the guide says | Works | earlier |

## The views

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| `/agents` | The files as they are now, each under whose it is | **Fixed**: only what the chat's last message knew, nothing of yours before a first message, and yours under "This project" | IHP1 |
| Its Edit, Delete and Create | Name the real file; Create asks whose it is | **Fixed** | IHP1, IHP2 |
| An older app, or one that doesn't answer | Opens with what the chat last knew | Works | IHP2 |
| The @ list | Your helpers, before the first message too | **Fixed** | IHP3 |
| Light, dark, a phone's width | Nothing runs off the side | Works | IHP1 |
| The Memory page: UTF-16, Windows line endings, other alphabets, a picture, sub folders 10 deep | Shown; saved with the same line endings; said | **Fixed**: odd characters, changed line endings, files missing from the list | IHP4 |
| The Memory page: changed on the disk meanwhile, a link, deleting | Asks first; never written through | Works | earlier (memedit, linkrules) |
| Output styles: UTF-16, over 64 KB, past the 100th | In the list | **Fixed**: missing without a word | IH8, IHP5 |
| Output styles: fields, broken files, same names, plugins | As the guide says | Works | earlier |

## Left as it is

- An `@` import must start with a plain letter, a dot, `~` or `/`: `@été.md` stays as words, as in the reference app.
- Only Coder's own names are read (`CODER.md`, `.coder/`, `~/.coder/`), and `AGENTS.md`.
- The Tools page's choices hold for helpers too: with "Write" on Ask in the Manual list, one with `permissionMode: acceptEdits` still asks.
