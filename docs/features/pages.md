# Pages: every setting and limit, tested

2026-12-22. No paid call and no real account: the real Worker (`coder/worker.js`) on storage in memory with the live bucket's
conditional writes, and the real app and page wrapper in Chromium with each site in its own process, as desktop browsers and the
desktop app have it (`coder/test/pages-harness-1222.mjs`), on Linux. Compared with Claude Code's artifacts page
(code.claude.com/docs/en/artifacts). The tool Coder publishes with is in `docs/tool-by-tool.md`, section 14.

Tests: `PU` = `coder/test/pages-people-1222.test.mjs`. "Tried" = driven by hand-written scripts in this pass, with no lasting
test. "Earlier" = a test that was already there (its file named).

## The Pages screen

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| No pages; 2 pages | Says how to make one; a card for each | Works | tried |
| 300 and 1,200 pages | Opens, with a preview for the cards on the screen only | **Fixed**: 1,200 pages took 2,406 storage reads, over what one request may make on the live server (under 40 now), and 54 previews loaded at once | PU7, PU13 |
| ⋯ menu, Pin, Versions on a long list | At once; nothing else changes | **Fixed**: every preview loaded again at each click, 7 seconds with 1,200 pages | PU13 |
| Scrolling far down | Previews far away are let go | **Fixed**: all were kept | PU13 |
| Long names, HTML and emoji in a name | Shown as text; cut with … on the card; at most 80 characters kept | Works. **Fixed**: an emoji at the cut was left in half | PU18, tried |
| Sort: last opened, last updated, name, newest; type filter; pinned first | As named | Works | earlier (pages-b-1207, pages-grid-1130) |
| Search pages (added 2026-12-22, see below) | Finds any page by title or description | Works | PS1–PS7 |
| Rename | The page Coder follows has none (decided earlier); a page's name comes from its title | As designed | – |
| Delete | Everything of the page goes | **Fixed**: its versions, the files and pictures beside it and its shared data stayed, and the pictures still opened from their addresses | PU1 |
| Delete while the page is open elsewhere | The open copy says it is not there any more | **Fixed**: it stayed open | PU11, tried |
| Coder can't be reached, or a server failure, on any button | The words say so and the list stays | Works | PU22 |
| A page whose code loops for ever | The list keeps working | Works in browsers and the desktop app (tried in the real one). **Fixed** for apps where the page shares the app's thread, as on phones: the preview is shown without its scripts the next time. Not tried on a real phone | PU14 |

### Search pages

`PS` = `coder/test/pages-search-1222.test.mjs`. Pictures: `docs/screens/pages-search-1222-*.png`.

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| What matches | Every word typed, in any order, in the title or the description; capitals, accents, Hebrew and Arabic marks, the kind of quote or dash and hidden marks don't count | Works | PS1, PS2 |
| Which pages | All of them, and the ones shared with you; with a type picked, your pages of that type | Works. The screen gets every page's title and description in one answer, so a search asks the server nothing | PS2, PS3, PS5 |
| 1,200 pages, fast typing | The last one is found; no preview loads for words half typed (they wait 0.3 seconds after the last letter) | Works | PS5 |
| Nothing found | "No pages match “…”." (at most 80 characters of what was typed) | Works | PS2, PS6 |
| ✕ and Escape | Clear the words; Escape over an open page closes the page and keeps them | Works | PS2 |
| Coming back from a page, or to the screen | The words are still there, until the app or the tab is closed or loaded again | Works | PS2 |
| The list drawn again while you type (a pin, a sort) | The words and the cursor stay | Works | PS3 |
| A new page from a template | The words are cleared, so it shows | Works | PS3 |
| No pages; a slow server; the list can't be read | No box | Works. **Fixed**: a list that couldn't be read also said "No pages yet" | PS4 |
| Keyboard, screen reader | Tab reaches the box and the ✕; "Search pages", "Clear search", and how many were found is said | Works | PS2 |
| Phone width, right-to-left words, light and dark, both looks | Fit | Works | PS6, PS7 |

## A page open

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Over the chat in its window (drag, bigger, Copy link, Esc) and in its own tab | Both open it | Works | earlier (pages-round2-1130), tried |
| A new version while it is open | Shows by itself in every open copy, in about 8 seconds | **Fixed**: only after a reload. It waits while the person is typing on the page | PU11 |
| Someone's access taken away while it is open | It closes for them | **Fixed**: it stayed until a reload | PU11 |
| Offline, or a server failure | Says so, with Try again | **Fixed**: any server failure read "This page is private or does not exist." | PU10 |
| Left open over an hour | Comments and live data keep working | **Fixed**: the sign-in was read once, at opening, and runs out after an hour | – (read in the code) |
| 31 MiB page; 33 MiB page | Opens; refused with its size | Works (30 MiB opens in 2.4 s) | PU18, tried |
| Page with a script, picture and style file beside it | All load | Works | PU20 |
| Page code that throws, or a form that posts to another site | Only the page is affected; the form goes nowhere | Works | tried |
| Scripts from Plotly's own address | Allowed, as in the documented app | **Fixed**: five script addresses were allowed, six are documented | tools-audit-1129-artifact |

