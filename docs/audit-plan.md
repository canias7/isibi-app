# Front-end audit plan (draft, 2026-12-12)

Not started yet. It runs after the look from the target video (`docs/target/`) is built
and deployed, on a stronger model.

## Goal

Find every bug in Coder's page (`coder/public/`), the desktop app's side of it
(`coder/desktop/`) and the phone app (`coder/mobile/`), with dropped messages first.
Each bug comes with a recording or a test that shows it, then gets fixed with a test.

## How we test

- The real desktop app against live gofarther.dev, with Grok (owner approves the model calls).
- Recorded every time, then checked three ways:
  1. 10–20 frames per second around the key moments, set beside the target video.
  2. Frame-by-frame differences, which flag flicker, jumps and text that vanishes.
  3. A log from inside the page: every message received, every redraw, layout shift,
     scroll jump and timer value, checked against rules.
- Phone size (390x844) as well as desktop size.

## Areas, in order

1. **Messages getting lost.** Every event the runner sends must show on the page once, in order:
   - fast turns, slow turns, long turns, many steps;
   - two chats running at once, switching chats mid-turn, leaving and coming back;
   - the window losing focus or sleeping, the network dropping and coming back;
   - reloading mid-turn and restarting the app mid-turn;
   - sending while a turn runs (the queue), sending twice fast, Stop then send.
   - Compare the runner's own log of events with what the page drew.
2. **Sending and showing messages.** The person's message shows instantly and never jumps;
   attachments and paste chips; no duplicates when the server copy arrives.
3. **Streaming and the steps line.** Words stream smoothly; a new steps line after each text;
   timers never reset; summaries are correct; asks (Yes/No) work and are never lost.
4. **Chats list (sidebar).** New chats appear at once with the right icon; rename, pin, delete;
   the order and the unread/running dots are right; search.
5. **New chat home.** Repo, then branch in the same list; folder pick and trust; nothing cloned
   before sending; errors (no access, empty repo, clone fails) are clear.
6. **Panes.** Terminal, Browser, Changes, Files: open/close, one at a time, sizes,
   keyboard shortcuts, editing and saving, right-click menu.
7. **Title bar and buttons.** Every button works, has a hover and a selected state, and a tooltip.
8. **Settings, Tools, Schedule, Plugins, Pages.** Every control saves and survives a reload.
9. **Errors and edge cases.** Signed out mid-chat, the Worker down, Grok errors, huge files,
   huge outputs, very long chats (speed), empty states.
10. **Speed.** Start-up time, opening a long chat, typing lag, memory after an hour.
11. **Phone app.** The same flows at phone size; keyboard covering the box; switching apps.

## Output

- One list of bugs, each with: what happens, how to make it happen, a recording or frames,
  and how bad it is.
- Fixes in batches by helpers, each with tests, an owner-notes entry and a push.
- A final recording of the whole target flow compared with `docs/target/coder-flow-v5.mp4`.
