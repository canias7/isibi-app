# Activity, saved environments and the Background window: every setting and limit

2026-12-22. No paid call: a scripted model, the real page in Chromium, Coder's real agent code, and the real desktop app.

**What each one is and where it is opened**

- **Activity**: Settings, App, Activity (`/settings/activity`). A list of what Coder did in the chats on this computer, and who decided. Kept in `~/.coder/activity.jsonl`.
- **Saved environments**: new chat screen in the desktop app, the "This computer" button under the message box; also the environment's button at the top of its chat.
  A name for folders, network access and variables. The old *cloud* environments belong to the paused cloud chats and have no screen; they were left alone.
- **The Background window**: the blue "N running tasks" link above the message box, or `/tasks`. Helpers, workflows, commands, monitors (watchers) and connectors' long jobs of the open chat.

Tests: `AEB` = `coder/test/features-aeb-1222.test.mjs`, `ACP` / `EVP` / `BGP` = `coder/test/features-aeb-page-1222.test.mjs` (the page),
`app` = parts `activity`, `envs`, `background` of `coder/desktop/test/tools-app-live.mjs` (the real app; Mac and Windows buttons, suite `tools-app-dry`).
"Earlier" = a test that was already there.

## The Background window

| Feature, state or limit | Expected | Result | Test |
|---|---|---|---|
| Two chats | Each shows and stops only its own | **Fixed**: a chat whose own program was not running showed the last chat's work and its Stop buttons | BGP1, app |
| Stop all, and another chat opened before it is done | The rest is stopped in the first chat only | **Fixed**: the rest was asked of the chat opened next, whose helpers have the same numbers | BGP7 |
| Something ends while the window is open | It moves to Finished within seconds, also while Coder works | **Fixed**: up to 20 seconds, or not until Coder finished | BGP2, app |
| Stop pressed twice, fast | Asked once, no error | **Fixed**: a redraw gave the button back | BGP3, app |
| Stop on something that just ended | Its row goes, no error | **Fixed**: an error, and the row stayed | BGP3 |
| Stop that fails | The reason, in the window | **Fixed**: it was written behind the window | BGP3 |
| A look at an output that fails | What was shown stays; it looks again | **Fixed**: the lines were replaced by the error and it never looked again | BGP4 |
| Reading older lines of an output | Stays there; follows only at the end | **Fixed**: pulled to the end every 3 seconds | BGP6 |
| The output of a finished command | Readable while its row is listed | **Fixed**: after 3 hours it said the command was not running | AEB5, app |
| Secret values of the environment in an output | `[hidden]` | **Fixed**: only values shaped like a known key were hidden | AEB6, app |
| The same in a normal command, live output, a file read, a hook, a helper | `[hidden]`; the model gets `[hidden:NAME]`; a file changed keeps the real value | **Fixed**: shown, sent and saved | HV1 to HV8 (`hidden-values-1222.test.mjs`), app |
| Output: last 40 lines, 300 characters each, colours removed, never through a link | As said | Works | earlier (bash-sweep) |
| With nothing running | The link reads "0 running tasks" and stays | Works as designed on 2026-12-15 | app, earlier (bgwin-1215) |
| None, one, 200; a 5,000-letter name, markup, right-to-left, emoji, a very long path | Nothing runs, nothing spills, Stop stays in reach | Works, at 1280 and 390 wide, light and dark | BGP5 |
| 50 finished commands | The oldest row goes, with its output | Works | AEB5 |
| Kinds, counts, Show: Running / Finished / All, transcript, Esc, phone layout | As the guide says | Works | earlier (bgwin-1215, bg-finished-1209) |
| The app closed with something running, and opened again | It ends; 0 running in every chat | Works | app |

## Activity

| Feature, state or limit | Expected | Result | Test |
|---|---|---|---|
| Empty, unreadable, the website | Each says so | Works | ACP1, earlier (activity-1219) |
| More than 2,000 lines | All shows the newest 2,000 and says so; Blocked and Asked go further back | **Fixed**: an older blocked step was in the file and the page said "Nothing matches." | ACP2, AEB7 |
| 2,000 lines, a search | Under 1.5 seconds | Works | ACP2 |
| Kept for 1 day | "1 day" | **Fixed**: "1 days" | ACP1 |
| A line from another year | Its year | **Fixed**: looked like this year | ACP3 |
| Click on a line; its chat deleted | Opens it; or says it is no longer there | **Fixed**: "Check your connection" | ACP3, app |
| Phone width | Readable | **Fixed**: the date ran into the next column, the search box was too small to type in | ACP3 |
| Long words, markup, right-to-left, light and dark | Nothing runs, nothing spills | Works | ACP3 |
| Every kind and who decided; secrets hidden; private chats not logged; 10 MB; age limit; a disk that can't be written | As the guide says | Works | earlier (activity-1219), app |

## Saved environments

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Create, pick, edit, delete, search, keys 1-9 and 0 | As the guide says | Works | earlier (local-env-1202), EVP1, app |
| 50 environments, long names | The list scrolls on the screen; New environment always in reach | **Fixed**: it ran off the top of the screen and its search box could not be reached | EVP3 |
| 51st environment; no name; no folder; a folder not trusted | Said | Works | AEB1, EVP1, earlier |
| 20 folders; 21 | Saved; said | **Fixed**: the 21st was dropped in silence | AEB1 |
| A line that is not KEY=value, `export X=1`, line 501, a value over 32,000, all over 64,000 characters | Said by the line's number, never its words | **Fixed**: dropped or cut in silence | AEB1, EVP1, app |
| Create or Delete pressed twice | Once | Works | EVP1, EVP4 |
| The disk can't be written | Said; what was typed stays | **Fixed**: shown as saved, or as deleted | EVP2, AEB2 |
| Its file damaged, or not readable | Kept aside as `local-envs.json.damaged`; never written over | **Fixed**: the next save wiped every environment | AEB2 |
| Edited, then the app reopened | Chats already started keep their folders and network limit | **Fixed**: an old chat moved folder or lost its network limit | AEB3 |
| Deleted, then the app reopened | Its chats go on, without its variables | **Fixed**: "That environment is gone. Start a new chat." | AEB3, app |
| Over 1,000 chats | A chat with an environment is not the first forgotten | **Fixed**: the oldest was, with its network limit | AEB4 |
| Escape | Closes the form | **Fixed**: did nothing | EVP3 |
| Secret values | Only in the form's own box: not in the list, the chat's card, the activity log, the app's messages, the settings files or Coder's server | Works | EVP3, EVP4, app |
| Encrypted on disk; no keychain; can't be unlocked | As the form says | Works | earlier (envs-encrypted-1205) |
| Network Full, Limited, None | As the guide says | Works | earlier (envnet-1214) |
| A phone's width, light and dark | Nothing spills | Works | EVP3 |

## Runs of the real app

Suite `tools-app-dry`, parts `background`, `activity`, `envs`. Linux: 27 of 27 checks. Windows: 28 of 28 (run 51105843552; one check became two), Mac: 28 of 28 (run 51114294271).

## Not tested

- The system's own folder picker: a test can't click it, so the folder is put in the form as the picker would.
- Helpers, workflows and connector jobs were stopped on the page with stand-ins, and in the agent's own earlier tests, not in the real app here.
