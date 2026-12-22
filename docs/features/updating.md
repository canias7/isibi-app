# Updating from the released app (0.1.89)

Checked on 2026-12-22. The released app, 0.1.89 (commit 50e842cf7), was run for real with its own page, server code and agent, and made chats, settings
and files in a data folder of its own. The new parts then opened that same folder. A scripted model and a stand-in site: no paid call, no real
account, nothing built or published. "Before" means a test showed it wrong on the old code.

Tests: `coder/desktop/test/updating-live.mjs` (LIVE, button suite `updating-dry`), `coder/desktop/test/updating-1222.test.mjs` and
`coder/test/updating-1222.test.mjs` (UPD1 to UPD6), `coder/desktop/test/accounts-1222.test.mjs` (AC11, AC12).

| Where | Result |
|---|---|
| Windows | 329 of 329 (run 51182601540) |
| Linux | 301 of 302: once the app did not open on the busy machine; that part alone, run again: 36 of 36 |
| Linux, from the much older `desktop-76` (2026-12-18), parts `update` and `back` | Everything a person made was there. The only difference is one setting taken out before 0.1.89 |
| Mac | Not run on a Mac. There is no Mac button for this suite yet: it is `updating-live.mjs`, all parts |

## Which order: the site first, or the app first?

**Both orders are safe. Deploy the page and the agent's code first, then release the app.**

| Order | Expected | Result | Test |
|---|---|---|---|
| Installed 0.1.89 with the new page, server and agent code | Everything made before is there; old chats go on; every screen opens | Works | LIVE `deploy` |
| The site changes while a chat works in 0.1.89 | The turn finishes; a waiting question shows on the new page and its answer is taken | Works | LIVE `live` |
| The new app while the site is still the old one | The same. The app keeps running the agent code the site gave it, so the agent's fixes only come with the deploy | Works | LIVE `early` |
| The new app with the new site | The same | Works | LIVE `update` |
| Back to 0.1.89 after the new app was used | Everything is there, also what was added since | Works | LIVE `back` |

## What was carried over, in every order above

| What | Result |
|---|---|
| Chats: short, 26 messages long, a picture and a file, a sent file, a plan, a question and a permission card left unanswered, a command in the background, one with an environment, one without a folder, one in its own copy (Linux; 0.1.89 can't make one on Windows) | All open as they were: messages, answers, steps, what Coder reads. An unanswered card says the turn was cut off, as in 0.1.89 |
| A new message in an old chat | Coder is given what was said before, your own instructions with their imports, skills and helpers |
| Rewind points, names, pins, Recents | As they were |
| Settings, permission rules (allow, ask, deny), trusted folders | As they were, and the rules still hold |
| A saved environment with its secret; a connector on this computer with its key | As they were; the connector answers with its key |
| Scheduled tasks, a chat's timers | As they were; an old task runs in the new app |
| Voice settings, Keep computer awake, look, Activity, what the page keeps in the window | As they were |
| Signed in | Stays signed in on Windows. This Linux has no keychain, so it asks at each start, as before |
| The app killed seven times during its first start | Nothing lost |
| The new layout switched on over old data, then off | Nothing lost |

## Found and fixed

| What | Before | Now | Test |
|---|---|---|---|
| Two accounts used 0.1.89 on one computer | The first clean-up after the update could delete the second account's old chat files | A chat the old record doesn't name is left alone | AC11 |
| A helper with a letter outside A to Z in its name, such as "Prüfer" | Started with none of its memory | Its old memory is copied to its new folder; the old one stays | UPD1, UPD2 |
| The small file with this computer's id damaged | Every chat was gone from the list for good | It is kept twice, and mended from the copy | UPD5, LIVE `damaged` |
| The list of scheduled tasks or folders half written | Read as empty, and the next change wrote over it | Written whole; a damaged one is kept beside the new one as `.damaged` | UPD3, UPD4 |
| The record of who uses this computer half written | The computer counted as one person's, so another account's chats could go | It still counts as shared | AC12 |
| A new chat or scheduled task with the Worktree switch on, on Windows | Never started: "The worktree could not be made" (0.1.89 too) | Starts | UPD6, LIVE `update` |

## Limits

- 0.1.89 did not write down whose tasks, timers, sent files and voice talk were on a computer. They go to the first account that signs in after the update.
  Someone who was signed in keeps theirs. If they had signed out, and another person signs in first, that person gets them.
- A computer's id damaged before the first start of the new app can't be brought back: there is no copy yet.
- Seen in some Linux runs, not caused by the update and not fixed here: seconds after signing in, the page went back by itself to the chat opened just before.
- Not tried: a chat in a real GitHub repository, account plugins, open terminals (0.1.89 doesn't keep them after it quits), messages waiting in line
  (0.1.89 doesn't keep them either), and the real installer replacing the app.

Proved elsewhere: the update button and signed agent code, and two accounts in the new app (`settings-accounts-updates.md`); the window's place
(`desktop-app.md`); plugins (`plugins-skills.md`).
