# The chat and its commands: every setting and limit, tested

2026-12-22. No paid call: the real page in Chromium, a stand-in server, the real local runner and a scripted model
(`coder/test/chat-harness.mjs`), on Linux.

Tests: `CQ` = `coder/test/chat-queue-1222.test.mjs`, `CF` = `coder/test/chat-features-1222.test.mjs`. "Tried" = driven by hand-written
scripts in this pass, with no lasting test. "Earlier" = a test that was already there (its file named).

## Messages while Coder works, and Stop

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| A message sent while Coder works | Shows as Queued until Coder reads it; several go in order, once each | **Fixed**: it left the box and showed nowhere until read | CQ1 |
| ✕ on a queued message | Back in the box, before what is typed there; Coder never gets it | **Fixed**: there was no way to take one back | CQ2 |
| ✕ on one Coder has just read | Says it was read already | **Fixed** (new with the ✕) | CQ3 |
| Up key in the box | From the first line, all that waits comes back; from a later line the caret moves | **Fixed** | CQ4 |
| Ctrl+Enter, with words or an empty box | Sent now: a running command moves to the background, otherwise the writing stops | **Fixed** while Coder writes (it did nothing different). With a running command: works | CQ5, CQ6 |
| `/review`, `/init`, `/compact`, skills, `/loop`, `!` while Coder works | Wait for the end of the turn, then one at a time, in order | **Fixed**: several did nothing and were lost | CQ7, earlier (bang-local-1205) |
| `/clear` while Coder works, then a message | Clears after the turn; the message goes to the new conversation | **Fixed** | CQ8 |
| A queued command, with another chat opened meanwhile | Still runs, in its own chat | **Fixed** | CQ9 |
| Esc many times | One stop, one "Stopped."; what waits goes next | **Fixed**: one line for each press | CQ10 |
| Stop at 0, 20, 80, 150, 250, 400, 600 and 900 ms after sending | One "Stopped.", and the next message works | **Fixed**: two lines when a look at the turn was on its way | CF6; the times: tried |
| The page loaded again while messages wait | They still wait | **Fixed**: they were lost. A private chat keeps none, on purpose | CQ11 |
| 50 waiting messages, and the 51st | None dropped; the 51st is held on the page | **Fixed**: the oldest was dropped | CQ12 |
| A queued message over 20,000 characters | Whole | **Fixed**: cut at 20,000; now 2,000,000 | CQ12 |
| While a permission card waits | The message waits with it and is read after the answer | Works | CQ15 |
| Closing the page or the app's window mid-turn, opening the chat again | The turn is still shown working, then its answer | Works | tried; earlier (reliab-1213) |
| Changing the order of queued messages | There is no such control, as in the documented app: take one back and send it again | As designed | – |

### In the real app, watched on the screen (2026-12-22)

The desktop app (Electron), its page, its real runner and Coder's own server code, with a scripted model. A recorder in the page keeps every
frame the window draws. After each round three lists are compared: what the page shows, what is saved, and what the model was sent. Each
message must be there once, in order, in every frame and in all three. Parts `q-…` of `coder/desktop/test/tools-app-live.mjs`
(`tools-app-queue.mjs`, `tools-app-queue2.mjs`; suite `tools-app-dry`), with `times=` and `seed=`. `QA` = `coder/test/chat-queue-app-1222.test.mjs`.

