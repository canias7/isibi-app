# The phone, notifications and keeping the computer awake: every setting and limit, tested

2026-12-22. No paid call: stand-in servers, a scripted model, the real page in Chromium and the real desktop app.

**Remote Control: skipped for now.** Nothing about it was tested or changed in this pass.

Tests: `NT` = `coder/test/notify-page-1222.test.mjs`, `PH` = `coder/test/phone-page-1222.test.mjs`, `told` = the part "told" of
`coder/desktop/test/gap-app-live.mjs` (the real app; suite `gapapp-dry`, scenario `told`, on the Mac and Windows test buttons).
"Earlier" = a test that was already there.

## Notifications

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| A chat not on screen asks for approval, or asks a question | One notification each, with the chat's name and what it asks ("and 2 more" for several questions) | Works | NT1, told |
| It finishes, a short job too | "Coder finished · name", once | Works | NT1, told, earlier (batch24-fixes, sched-1215) |
| It broke off: the runner died | Told | **Fixed**: nothing was told | NT4 |
| It broke off: an error, or the time limit | "Coder stopped · name", with why | **Fixed**: it said "Coder finished" | NT4 |
| You pressed Stop | Nothing | Works by the code (your own Stop is left out); not driven | – |
| The chat is on screen and the window is in front | Nothing | Works | NT3, earlier (batch24-fixes, pushnotif-1209) |
| The chat is open, but Settings, Pages or New chat covers it | Told | Works | NT3, told, earlier (pushnotif-1209 PN9) |
| Clicking a notification: another chat | The window comes to the front and that chat opens | Works | NT2 |
| Clicking it: the open chat, covered by Settings | The chat shows | **Fixed**: nothing happened on the page | NT3, told |
| Clicking it with Coder's window put away (–) | The window comes back | Works | told |
| Coder's window closed (✕) or the app quit | Nothing: closing stops the chats too | As designed | by the code |
| Three chats finish at once | Three notifications, each opens its own chat | Works | NT2 |
| Switch "On for this computer" off, then on | Off: nothing shows and Send a test goes; on: back | Works | NT6 |
| The system gives no answer when asked to allow notifications | Said, and the switch goes back to off | **Fixed**: the switch stayed on and nothing was said | NT6 |
| "When a job finishes" and "When Coder needs you": each on and off | Each stops its own kind | Works | earlier (push, batch24-fixes, settings-screen-1211) |
| A switch clicked twice, fast | The last click is what is kept and shown | Works | NT6 |
| Clicked twice, fast, and the first save fails | What shows is what was saved | **Fixed**: it could show the other way round | NT6 |
| A save that fails | The server's reason, and the switch goes back | Works | NT6 |
| The server is away as the app opens | Asked again every 15 seconds until it says which are off | **Fixed**: asked once, so notifications you had switched off showed until the app was opened again | NT5 |
| Send a test; clicking the test's notification | One notification; the click opens nothing | Works | NT6 |
| In a browser: this device, its limits, a phone's browser with none | The rules of web push | Works | earlier (push CD187 to CD191, B19) |

## Keep computer awake

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Off until turned on; kept after a restart; held from the start; let go on quit | As the guide says | Works | told, earlier (desktop sched-1215 SD8) |
| On a real Mac and Windows: the system's own list of what keeps it awake | Coder's app is on it while on, and gone when off or quit | Works on both | told |
| Turned on twice | One hold | Works | NT8 |
| The saved file is empty, broken or holds another kind of value | Off | Works | NT8 |
| A Windows laptop with Modern Standby, on battery | Windows itself ends any such hold 5 minutes after its sleep time (its documentation for PowerSetRequest) | A limit of Windows; the guide now says so | – |
| The system refuses, or drops, the hold | Said under the switch | **Fixed**: it showed as on | NT7, NT8 |
| The choice can't be written to the disk | "It was not saved: it lasts until you quit the app." | **Fixed**: nothing was said | NT7, NT8 |
| It can't be read | Said | **Fixed**: it showed as off, with no word | NT7 |

## The page on a phone

At 320x640, 390x844 (dark) and 844x390 (on its side): the chat, Settings (Profile, General, Activity), Permissions, Pages, Schedule, Skills, Connectors, Memory and the guide.

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Every screen above | Nothing sticks out of the sides, no error | Works | PH1 |
| Typing boxes and menus on a touch screen | Letters of 16px or more: an iPhone zooms the page into anything smaller, and stays zoomed | **Fixed**: 12 to 14px | PH1, PH2 |
| Sign-in: the card and the email's code, at four sizes | Fits | **Fixed**: at 320px the code's card ran off the side with the bigger letters | PH2 |
| Sign-in with the phone on its side | Nothing over the card | **Fixed**: the two download buttons lay over it | PH2 |
| The sidebar: opened with ☰, closed by picking a chat or a tap beside it | Closes | Works | PH3 |
| Picking Plugins in it | It closes | **Fixed**: it stayed open over the page | PH3 |
| The sidebar while closed | Not seen | **Fixed**: its shadow lay over the chat's left edge | PH3 |
| The chats with the phone on its side | Can be scrolled to and opened | **Fixed**: the list had no height, so no chat showed | PH4 |
| The notch and the home bar | Nothing under them, upright or on its side | **Fixed**: the top and bottom of the sidebar and a page's window (its close button too) lay under them | PH5 |
| The keyboard up with a very long message | The box and its own row stay on screen | **Fixed**: the row was pushed off | PH6 |
| Turning the phone while typing | The words are kept | Works | PH6 |
| The model menu, Share, the tasks window, the / list, one 3,000-letter word, emoji and Arabic | Inside the screen | Works | PH6 |
| Settings, General | Opens at its top | **Fixed**: it opened half-way down, on a computer too | PH7 |

## The phone app itself

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| With no internet: its own page and Try again | Phone-sized | **Fixed**: it was laid out as wide as a computer's screen, so tiny | PH8 |
| Its address, name, icons, links and permissions | As set | Works | earlier (mobile M1 to M6) |

**Not tested, and why** (needs a real phone, or an account that isn't there):
- How an iPhone and an Android phone really move the page for the keyboard, the zoom into small letters, the notch, swipes, the back button and the microphone question. Chromium's phone size, touch and notch stand in for them.
- That a Mac really shows the notifications: see "Runs". It needs one look on a Mac with the installed, signed app.
- A real mouse click on a notification: the tests press the notification's own click handler.
- A computer really going to sleep: the system's list of holds is read instead.
- Notifications in the phone app: it has none. They need Apple's and Google's push accounts.

## Runs

- Linux, 2026-12-22: NT 8 of 8 and PH 10 of 10 in Chromium; told 10 of 10 in the real app (Linux here has no notification service: made, not shown).
- Real Windows, `gapapp-dry`, `told`: 15 of 15 (run 51077041585). Windows itself said each notification was shown. The first run, 51071641751, was 13 of 15: the test looked for the
  hold under SYSTEM, and Windows lists it under EXECUTION.
- Real Mac, the same: 13 of 15 (run 51077046879). Keep computer awake: all passed, the Mac's own list included. The two others: the app made each notification with the right words, but the Mac
  never said it was shown. An earlier Mac run of another suite was the same (51006929194). The test starts an unsigned copy of the app, which may be why; not proven. The test now asks a Mac only that it was made.
