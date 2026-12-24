# Updating from the released app (0.1.89)

Checked on 2026-12-22, 2026-12-23 and 2026-12-24. The released app, 0.1.89 (commit 50e842cf7), was run for real with its own page, server code and agent, and made chats, settings
and files in a data folder of its own. The new parts then opened that same folder. A scripted model and a stand-in site: no paid call, no real
account, nothing built or published. "Before" means a test showed it wrong on the old code.

Tests: `coder/desktop/test/updating-live.mjs` (LIVE, button suite `updating-dry`), `coder/desktop/test/updating-1222.test.mjs` and
`coder/test/updating-1222.test.mjs` (UPD1 to UPD6), `coder/test/stay-1223.test.mjs` (ST1 to ST5),
`coder/desktop/test/window-state-1211.test.mjs` (WS-carry), `coder/desktop/test/accounts-1222.test.mjs` (AC11, AC12).

| Where | Result |
|---|---|
| Linux, 2026-12-24, with chats kept on the computer | 544 checks: 543 in one run of everything; the last one was the test's own (it compared a counter that only counts on), corrected, and its parts `update` and `back` again: 161 of 161 |
| Linux, `stay` | 2 of 2 |
| Windows and Mac, the new checks | Not run yet: suite `updating-dry`, scenarios `all`. The run before them stopped in five scenarios on Windows, each time on an old chat that is no longer shown |
| Windows, 2026-12-23, before chats were kept on the computer | 367 of 368 (run 51230381432), the one corrected and passed in run 51234438456 |
| Linux, from the much older `desktop-76` (2026-12-18), parts `update` and `back` | 111 of 111, on 2026-12-22. (One setting taken out before 0.1.89 is not counted) |

## Which order: the site first, or the app first?

**Both orders are safe. Deploy the page and the agent's code first, then release the app.**

| Order | Expected | Result | Test |
|---|---|---|---|
| Installed 0.1.89 with the new page, server and agent code | Everything made before is there; its chats go on; every screen opens | Works | LIVE `deploy` |
| The site changes while a chat works in 0.1.89 | The turn finishes; a waiting question shows on the new page and its answer is taken | Works | LIVE `live` |
| The new app while the site is still the old one | The same. The app keeps running the agent code the site gave it, so the agent's fixes only come with the deploy | Works | LIVE `early` |
| The new app with the new site | Settings, memory, tasks, folders and sign-in are as they were. **Chats made by 0.1.89 are not shown** (decided 2026-12-24): each, opened by a link, says it is from an earlier version; what the site has of it, its files and its folder are not touched; its timed prompt is switched off, kept, and named in one notice | Works | LIVE `update`, `live`, `kill`, `damaged`, `layout` |
| The version after the new one, over chats made in the new one | Every chat whole and going on: after a normal update, one in the middle of a turn, a kill during its first start, and with damaged files | Works | LIVE `next`, `live`, `kill`, `damaged` |
| Back to 0.1.89 after the new app was used | Everything is there, also what was added since | Works | LIVE `back` |

## What was carried over

Chats: from 0.1.89 while the installed app stays 0.1.89 or the site is still the old one; from the new app to the version after it. The rest: in every order above.