| What | What happens | Result | Test |
|---|---|---|---|
| Messages waiting as a turn ends | They stay on the screen as Queued, then as sent, in their place | **Fixed**: every time, they said "Not sent yet" for up to 0.2 s and were then gone for about 0.6 s | QA1, `q-moments` |
| Several that waited and go out together | A message each, in the chat, in what is saved and for Coder | **Fixed**: they came back as one message | QA1 |
| A message sent between the answer and the next turn | Goes behind those typed before it | **Fixed**: it went first | QA2, `q-end` |
| Another chat opened in that moment | What waited is sent in its own chat | Works | QA3, `q-switch` |
| A chat opened while its last turn is being saved, with messages waiting | The last turn shows, the chat is not emptied, and what waited goes out knowing that turn | **Fixed**: the turn was missing for half a second, the chat was drawn anew, and about 1 time in 40 Coder forgot that turn | QA13, `q-switch` |
| A chat opened while what waited there starts its turn | The messages show | **Fixed**: missing for up to 0.6 s, 1 time in 5 | QA11, `q-switch` |
| The Up key with several waiting | Each is in the line or in the box at every moment | **Fixed**: the first could be nowhere for 0.1 s, 1 time in 20 | QA12, `q-back` |
| A picture or a file sent while Coder works | Waits with its words and goes by itself after the answer; ✕ brings both back | **Fixed**: refused | QA4, `q-files` |
| A command | Shows from the key press on | **Fixed**: only after the agent's first answer | QA5 |
| More than 20 messages waiting at one step | All are read, in order | **Fixed**: from the 21st on they counted as read, and Coder never got them | QA6, `q-many` |
| A chat left and opened again while its message is on its way | The message shows | **Fixed**: missing until the turn began | QA8, `q-two` |
| The window or the app closed with messages waiting | Still queued if the turn goes on; else back in the message box, never sent by themselves. Never a private chat's | **Fixed**: lost | QA9, `q-reload` |
| The app killed (a crash, the power) with messages waiting | They are back when it opens again | **Fixed**: lost, on Windows always, elsewhere when killed within about a minute | `q-reload` |
| Stop in the moment before a message reached the runner | Coder still knows the message at the next one | **Fixed**: shown in the chat, unknown to Coder | QA10, `q-stop` |
| The page loaded again with messages waiting | Queued all along | **Fixed**: "Not sent yet" for 0.1 s | `q-reload` |
| Permission card, question card, plan card; Stop and Esc; Enter twice; the same words twice; 30 in a row; 200,000 characters; a paste; mode and effort changed; two chats at once; the scroll; the agent killed; the model failing; offline; a background command ending; a private chat | As described above | Works | `q-cards`, `q-stop`, `q-twice`, `q-many`, `q-commands`, `q-two`, `q-scroll`, `q-kill`, `q-net`, `q-wake`, `q-private` |
| A message typed after a command that waits | Coder reads it at its next step, before the command runs: commands wait for the turn's end | As designed | `q-commands` |
| `/rewind` to one message of a group that waited and went out together | Each is listed; the ones before it stay, it comes back to the box | Works | QA14 |

Runs: the final code on Linux, seeds 51 and 52: 50 of 50 checks, 271 rounds with random delays; leaving and opening the chat again, 160 more rounds with seed 41,
all right (before the last fixes that part failed about 1 round in 5). The code before these fixes, `q-pictures`, `q-moments` and `q-end` with seed 11: 7 of 17 checks.
Once more after merging the other work of that day, seed 61: 49 of 49 checks, 83 rounds. On 2026-12-23 all of these parts ran on Windows too: the one failure (messages waiting were lost when the app closed or was killed) is fixed and `q-reload` passes there; on a Mac only `q-reload` and `q-cards` ran, and passed. Suite
`tools-app-dry`, scenarios `q-moments,q-end,q-stop,q-switch,q-back,q-two,q-reload,times=4,seed=61` (they run only when named).

To try with the real model, once (well under $1 in all; an estimate, not measured): three messages while it edits a file; a picture sent while a command runs; Stop with two
waiting, then "go on"; `/compact` with a message after it; another chat opened and closed again as an answer ends.

## Sending, files and pictures

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| A typed message of 300,000 characters | Sent whole | Works, under 2 seconds | tried |
| Pasted text of 5,001 lines | A "Pasted text" chip, sent whole | Works | tried; earlier (local-attach-1204) |
| Pasted text starting with `/` or `!` | Sent as text, not run | Works | tried |
| A chat of 1,500 messages and answers | Opens in under a second, typing stays quick | Works (0.3 s) | tried |
| Files: picker, drop on the box, paste | A chip each | Works. A drop outside the box does nothing | tried; earlier (attach-box-1211) |
| 20 files, and the 21st | 20 kept, with a line that says so | Works | tried |
| A file of 25 MB, and one byte more | Sent; refused with its name | Works | tried |
| An empty file; an odd name; SVG | Sent; the name made safe; SVG goes as a file | Works | tried |
| 4 pictures, and the 5th | 4 kept, with a line that says so | Works | tried; earlier (local-attach-1204) |
| A broken picture | Refused with a clear line | Works | tried |
| Opening another chat while a picture is still being read | It goes to the chat it was added in | **Fixed**: it landed in the chat on screen | CF4 |
| Files left in the box, another chat opened, and back | Still there | Works | tried |
| `@` alone, `@ca`, no match, inside an email address | Files, helpers and chats; narrowed; no list; no list | Works | tried; earlier (file-mentions-off, other-chats tests) |
| No network, 500, 429, 401, 403 as the message goes | One line that says why; the message is back in the box | Works | tried; earlier (page-faults-1205) |
| The folder is gone | The reason; the message is back in the box | Works | tried |
| The answer can't be saved | Said, with Save now; saved by itself when the server is back | Works | tried; earlier (data-loss-1213) |
| The AI can't be reached, or says "too many requests" | One line with the reason in the chat; the next message works | Works | tried |

