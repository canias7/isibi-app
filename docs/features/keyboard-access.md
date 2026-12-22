# The keyboard alone, big text, screen readers, high contrast and less motion

Checked on 2026-12-22 in a real browser (Chromium on Linux, light and dark) with real key presses, a made-up app and a made-up server: no paid
model call, no real account. "Before" means it was seen wrong on the old page. Tests: `coder/test/keyboard-access-1222.test.mjs` (KA) and
`coder/desktop/test/voice-places-look-1222.test.mjs` (VP). Besides those, each screen was read with axe-core, a public accessibility checker
used only for testing, and walked through with Tab. The code is in `coder/public/coder-keys.js` and `coder-keys.css`.

## The keyboard alone

| What | Expected | Result | Test |
|---|---|---|---|
| Pages, Schedule, Plugins, Memory, Settings, More, Share, and every menu under the message box, opened with Enter | The keyboard goes into what opened | Fixed. Before: it stayed on the button behind, or was lost | KA1 |
| Esc in each of them | Closes it, and the keyboard is back on the button it came from | Fixed. Before: Pages and Schedule stayed open; most others lost the keyboard | KA1 |
| Esc in Changes or Files | Closes the panel, not while typing in it | Fixed | crawl |
| Esc with a menu open while Coder works or waits for an approval | Closes the menu only | Fixed. Before: it also chose No on the approval card behind it | KA5 |
| Tab in a window that covers the page | Goes round inside it | Fixed. Before: it left the window for the page behind | KA2 |
| Tab, arrows, Home, End in a menu | Arrows move; Tab leaves and closes it | Fixed | KA2 |
| A chat opened from the list | The keyboard is in its message box | Fixed. Before: it stayed in the list | KA3 |
| Getting past the sidebar | The first Tab offers "Go to the message box" | Added | KA3 |
| A button that disappears when pressed (a card answered, an item deleted) | The keyboard goes to the next one, or the message box | Fixed. Before: lost | crawl |
| Where the keyboard is | One blue line, on every button, row and link | Fixed. Before: about 20 kinds had only a slightly darker ground, and "No, keep planning" nothing | KA8 |
| Scrolling the chat | Tab reaches it; arrows and Page Up and Down scroll | Fixed | KA7 |
| The terminal | Ctrl+` hides it and gives the keyboard back; again, and it is in the terminal | Fixed. Before: the second time the keyboard stayed outside | KA13 |
| An icon with no words | Its label shows when Tab reaches it, not only for the mouse | Added | crawl |

## The shortcuts

| What | Expected | Result | Test |
|---|---|---|---|
| Ctrl+Z on a French keyboard | Undoes typing | Fixed. Before: it closed the chat, or a tab in the browser | KA4 |
| Ctrl+minus on a German or Nordic keyboard | Makes the page smaller | Fixed. Before: it also opened the shortcuts | KA4 |
| Ctrl+/ where / needs Shift | Opens the shortcuts | Fixed. Before: nothing | KA4 |
| Russian, Greek, Arabic and other letters | The key in the same place | Fixed for all of them; some worked before | KA4 |
| { [ ] } typed with AltGr | Typed | Works | KA4 |
| The list of shortcuts | Every one there is, and what it does | Fixed. Before: it missed 11, new chat, search, Settings and the size of the page among them | `help-1206` H3 |
| [ and ] on a keyboard that needs AltGr for them | | Limit: the two keys right of P work instead, or Ctrl+Tab | |

## With a screen reader

| What | Expected | Result | Test |
|---|---|---|---|
| Coder's answer | Read once, when whole; never word by word; code only named | Fixed. Before: nothing was said | KA6 |
| A question, an approval, a key asked for | Said at once | Fixed. Before: nothing was said | KA6 |
| The seconds counting while Coder thinks | Not read | Fixed. Before: read again and again | KA6 |
| The / and @ lists | The one the arrows are on is read | Fixed. Before: nothing was said | KA6b |
| Whose words a message is | "You said", "Coder said" | Added, not visible | KA7 |
| The chat's name | A heading | Added, not visible | KA7 |
| Everything to press or fill in | Has a name | Fixed: the notifications switch, the connectors search, a question's choices, the model button (its choice was hidden) | KA7 |

## Seeing it

| What | Expected | Result | Test |
|---|---|---|---|
| Small grey, green and amber words | 4.5 to 1 against what is behind them, in both looks | Fixed. Before: 2 to 3.5 to 1 in about 150 places | KA9 |
| 200 and 400 percent, on every page and card | Nothing off the side | Works | KA10 |
| 400 percent on a small screen (320 by 256) | The chat keeps a part of the window | Fixed. Before: 22 pixels of it were left, and the message box was cut off | KA14 |
| Very long words, a long chat name | Wrapped or shortened with … | Works | crawl |
| Arabic and Hebrew, mixed with file names | Right to left, in order | Fixed. Before: from the left, with the order mixed up | KA14 |
| Contrast themes (Windows) | Switches, chosen rows, menus and the keyboard's place can be told | Fixed. Before: an on switch looked like an off one | KA11 |
| Less motion | Nothing moves, spins or glides | Fixed. Before: only some things stopped | KA12 |
| Small buttons under a finger | At least 24 pixels | Fixed: 11 kinds take a press a little around them. Nothing looks different | crawl |
| The three place icons in Screen control, over white, black and busy pages | Can be seen | Fixed | VP1 |

## Not tested, and choices

- Not run with a real screen reader (NVDA, Narrator or VoiceOver): what it would be told was read from the browser instead. Not run on a Mac or in Windows' own contrast themes: the browser's stand-in for them was used.
- Compared with the reference app: it also has a colour-blind theme and a text-only screen reader mode. Coder has neither.