| What | Result |
|---|---|
| Chats: short, 26 messages long, a picture and a file, a sent file, a plan, a question and a permission card left unanswered, a command in the background, one with an environment, one without a folder, one in its own copy (Linux; 0.1.89 can't make one on Windows) | All open as they were: messages, answers, steps, what Coder reads. An unanswered card says the turn was cut off, as in 0.1.89 |
| A new message in an old chat | Coder is given what was said before, your own instructions with their imports, skills and helpers |
| Rewind points, names, pins, Recents | As they were |
| A chat left in Plan mode | Still in Plan, and it changes nothing, also when the app was killed a moment later |
| Written memory (MEMORY.md, really saved by 0.1.89) | The same file, on the Memory page, and given to Coder |
| An output style in use | Still used |
| The account's plugins and own skills | Still there, and given to Coder |
| Settings, permission rules (allow, ask, deny), trusted folders | As they were, and the rules still hold |
| A saved environment with its secret; a connector on this computer with its key | As they were; the connector answers with its key |
| Scheduled tasks, a chat's timers | As they were; an old task runs in the new app |
| Voice settings, Keep computer awake, look, Activity, what the page keeps in the window | As they were |
| Signed in | Stays signed in on Windows. This Linux has no keychain, so it asks at each start, as before |
| The app killed seven times during its first start | Nothing lost |
| A chat's own file cut in half, or with half a line at its end | That chat stays listed and says it could not be read; the file is not written over; every other chat is whole |
| The new layout switched on over old data, then off | Nothing lost. Its window opens where Coder's was |

## Found and fixed

| What | Before | Now | Test |
|---|---|---|---|
| Two accounts used 0.1.89 on one computer | The first clean-up after the update could delete the second account's old chat files | A chat the old record doesn't name is left alone | AC11 |
| A helper with a letter outside A to Z in its name, such as "Prüfer" | Started with none of its memory | Its old memory is copied to its new folder; the old one stays | UPD1, UPD2 |
| The small file with this computer's id damaged | Every chat was gone from the list for good | It is kept twice, and mended from the copy | UPD5, LIVE `damaged` |
| The list of scheduled tasks or folders half written | Read as empty, and the next change wrote over it | Written whole; a damaged one is kept beside the new one as `.damaged` | UPD3, UPD4 |
| The record of who uses this computer half written | The computer counted as one person's, so another account's chats could go | It still counts as shared | AC12 |
| A new chat or scheduled task with the Worktree switch on, on Windows | Never started: "The worktree could not be made" (0.1.89 too) | Starts | UPD6, LIVE `update` |
| The window in the new layout, the first time | Opened at the usual size in the middle, at the normal zoom | Opens where Coder's window was, with its zoom. A small window gets the usual size on the same spot | WS-carry, LIVE `layout` |
| A chat put in Plan, or a folder in Manual, shortly before the app was killed or crashed | Came back in Auto, and the next message changed files unasked | Kept on the disk at once (`kept-modes.json`) | KS3, LIVE `update`, `next` |

## A chat you opened stays open

**The rule: once you have opened or started a chat, nothing moves you to another one unless you press something or ask the voice to.** What you typed stays with its chat.

The fault: up to 25 seconds after signing in, the page went back to the chat opened just before. The voice view starts at sign-in and asks the page
which chat is open. The page was still loading, so the answer came 20 seconds late, and the voice then sent the page to that chat.
On the old code, LIVE `stay` (`UPD_ONLY=stay UPD_SEED=4711`) shows it 3 times in 12 rounds and prints who asked. On the new code, none.

| What could move you | Before | Now | Test |
|---|---|---|---|
| The voice view opening | Sent the page to a chat that had been open | Never moves the page | ST5, LIVE `stay` |
| A chat the voice was asked for while the page couldn't show it | Shown late, over a chat you had opened since | Not shown over it | ST1 |
| The same with the installed 0.1.89 and the new page | The same | A chat opened in the last 5 seconds stays | ST2, LIVE `stay` with `UPD_STAY=old` |
| Another chat, or New chat, pressed while a new chat was being made | The new chat opened over it | Yours stays; the message waits in the new chat's box | ST3 |
| The page loaded again, or crashed | Back on the newest chat; words typed in other chats were lost | The same chat, or New chat, with the words in every chat. Pictures and files in the box are not kept | ST4, LIVE `stay` |
| The window made too narrow for split view | The second chat closed, even while you wrote in it | The chat you are in stays | SP2 |

Looked at and right already: notifications and links (only when clicked), scheduled tasks and screen control (never switch), the start (only until you
press something), Keep chats for (never the open chat), and an app update (it starts again on the newest chat). The new layout has the same code and passes `stay` too.

## Limits

- 0.1.89 did not write down whose tasks, timers, sent files and voice talk were on a computer. They go to the first account that signs in after the update.
  Someone who was signed in keeps theirs. If they had signed out, and another person signs in first, that person gets them.
- A computer's id damaged before the first start of the new app can't be brought back: there is no copy yet.
- Not tried: a chat in a real GitHub repository, open terminals (0.1.89 doesn't keep them after it quits), messages waiting in line
  (0.1.89 doesn't keep them either), and the real installer replacing the app.

Proved elsewhere: the update button and signed agent code, and two accounts in the new app (`settings-accounts-updates.md`); the window's place
(`desktop-app.md`); plugins (`plugins-skills.md`).
