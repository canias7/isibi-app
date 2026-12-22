# The desktop app, and the new layout on real Windows

Checked on 2026-12-22 with a made-up account and nothing on the network: no paid model or voice call. "Before" means a test showed it wrong
on the old code. Tests: `coder/desktop/test/desk-app-1222.test.mjs` (DA; the app's own main.js in a real Electron, in both looks),
`coder/test/one-view-1222.test.mjs` (O), `coder/desktop/test/window-state-1211.test.mjs` (WS), and `coder/desktop/test/one-view-live.mjs`
(PLACES; a real mouse and keyboard and pictures of the whole screen). On real Windows: the Windows test button's suite `places`
(scenarios `all`, `places`, `app`, or one test's name); on a real Mac: the same suite of the Mac button.

Runs: Windows, PLACES all 59 checks (run 51142899190) and DA 19 of 19 (run 51140480363); with quitting (DA13 to DA16), DA 26 of 26 (run 51160060124). Mac (run 51140628408), PLACES all passed and DA 16
of 17: the one was the test's own mistake (a Mac picks the word you right-click, so Copy shows beside Copy link), put right after and not run
on a Mac again; the shortcuts with real keys (DA3) are pressed on Windows and Linux only. Linux: all of DA, but Ctrl+Q after a reload in the
look of today, where the test desktop loses the keys; on Windows it works.

## The new layout (off by default)

| What | Expected | Result | Test |
|---|---|---|---|
| The switch off | Today's app, nothing changed | Works | existing V5, O8; DA in the look of today |
| Another account signs in | Coder opens; Screen control stays closed | Fixed. Before, on Windows, signing out quit the whole app | DA11 |
| The computer sleeps or is locked in Screen control, or with Coder's voice on | It is left as by its ✕; no microphone on, also after waking | Fixed. Before: it stayed on | DA10 |
| The voice view crashes | Screen control stops, Coder comes back, it opens again | Fixed. Before: a dead window stayed over the screen | DA7 |
| Coder's page crashes with its voice on | The microphone goes off | Fixed | by the code; the crash itself DA6 |
| The window closed with a dictation going on (Mac, or kept in the tray) | The dictation ends, its words kept | Fixed. Before: it went on listening | O11 |
| From a dictation to Screen control | The voice starts only once the dictation let go of the microphone | Fixed. Before: both at once for a moment | O11 |
| The window opens on Windows | No keyboard ring on the first icon | Fixed. Before: a ring round the Assistant's icon | O12, PLACES |
| Each voice's tools; one voice at a time; leaving by icon, ✕, closing, signing out | Only its own; stopped each time | Works | existing V3b, V4, V6; DA11 |
| The icons at 100 and 150 percent: normal, dragged, snapped, maximized, smallest, full screen | At the same place on the screen in all three places | Works | PLACES |
| Dragged by its title bar, snapped with the Windows key, a double click on the title bar, minimized, Alt+F4, its taskbar button | As any Windows app | Works | PLACES |
| Snapped to a half on a screen under 1920 points wide (1920x1080 at 150 percent is 1280) | A half | The window is never narrower than 960, so it covers more than its half | PLACES (a choice) |
| Screen control on Windows | | The app has no taskbar button while it is open: its icons, the ✕, the tray, or opening the app again bring it back | by the code (a choice) |

## Starting, and the window

| What | Expected | Result | Test |
|---|---|---|---|
| Opened again while it is open (minimized, hidden, three times at once) | The second ends in about two seconds and touches no file; the first comes up | Works | DA4 |
| Its place, size and maximized state | Kept | Works | DA8 |
| Started hidden at login, last left maximized | Stays hidden; fills the screen when it is opened | Fixed. Before: maximizing a hidden window could show it | DA8 |
| A saved place on no screen, a tiny size, a damaged file | The usual place, on the screen | Works | DA8 |
| A screen smaller than 960 by 600 points (large scaling) | The window fits it | Fixed. Before: its bottom was past the edge | WS5 |
| Opening in the dark look | No white flash | Fixed | by the code |

## The menu, the keys and right-click

| What | Expected | Result | Test |
|---|---|---|---|
| New chat (Ctrl/Cmd+N) from a chat, from Settings, with the window away | The new chat's screen; the page isn't loaded again | Fixed. Before: it reloaded the page, ended its terminals and opened the last chat | DA2, DA3 |
| Reload, zoom in, out and actual size | Zoom stops at 50 and 200 percent | Works | DA2, DA3 |
| Full screen with the window hidden | Nothing | Fixed. Before: the hidden window came up | DA2 |
| Every key in the menu | Each does one thing | Works | DA2 |
| Right-click in a text box, on picked words, a link, a picture | Spelling, Add to dictionary, Cut, Copy, Paste, Select all, Copy link, Copy image | New. Before: nothing opened | DA1, DA12 |
| Right-click where the page has its own menu | Only the page's | Works | DA12 |
| The tray: Open Go Farther, Open Coder, Quit | Each does it | Works | DA2 |

## Quitting while Coder works

"Coder is still working. Quit anyway?", with Keep working (the default, also Escape) and Quit. Before, every row quit at once and ended the
work. Also tested in `coder/desktop/test/quit-ask-1222.test.mjs` (QA) and, with a real chat's runner, `coder/test/quit-working-1222.test.mjs` (QW).

| What | Expected | Result | Test |
|---|---|---|---|
| The menu's Quit, Ctrl+Q, Alt+F4, the window's ✕ where it quits, the tray's Quit, the system's (the Dock) | Asked, before anything is stopped | New | DA13, DA16 |
| Today's look: the voice view's ✕, and Coder's own ✕ and Close Coder, which stop Coder's work | Asked too | New | DA13 |
| Restart to update; "Quit and stop the helper" | Asked before the installer starts, or the helper is removed | New | QA4; by the code |
| Two chats or more | "2 chats are still working. Quit anyway?" | New | DA13, QA1 |
| Quit pressed again while it is open | The same question, never a second one | New | DA13, QA2 |
| Keep working | Nothing was stopped; the window stays as it was | New | DA13, DA16 |
| What counts | A turn, a background command, a helper, a workflow, a scheduled task that is running | New | QW1, QW2 |
| What doesn't | A chat that is idle or only waits for an answer or approval; closing that only hides the window | No question | DA14, QW1, QW2 |
| The window hidden or minimized | The question on its own, or over the voice view, where it is seen | New | DA13, DA16 |
| The work ends while it is open | It goes and the app quits | New | DA15, DA16, QA3 |
| A chat, or the page, answers nobody | A second at most, then what the app last knew of the chat; Quit quits | New | DA15, QW2 |
| The computer shuts down, restarts or logs out, or the system ends the app, also with the question open | Not held up | Works; on a Mac the app could stop a shutdown even before this, by saying goodbye to Remote Control first (by the code) | DA15, DA16 |
| Delete data on this computer, after DELETE was typed; signing out | Not asked | As before | by the code |

## Links and downloads

| What | Expected | Result | Test |
|---|---|---|---|
| http, https and mailto links | The person's own browser or mail | Works | DA5 |
| javascript, file, data, smb and system-settings links | Nothing | Works | DA5 |
| A 100,000-character link | No crash | Works; a refusal by the system is no longer an unhandled error | DA5 |
| gofarther:// links: wrong, empty, too long, with another address | Ignored; only the exact sign-in link is read | Works | DA4, DA5 |
| Downloads: odd characters, another alphabet, a 300-letter name | Saved whole, with a safe name | Works | DA5 |

## When something is wrong

| What | Expected | Result | Test |
|---|---|---|---|
| No internet at the start | "Can't reach Go Farther", Try again, and it opens by itself | Works; now in the dark look too | DA9 |
| Go Farther's server fails (an error from 500 up) | A page that says so, and Try again | Fixed. Before: the server's raw error, with no way out | DA9 |
| The page crashes | It loads again; three times in a minute, it says so and waits | Fixed. Before: an empty window until the app was quit | DA6 |
| The page doesn't answer | Asked once: Wait, or Load again | Fixed. Before: nothing | DA6 |

## Not tested here

- Real sleep: the system's sleep and lock signals were made by the test, as a test machine can't be put to sleep.
- The installed app (its own icon and name in the taskbar): these runs use Electron itself, so the taskbar says "Electron".
- Two real screens with different scaling. A second screen was tried with a made-up one on Linux only.
- Quitting on a Mac (DA13 to DA15): not run on a Mac. There the question always hangs on a window, so one that was put away comes up for
  it; the Dock's Quit, Cmd+Q and a real shutdown are by the code.
- A real shutdown or log-out. On Windows its question was put to every window of the app; on Linux the system's signals were made by the test.
- The restart to update in the installed app: the updater with a made-up download (QA4).