## How an answer shows

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Code blocks | One grey block, whatever the language line says | **Fixed**: a C++ block began with "++"; `~~~` blocks and a block that shows another block came out in pieces | CF1 |
| Headings with text right under them | A heading | **Fixed**: showed "## " | CF2 |
| Lists inside lists, to-do boxes | Stepped in; ☐ and ☑ | **Fixed**: all at one level | CF2 |
| Quotes, lines across, italics, struck words | Drawn as such; `2*3*4`, `*.js` and `a_b` untouched | **Fixed**: showed their marks | CF2 |
| Links | https, and this computer's own pages (`http://localhost:3000`); no other http address, no script | **Fixed** for this computer's pages | CF3, earlier (secscan-1219) |
| Tables, 200 rows and more | A table; the rest counted | Works | earlier (batch18, gloopy) |
| Very long or strange text | Never slow, never HTML | Works | CF3 |
| Phone width, very long link | Nothing wider than the screen | Works | tried |
| Copy buttons on messages and answers | The words as written | Works | earlier (chat-msg-1211, chatmsg2-1214) |

## The chat list

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Rename: menu, title, `/rename`; empty; HTML | Saved; unchanged; shown as text | Works | tried; earlier (rename-chat) |
| A name of 80 characters, and one more | Cut at 80, an emoji counted as one | **Fixed**: an emoji could be cut in half (also in names made from the first message) | CF5 |
| Another chat opened while a name is saved | The name stays with its chat | **Fixed**: it was put on the chat on screen | CF5 |
| Rename or delete with no network | Says so; nothing changes | Works | tried |
| Pin, Unpin; kept after a reload | Pinned first | Works | tried; earlier (rowmenu-1211) |
| Search: capitals, no match, Esc | Found; none; all back | Works | tried; earlier (chatlist-1211) |
| Delete: Esc, Cancel, Delete | Kept, kept, gone, and the start screen when it was open | Works | tried; earlier (rowmenu-1211) |
| Archive | Not in the menu, the owner's choice | As designed | earlier (chatlist-1211) |

## Mode, model, effort, new chats

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Ctrl+Shift+M | Manual, Plan, Auto, Manual; also while Coder works | Works | tried; earlier (modes-1222) |
| Mode change refused by the runner after another chat was opened | The other chat's mode is left alone | **Fixed** by reading the code; no test of its own | – |
| Model and effort menus, `/model`, `/effort`, wrong values | The choice; a wrong one lists the right ones | Works | tried |
| New chat with only words, no folder | Asks for a folder | Works | tried; earlier (newchatrace-1216, chat-kind-1210) |
| New chat with a folder or a GitHub project; private chats; split view; output styles | As the guide says | Not run again | earlier (chat-kind-1210, private-chat-1219, splitview-1215, output-style tests) |

## The commands

The menu (typing `/`): 14 starts of words tried, with capitals, a wrong name, a space after, a word before; Enter, Tab and Esc. All work.

About 70 lines were typed, each command with a right word, a wrong one and none: `/add-dir`, `/agents`, `/autocompact`, `/btw`, `/bug`,
`/clear`, `/compact`, `/config`, `/context`, `/copy`, `/diff`, `/doctor`, `/effort`, `/export`, `/feedback`, `/goal`, `/help`, `/list-agents`, `/loop`,
`/mcp`, `/memory`, `/model`, `/output-style`, `/permissions`, `/plugin`, `/rc`, `/rename`, `/resume`, `/review`, `/sandbox`, `/schedule`, `/status`,
`/tasks`, `/todos`, `/usage`, `/voice`, `/workflows`, and names that aren't commands.

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Words after a command that takes none (`/status now`) | The command runs | **Fixed**: the line went to the AI, or nothing happened | CQ13 |
| A command that doesn't exist | "Unknown command", and your line stays in the box | **Fixed**: the box was emptied | CQ7 |
| `/compact`, with and without words | One bubble; its words guide the summary and are not summed up | **Fixed**: two bubbles, and the words were in the summary | CQ14, earlier (compact) |
| `/cost`, `/stats` | The same as `/usage` | **Fixed**: they went to the AI | CF8 |
| `/btw`, then Esc | Closes the side question; Coder goes on; the next Esc stops Coder | **Fixed**: Esc stopped Coder and left the question open | CF7 |
| `/copy 0`, `x`, `99` | How to use it; how many answers there are | Works | tried |

## Not tested

- A real model, a real account and a real GitHub project (no paid or real calls in this pass).
- Real Mac and Windows: the queue, Stop's wording and the drawing of answers are page code, the same on every system. The one difference, ⌘ for
  Ctrl, is one line of code. The other-chats tests were run on Windows with these changes in (suite `chats-dry`, run 51119433819, 122 of 122 checks), to see that the desktop code still works.
