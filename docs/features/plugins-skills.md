# Skills, plugins and the marketplace: every setting and limit, tested as the person uses them

2026-12-22. No paid call: a stand-in GitHub, a scripted model, the real page in Chromium, Coder's real server code and its real
local runner.

Tests: `FP` = `coder/test/features-plugins-1222.test.mjs` (server and installer), `FPP` = `coder/test/features-plugins-page-1222.test.mjs`
(the page: computer and phone width, light and dark, both looks), `fp-…` = scenarios of `coder/test/features-plugins-scenarios.mjs`
in a real local chat (run by `features-plugins-live-1222.test.mjs`; on the Windows and Mac buttons: suite `plugins-dry`, scenarios
`fp-all` or their ids). Already proven before: `docs/tool-by-tool.md` section 16 and `docs/features/connectors-hooks-sandbox.md`.

Runs: Windows 57 of 57 (51150241840); Linux the same, in the test above. Not run on a Mac: suite `plugins-dry`, scenarios `fp-all`. Pictures: `docs/screens/plugins-phone-1222-before.png` and
`-after.png`.

## A plugin of the account, in a chat on this computer

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Its skill's own files and scripts, `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PLUGIN_ROOT}` | The folder on this computer | **Fixed**: the skill was told it has no folder, so its scripts could not be run | fp-life |
| Its skill's header: arguments, only when typed, allowed tools | As in a folder's own skill | **Fixed**: the header was ignored; a skill only you may run was used by itself | fp-life |
| A skill over 20,000 characters | Whole, to 256 KB | **Fixed**: cut | fp-life |
| Its commands in subfolders, with arguments | `/plugin:folder:name` | **Fixed**: missing | fp-life |
| Its settings in its connectors | The saved values | **Fixed**: the defaults, and an empty secret | fp-life |
| Its helpers and hooks | Run | Works; **fixed on Windows**: its hooks, `bin/` and monitors weren't told or given the plugin's folder | fp-life, FP13 |
| Over 50 skills in one plugin (130) | All | **Fixed**: past 50 missing | fp-many |
| Off, updated, on, removed while the chat is open | From the next message; every part goes | Works | fp-life |
| Its data folder | Kept when off and on update; goes on uninstall; kept with Keep data | **Fixed**: turning off or another account signing in deleted it, Keep data kept nothing, the last plugin's was never deleted | fp-life, FP10 |
| Installed again, same version, changed by its author | The new files | **Fixed**: the old ones | FP10 |
| Old versions' folders | Go after 14 days | **Fixed**: at once, under a chat still using them | FP10 |
| Its files can't be fetched | Said on the Skills page; tried again | **Fixed**: nothing said | fp-trouble |
| Files that leave its folder (`../`, `..\`, a link, a manifest path) | Not written, not followed | Works | fp-trouble |
| Storage failing, no server | The chat keeps its plugins | **Fixed**: storage failing read as "no plugins", and they vanished | fp-trouble, FP6 |
| A second computer on the account | Changes are here one message later | Works | fp-sync |
| Off on this computer only | The account keeps it on | Works | fp-sync |

## Installing, settings and saving

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| What is shown before a plugin or a marketplace is trusted | Source, what it installs, the warning; nothing before the yes | Works | FPP3, earlier |
| A plugin that needs others | They come with it, and are named; if one can't, nothing is installed | **Fixed**: ignored | FP8, FPP3 |
| Turning off one another needs; turning on one that needs others | Refused, with which; the others go on too, and are named | **Fixed** | FP8, FPP3 |
| An update that changes its connectors | New ones in, removed ones out, a changed address used | **Fixed**: connectors stayed as first installed | FP7 |
| Star, switch and settings after an update | Kept | **Fixed**: the star was lost | FP7 |
| No room for its connectors (20 at most) | Said which | **Fixed**: left out in silence | FP7 |
| A name with a dot (`my.plugin`) | Installs | **Fixed**: it vanished after installing | FP9 |
| 30 plugins and one more | Refused, said | Works | FP9 |
| Two changes at the same moment | Both stay | **Fixed**: one was lost | FP5 |
| A list in storage that can't be read | Never written over; "storage is having trouble" | **Fixed**: the next change replaced everything with one entry | FP6 |
| Settings: a number's min and max, a list's default, a choice, wrong values | Used; one past is refused with the bounds | **Fixed**: min, max and a list's default were dropped | FP7b |
| Settings when saving fails | What was typed stays, with why | **Fixed**: the form was emptied | FPP3 |
| 60 MB in one file, a zip bomb | Refused, nothing kept | Works | FP11, earlier |

## Marketplaces

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Wrong address, no such repository, no list in it, damaged list, another Git host, http, this computer's address, a folder | Each said, nothing saved | Works; **fixed**: a repository without a list now says so and where it looked | FP1, FPP3 |
| Two with the same name | The second refused, with both sources | **Fixed**: it silently replaced the first, under the plugins installed from it | FP2, FPP3 |
| The list changes its name | Said on Update | **Fixed**: a second marketplace appeared | FP2 |
| Names kept for Coder's own use, names that read like official ones | Refused | **Fixed**: accepted | FP3 |
| Entries that can't be used, a name twice, past 1,000 | Left out, counted and named on the Errors tab | **Fixed**: missing in silence | FP4, FPP3 |
| 1,000 plugins | Listed and searched at once | Works | FP4, FPP4 |
| `.coder-plugin/` in place of `.claude-plugin/`; a byte-order mark | Read | **Fixed** | FP4, FP12 |
| 20 marketplaces and one more | Refused; one already there still updates | Works | FP9 |
| Removed | Its plugins go too, asked first | Works | FPP3 |
| The typed address after a search | Stays | **Fixed**: emptied | FPP3 |

## Skills

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Hundreds (300 in the folder, 447 in all) | All listed, searched, opened, usable | **Fixed**: the page and the `/` list stopped at 200 | fp-many, FPP1 |
| Every field of the header with a wrong value; unknown fields; YES and 1 for true | A wrong one is as if not set; unknown ones are passed over | Works | fp-many |
| A header that can't be read; one not on the first line | The text still loads; the page says why | Works | fp-many |
| Just under 256 KB; over it | Loads; doesn't, and says so | Works (the limit is unchanged) | fp-many |
| One name in three places | Yours on this computer first, and the page says so; the account's by its full name | Works | fp-many |
| A skill only you may run | "It runs only when you type it" | **Fixed**: the page said Coder also loads it by itself | FPP1 |
| Saving one over 20,000 characters to the account | Said | **Fixed**: cut in silence | FP9 |
| 50 saved and one more; wrong names | Refused, said | Works | FP9 |
| Add pressed three times | Added once | Works | FPP2 |
| Remove a saved one | Gone from the next message | Works | FPP1, fp-sync |
| The server fails or can't be reached | Said | **Fixed**: with the error it also said "Every skill in Discover is in Yours" | FPP2 |
| Phone width | Everything can be read and pressed | **Fixed**: a plugin's words were one a line beside its buttons, and its settings could not be read | FPP1, FPP3 |

## Installed, next to Skills and Connectors (built 2026-12-22)

The plugins panel is now a part of the Plugins page. There is one panel: the button, `/plugin` and a chat card's Add and Manage open the same place.

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Installed, third after Skills and Connectors, with its number | The same style; the sidebar still opens Skills | Works: computer and phone, light and dark, both looks | FPP5, pluginstabs |
| Its address | `/plugins` (the panel's address before too; an installed desktop app that is older knows it). Reload, back and forward stay | Works; before, a reload went to Skills | FPP5, FPP7 |
| A plugin's switch, Settings, Remove; Discover; Marketplaces | The panel's own | Works | FPP3, FPP5, plugins-page-1209 |
| Update | Only when the marketplace's list has a newer version. A list without versions can't say: the button stays, and says when nothing is newer | Works; before, always there | FPP5 |
| No plugins yet | One line and Browse plugins | Works | FPP7 |
| `/plugin` alone | Installed | **Fixed**: opened Skills | FPP7 |
| Keyboard | Keeps its place when the panel is drawn again; a question takes it to Cancel and gives it back; Escape leaves the question, then the page | **Fixed**: it was lost after every press | FPP6 |
| A marketplace's buttons on a phone | Inside its box | **Fixed**: Remove stuck out | FPP5 |

Pictures: `docs/screens/plugins-installed-1222-*`.

## Not there on the page

- A marketplace in a folder on this computer, or on a Git host other than GitHub, can't be added from the page (the installer for it
  is in the desktop app's code and tested, FP12).
- A skill can't be written, edited, uploaded or shared on the page. It is made as a file in `.coder/skills`, by asking Coder, or
  added from Discover.
