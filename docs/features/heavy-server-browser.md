# Heavy use, the server, the Browser pane and the Files pane

Tried on 2026-12-22 with a scripted model (no paid call). Four tests hold it:

- `coder/desktop/test/tools-app-live.mjs`, parts `pane`, `files`, `many`, `long`, `list`, `network`, `kills`, `disk`
  (`tools-app-heavy.mjs`): the real desktop app over Coder's real Worker. On the test buttons: suite `tools-app-dry`.
- `coder/test/server-limits-1222.test.mjs` (SL1 to SL7): the whole Worker on a storage of its own (`server-standin.mjs`).
- `coder/desktop/test/heavy-pane-1222.test.mjs` (HP1 to HP5): the pane's and the file reader's own code.

Runs: Linux, all eight parts. Windows (`tools-app-dry`): 51167924939 (`pane,files,many,list,network,long`: 37 of 39; of the two that
failed, one was the dev server's words below, fixed, and one a file name of the test's that Windows does not allow) and 51171779112
(`pane,files`: 31 of 31 with both put right). `kills` and `disk` run on Linux only, and so do the counts of memory and programs.
Not run on a Mac: suite `tools-app-dry`, scenarios `pane,files,many,list,network,long`.

Not tried in the real app: a bad certificate (its words are held by HP1) and the question before a site that is not on this computer.

What was already proven and is not repeated: `docs/tool-by-tool.md` sections 1 and 20, `docs/features/*.md`.

## Heavy use

| What | Expected | Result | Test |
|---|---|---|---|
| 5, 10, then 20 chats working at the same moment | all finish, no result in another chat, the page answers | pass; 20 at once: about 1.4 GB in all, the page's longest wait 13 ms | `many` |
| What a chat holds after its turn | (no number is promised) | **about 50 MB for each chat used since the app opened, until the app is closed** (open question 1) | `many` |
| 40 turns in a row in one chat | programs, open files and memory level off | pass: 11 programs and 128 open files from turn 10 to 40; memory level | `long` |
| A chat of 4,000 steps | opens, a typed letter shows at once, goes on | pass; slowest letter 21 to 48 ms | `long` |
| Past 4,000 steps | the oldest go, and the chat says so | **fixed**: it said nothing | `long`, SL5 |
| A conversation past the most that is kept | starts at a message of the person's | **fixed**: it was cut at the 2,000th part, wherever that fell; now 6,000, from a message on | SL5 |
| 600 chats in the list | all known, the page answers | pass; about 1 s | `list` |
| The network gone for 8 s, on and off every 1.3 s, or 1.5 s slow on every call | the turn ends, each step once | pass | `network` |
| The agent killed in the middle of a turn | said; the next message goes on knowing the last | **fixed**: the message was gone from what Coder knows | `kills` |
| The app killed in the middle of a turn | nothing left running; opened again it says so; Coder knows what it had done | **fixed**: Coder got the message but not the steps; now one line a step | `kills` |
| The folder's disk full | Coder is told, the old file stays whole, no half file | pass | `disk` |
| Coder's own folder on a full disk | the chat still works | pass | `disk` |

## The server

| What | Expected | Result | Test |
|---|---|---|---|
| Every route, each method, 9 kinds of body, 5 callers (32,526 requests) | nothing of a person's chats, settings or skills given to or changed by another | pass | SL2 holds the core |
| A body of `null`, a list, a number, broken JSON | refused in words | **fixed**: `null` broke about 40 routes | SL1 |
| A broken `%` in an address | "not one of Coder's" | **fixed**: the request died with no answer | SL1 |
| Six changes at the same moment | all six kept | **fixed**: skills, workflows, connectors and devices kept 1 of 6; the Permissions page's choices 1 of 5 | SL3 |
| Storage failing at any step of a change | 503 "try again", what was there stays | **fixed**: a saved workflow could wipe the others; a failed read of the connectors showed an empty list | SL4 |
| 12 MB in a name, a skill, a workflow or a setting | refused or cut, not kept | pass | SL6 |
| Home, /docs, Privacy, Terms, signed out | open; every link of this site in them works | pass | SL7 |

## The Browser pane

| What | Expected | Result | Test |
|---|---|---|---|
| `localhost:3000`, `127.0.0.1:3000/a`, `localhost/admin` typed in the address box | opens over http | **fixed**: `localhost:3000` was refused | `pane`, HP3 |
| The address box after Enter | shows the page's address | **fixed**: kept what was typed | `pane` |
| A page that takes 4 s | opens | pass | `pane` |
| A server that stopped, an address nothing answers at, a bad certificate | said in the pane | **fixed**: a blank white page called "Live" | `pane`, HP1 |
| A page that crashes | said; Reload brings it back | **fixed**: blank | `pane`, HP1 |
| A dev server that takes 3 s, whose port is taken, that dies, that cannot start | waited for; the next free port; Start again; its own error | pass | `pane` |
| On Windows: a dev server's words with spaces or `&`, or a program in a folder with a space | reach it whole | **fixed**: they came apart, and what follows an `&` ran as a command of its own | `pane` on Windows, HP5 |
| 10 tabs, an 11th | refused in words | pass | `pane` |
| Clear browsing data | cookies, storage, saved files gone, with no tab open too | **fixed**: with no tab open since the app started it cleared nothing and said it had | `pane`, HP2 |
| The pane closed while Coder uses it | Coder's step goes on, the pane stays closed | pass | `pane` |

Before and after: `docs/screens/heavy-1222-pane-server-gone-*.png`.

## The Files pane

| What | Expected | Result | Test |
|---|---|---|---|
| UTF-8, with or without its mark; an empty file; odd names | shown, can be edited | pass | `files` |
| UTF-16 (what Windows PowerShell 5.1's `>` writes) | shown, View only | **fixed**: "Can't show this file" | `files`, HP4 |
| An old Windows encoding | shown, View only | pass (accents show as �) | `files` |
| 300,000 letters on one line | opens | pass, 44 ms | `files` |
| 6,000 lines; 6 MB in 60 lines | the first part, and what is said is true | **fixed**: said "the first 5000 of 42 lines" | `files`, HP4 |
| Changed or deleted by another program while open | seen when you come back to the window; your own edit is never lost | **fixed**: seen only after Coder's next turn | `files` |
| A picture | "Can't show this file" | as built (open question 2) | `files` |

## Open questions

1. **Each chat used since the app opened keeps its program, about 50 MB, until the app is closed.** 20 chats is about 1 GB. Ending the
   ones idle for long would free it, but other chats could no longer read or message them until they are opened.
2. **Pictures in the Files pane.** It shows text only.
3. **Back and Forward in the Browser pane.** Decided and built on 2026-12-22: `coder/desktop/test/browser-history-1222.test.mjs` (BH1 to BH3), `coder/test/browser-tabs-1217.test.mjs` (TB9 to TB11), part `pane`.
4. **Steps past 4,000.** They could be kept apart and shown with "Show earlier", instead of let go.
5. **The chat list reads each chat's record.** Past about 1,000 chats this may meet the server's limit of reads for one request.
