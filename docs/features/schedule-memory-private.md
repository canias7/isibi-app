# Schedule, Memory, private chats, keeping chats

Checked on 2026-12-22 against stand-ins only: no paid model call, no real account. "Before" means a test showed it wrong on the old
code. New tests: `coder/desktop/test/schedule-1222.test.mjs` (SF, SC, SR, SO, SD, SH), `coder/test/schedule-page-1222.test.mjs` (SP), `schedule-once-1222` (OF),
`memory-limits-1222` (ML), `keep-chats-1222` (KE), `private-chat-1219` (PC9), `screens-fit-1222` (FIT), and the parts `schedule`,
`crash` and `units` of the real app's test (`coder/desktop/test/gap-app-live.mjs`, button suite `gapapp-dry`: APP).

APP runs: Linux 30 of 30; Windows 30 of 30 (run 51173713358; the tests that need a browser are skipped there); not run on a Mac (suite `gapapp-dry`, scenarios `schedule,crash,units`).

Already proven elsewhere: the task tools, repeats, daylight saving, catching up after sleep, 250 tasks, 3 runs at once
(`docs/tool-by-tool.md` 11), the memory tools (17), "Keep chats for" basics (`settings-accounts-updates.md`).

## Schedule

| What | Expected | Result | Test |
|---|---|---|---|
| A task at its time | Runs once, as a chat of its own, in History; it starts a few minutes after its time | Works | APP |
| The list of tasks damaged | Put aside, said once, the tasks' own files stay | Fixed. Before: the next save wrote over it | SF1, SF3 |
| The list can't be read just now | Not written over; making a task says so | Fixed | SF5 |
| The app killed while saving or in a run | The list is whole | Works; saves are now all or nothing | SF4, APP |
| The computer's clock years ahead, then right | Tasks run again at their next time | Fixed. Before: silent until that year | SC-1 to SC-3 |
| The task's folder deleted, or not trusted | No chat; one failed run that says why; said once on screen | Fixed. Before: a chat that failed, each time | SR1, SR2, APP |
| Its instructions file deleted or empty | A failed run that names the file | Fixed | SR3 |
| Its environment gone, or the model did not answer | A failed run with the real reason | Fixed. Before: "could not start", or shown as done | SP1 to SP3, SR4 |
| The app closed, crashed or the page loaded again in a run | The run is failed and says so; the task is free | Fixed. Before: blocked up to six hours, or shown as done | SR5 to SR7, SP6 to SP8, APP |
| Editing a one-time task | Its date and time are in the form; other settings change without a new time | Fixed. Before: the form turned it into a repeating one | SO1, SP11 |
| Once in the form (added 2026-12-22) | First in the list for a new task and a repeating one; starts at the next full hour; runs once, then Completed | Works. Before: only by asking in a chat | OF1, OF5 |
| Once at a time already past, or none | Refused in plain words, also when it passed while the form was open; nothing made | Works | OF2 |
| A repeating task to Once and back | Its time and day stay in the form; back after it ran, it is on again | Works | OF3 |
| Once in an hour the clocks skip or repeat, another time zone, a clock set back | The same moment as one made in a chat; never run twice | Works | OF4 |
| Choosing in the form's lists by keyboard | The list keeps the keyboard | Fixed. Before: each choice dropped it | OF5 |
| A one-time task past its time turned on | Says its time has passed | Fixed. Before: it ran that moment | SO2, SP12 |
| 29 February | Found years ahead, its year shown | Fixed. Before: no next run | SD29, SP10 |
| A date that never comes (30 February) | Refused | Fixed | SD29 |
| The 31st | Only in months that have one | Works | SD31 |
| History | The newest 200 kept; 30 shown, then Show more | Fixed. Before: only the newest 20 could be seen | SH1, SP9 |
| Something arriving while the form is filled in | The form stays | Fixed. Before: it was drawn over | SP13 |
| 200 tasks | Read and checked quickly | Works | SH1 |

## Memory

| What | Expected | Result | Test |
|---|---|---|---|
| Leaving before saving | The changes are there on coming back, and it says so | Fixed. Before: lost without a word | ML5, ML6 |
| A full disk | The old text stays, and it says so | Fixed. Before: the file was emptied | ML2 |
| Deleting one that changed outside | Not deleted; the new text shows | Fixed | ML3, ML8 |
| More than 30 folders | All in the menu | Fixed. Before: cut at 30 | ML7 |
| A file with a name Coder can't use | Named, with why | Fixed. Before: left out without a word | ML4 |
| 600 memories; the longest, too long, damaged, empty, HTML | Listed, searched, shown as text, saved back the same | Works | ML9 |

## Private chats

| What | Expected | Result | Test |
|---|---|---|---|
| While open: long output, to-dos, half a message | In no file of the app or the home folder, not in Activity, not on the server; only its own temporary folder | Works | APP |
| Closed by hand | Its temporary folder goes at once | Works | APP |
| The app killed | Nothing of it in the app's data; its temporary folder goes when the app opens again | Works | APP |
| Plan mode, an added folder | Not written in the browser's storage | Fixed. Before: its id stayed there after it closed | PC9 |
| Half a message when the sign-in ends | Not kept | Fixed. Before: written down for after sign-in | PC9 |

## Keeping chats

| What | Expected | Result | Test |
|---|---|---|---|
| The edge of 7, 30, 90, 365 days | Exactly that long is kept, a thousandth of a second more goes | Works | KE1 |
| A chat with no date, or one in the future | Kept | Works | KE1 |
| The first time | Nothing goes before the notice is answered | Works | APP |
| A shorter time picked | Asks first and says how many chats here would go | Fixed. Before: they went the moment it was picked | KE6 |
| The chat open on screen; a chat with a timed prompt to come | Kept | Fixed. Before: deleted | KE7 |
| The computer's clock years ahead | No listed chat and none made since loses its files | Fixed. Before: a new chat's files went | KE2 |
| The clock years behind; a damaged record | Nothing goes | Works | KE3, KE4 |
| A chat at work, or pinned | Keeps its files | Works | KE5 |
| Memory and the folder's own record | Never go | Works | KE, APP |

## The screens

From 360 to 1440 wide, light and dark, today's layout and the new one (FIT). Fixed: at 800 wide a task's card was a strip with its
buttons off the side; at 1100 its History ran into its instructions; on a phone the form cut off the permission choice and Memory
grew to five times the screen with a long name. Why a run failed is now shown whole.