## The page and the app kept apart

| What the page's code tries | Expected | Result | Test |
|---|---|---|---|
| Reading the app's window, sign-in, storage or cookies | Refused | Works | PU8 |
| Calling Coder's server as the person | Refused | Works | PU8 |
| Reaching another site, or sending the whole tab there | Refused | Works | PU8 |
| Opening the Comments panel by itself | Not possible | **Fixed**: it could, over and over, taking the cursor each time | PU9 |
| Two device questions at once (camera, microphone) | One at a time | **Fixed**: one box lay on top of the other | PU15 |
| Pop-ups, service workers, putting the app in a frame | A pop-up has no sign-in; the rest refused | Works | tried |

## Versions

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| View an old version | As it was, with its own scripts and files; it changes no live data | **Fixed**: a page drawn by its script was blank, and one over 200,000 characters was cut | PU6, PU12, PU20 |
| That view's address | Ten minutes, that version only, owner only | Works (new) | PU6 |
| Compare | Every changed line | **Fixed**: only the first 2,000 lines were compared, so a change further down read "No differences." The first 600 lines of changes are shown, with how many more there are | PU12 |
| Restore | Published again as the newest | Works | earlier (pages-a-1130, pages-lt6-1202) |
| Two publishes of one page at the same moment | One goes in; the other is told and gets the live page to build on | **Fixed**: both were told it worked and one was lost | PU3 |
| 50 versions kept | The oldest go | Works | PU21 |

## Sharing

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Can view, Can comment, Can edit, Remove | Each does what it says, at once | Works | PU5 |
| Public link; Always share latest version; a chosen version | As named | Works | PU3, earlier (pages-docs-1201) |
| Link opened signed out, by someone not invited, or after Delete | "This page is private or does not exist." | Works | PU1, PU5 |
| Made private while a chat is publishing the page | Stays private | **Fixed**: the publish put it back to public | PU3 |
| Several people invited at the same moment | All are in | **Fixed**: the last save removed the others | PU2 |
| Invite link: accepted, a lower one after a higher, turned off, page deleted | The higher role stays; a dead link says so | Works | PU19 |
| An address that is refused | The reason, and the address stays to correct | **Fixed**: the box was emptied | PU10 |
| Offline | Says so, with Try again | **Fixed**: it stayed on "Loading…" | PU10 |
| On a phone | Fits, with a gap at each side | **Fixed** on the page's own tab: it was a little wider than the screen, one switch lay against its words, and a long list of people could not be scrolled | PU17 |

## Comments

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Comment, reply, resolve, reopen; on the page or one element | Saved and shown | Works. **Fixed** for pages with files beside them: picking an element did nothing | PU9, PU20, earlier (pages-b-1130) |
| Words half written | Stay through every redraw, error and update | **Fixed**: any other button, or an error, emptied the box | PU9 |
| Several people at the same moment | All are kept | **Fixed**: the last save removed the others | PU2 |
| 4,000 characters; 4,001 | Kept whole; refused with both numbers | **Fixed**: cut with no word | PU4 |
| 200 threads and 100 replies in one; one more | Drawn in a third of a second; refused in words | Works | PU18, tried |
| On a part that has since moved, changed or gone | Found where it is now; or says it changed, or is no longer there | **Fixed**: it marked the wrong part, or did nothing | PU16 |
| Someone else's comment while the panel is open | Shows by itself | **Fixed** | PU11 |
| Send to Coder | Owner and editors only, as documented | **Fixed**: anyone who could comment could start a turn in the owner's chat | PU5 |
| Pause replies, Pause all | Kept and shown on the card | Works | earlier (pages-docs-1201), tried |

## Live data

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Two people writing the page's shared data or its database at once | Both are kept | **Fixed**: the later one removed the other, and both were told "saved" | PU2 |
| Sizes: 256 KB of shared data, 100 files added by people, 1 MB database | Refused in words past them | Works | PU21, earlier (pages-1202) |

## Looks

| Where | Result | Test |
|---|---|---|
| Phone width, light and dark: list, menu, Versions, share box, page window, comments | Fit (`docs/screens/pages-1222-before.png`, `pages-1222-after.png`) | PU17 |
| The new layout (off by default), light and dark: list, menu, page window | Fit | tried |

## Not tested

- A Mac: not run on a Mac (`pages-people-1222`, all of it). Nothing here differs by system.
- A real phone: phone width in Chromium only; the looping page (PU14) is by its mark, not by a real freeze.
- The live site.
