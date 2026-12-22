# Connectors, hooks, the sandbox and plugins: every setting and limit, tested as the person uses them

2026-12-22. No paid call: stand-in servers and sign-ins, a scripted model, the real page in Chromium, Coder's real local runner.

Tests: `CHP` = `coder/test/features-chs-page-1222.test.mjs` (the page), `CHS` = `coder/test/features-chs-1222.test.mjs`,
`fx-…` = scenarios of `coder/test/features-chs-scenarios.mjs` (run by `features-chs-live-1222.test.mjs`; on the Mac and Windows
buttons: suite `plugins-dry`, scenarios `fx-all` or their ids), `SE` = `coder/desktop/test/session-end-1222.test.mjs`. "Earlier" = a
test that was already there. The connector tools themselves are tested elsewhere.

Runs: Windows 184 of 184 (51104251117). Mac: 206 of 209 for everything (51095318853); its three are fixed or explained below, and those
parts then passed, 37 of 37 (51120480289). Linux: every scenario, in the test above. Pictures: `docs/screens/connectors-phone-1222-before.png` and
`-after.png`, `connectors-ask-1222-after.png`, `connector-off-1222-after.png`.

## Connectors

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| The list: GitHub, web and this computer's, each with its status | One table | Works | earlier (connlist-1214) |
| A tool on Always allow, in Manual | No question | **Fixed**: it asked every time, naming a setting that is no longer on the Permissions page | fx-mcpjson |
| A tool on Ask / Never | One card / not offered | Works | fx-mcpjson, CHP1, CHP4 |
| All tools of one at once | Every tool, past the 200 shown too | **Fixed**: only the ones shown, one call each | CHP1 |
| One on this computer: turn off, turn on | On its page | **Fixed**: only typing /mcp could | CHP1 |
| One shared by the folder, waiting or refused | Use / Don't use on its page; refused reads "Not used" | **Fixed**: no button, and refused read "Not working" | CHP1 |
| The folder's question before the first message, with 30 | Its buttons are on the screen | **Fixed**: they were below the window, and the list had no styling | CHP5 |
| Before the yes | Nothing of the folder's starts | Works | fx-mcpjson |
| Add custom: every field; http, no https, a login in the address, no such server, 3,000 letters | Added, or said and not kept | Works | CHP4 |
| Add local: empty, words, only `https://`, ftp | Said | **Fixed**: words for an address were answered with a line about the name | CHP2 |
| Add local: a line of keys that can't be read | Said by its number, never its text | **Fixed**: dropped in silence | CHP2 |
| Add: every wrong name, header, variable, port (0, 65536), scope, place; 48 and 49 letters; twice | Said, nothing saved | Works | fx-mcp-many, CHP2 |
| Pressed twice, fast | Added once | Works | CHP2 |
| The app or the server doesn't answer | Said; what you typed stays; nothing shows as saved | Works | CHP2, CHP4 |
| Escape closes each box | Yes | **Fixed** for Import and the key box | CHP2 |
| Sign-in: opened, wrong address pasted, another sign-in's answer, cancelled, refused, finished | Only the right one signs in; it can be started again | Works | CHP3 |
| Sign-in no longer good | "Needs sign-in" with its button | Works | CHP3, earlier (loauth-1215) |
| Remove, Disconnect, and No to it | Gone with its sign-in / kept | Works | CHP3, CHP4 |
| Secrets | Sealed on the server; never on the page; hidden from local connectors | Works | CHP3, CHP4, fx-mcpjson, earlier (connector-secrets-1219) |
| Sending a file | Asked once per connector | Works | earlier (connfile-1219) |
| 30 on this computer, 60 on the web, long and Japanese names | All there; search finds them | Works | fx-mcp-many, CHP5 |
| A phone's width, light and dark | Names can be read | **Fixed**: one letter wide beside "Needs sign-in" | CHP5 |
| A broken `.mcp.json`; the same name in two places; one that crashes or isn't installed | Left as it is; the closest place wins; said | Works | fx-mcp-many, fx-mcpjson |

## Hooks

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Home, project and local files | All run; the same hook once; `disableAllHooks` closest wins; a broken file stops only itself | Works | fx-hooks-files |
| The same line in two plugins | Both run | **Fixed**: one ran | CHS, fx-plugins-life |
| Exit 0, 1, 2, a crash, no such program; `onFailure: block` | As documented | Works | fx-hooks-answers |
| JSON: deny, ask, allow with a new input, context, message, the old `decision`; cut short; for another event | As documented | Works | fx-hooks-answers |
| 12,000 characters; odd letters | Saved to a file, its start told; unchanged | Works | fx-hooks-answers |
| A hook that never ends, or is late | Stopped, its program gone; the chat says which and after how long | **Fixed** for the message's hook (it didn't say) | fx-hooks-time, CHS |
| What a late or stopped hook had started | Gone too | **Fixed**: on Windows it went on running; on Linux too when it had left the hook's group | fx-hooks-time |
| `CLAUDE_ENV_FILE` (a SessionStart hook keeps a variable for later commands) | There in every later command | **Fixed** on Windows: nothing was kept | fx-hooks-say, CHS |
| Matchers: none, `""`, `*`, exact, `a\|b`, `a, b`, a pattern, a connector's; not valid | As documented; not valid blocks and says so | Works | fx-hooks-match, fx-hooks-badmatch |
| `if`: behind a variable, after `&&`, inside `$( )` | As documented | Works | fx-hooks-match |
| async, asyncRewake | The tool doesn't wait; the words come later | Works | fx-hooks-async |
| http: posted JSON, deny, 500, late, not JSON, nobody there, headers from a variable | As documented | Works | fx-hooks-http |
| `allowedHttpHookUrls`, `httpHookAllowedEnvVars` in your own file | Followed | **Fixed**: ignored | fx-hooks-http, CHS |
| 20 events over a whole chat, with what each is told | As documented | **Fixed**: the model and its window, attached files, a local connector's name and place were missing; a skill's hook's plain words were dropped | fx-hooks-events, CHS |
| SessionEnd as a chat's runner ends | Runs, within its time | **Fixed**: never ran on a computer | fx-hooks-events, CHS, SE |
| Stop: eight in a row, then the turn ends; `continue: false` | As documented | Works | fx-hooks-stop |
| Tasks, cards, a helper's end, your message, a summary, kept variables | As documented | Works | fx-hooks-say |
| `once` in a skill; in the settings | Once; ignored | Works | fx-hooks-once |
| Shell line, program with its words, PowerShell (Windows), a folder that is gone | Start as written | Works | fx-hooks-shells |
| Untrusted folder; Settings' box; /plugins and Activity | None run; checked as saved; shown | Works | earlier (hooks, hooks-cc-1127, readonly, activity) |

## The sandbox

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Off to start; on, off, on again in a chat | From the next command; saved in the folder's local file | Works | fx-box |
| Write in the folder and temp; not at home; `allowWrite`, `denyWrite`, `denyRead`, `~/.ssh`, the folder's own settings | As set | Works | fx-box |
| What a command starts; round the proxy | Inside too | Works | fx-box |
| Allowed sites, on a Mac | Reached | **Fixed**: no sandboxed command reached any site, and each showed lines about `mktemp` | fx-box-net, CHS |
| Strict, and a retry outside | Refused / runs | Works | fx-box |
| Hooks | Run outside it | Works | fx-box |
| Can't start here | Said once, then runs without; with `failIfUnavailable`, never runs | Works | fx-box-need |
| Windows | "The sandbox is not available on Windows. Commands run without it." | Works | fx-box |
| A new repository inside the folder (`allowNewRepositories`, Mac's new profile) | Allowed when set | **Added** | CHS |
| /sandbox's own test | 18 lines | Linux: works. A Mac: lines 14 and 17 **fixed**; line 12 fails, see below | fx-box-self |
| Every other setting, the page's panel, masks | | Works | earlier (sandbox-config, -engine, -flows, -page, -polish) |

## Plugins

| Feature, setting or limit | Expected | Result | Test |
|---|---|---|---|
| Installed, off, updated while off, on, removed, in the middle of a chat | From the next message; its files go | Works | fx-plugins-life |
| A plugin's message hook whose script is missing | Doesn't stop your message | **Fixed** | CHS, fx-plugins-life |
| The page: add, manage, errors, questions, phone | | Works | earlier (plugins-page-1209, plugins-card-1209, plugins-limits-1222, pluginstabs-1212) |

## Different from Claude Code, and open

- The new Mac profile (not in use yet; /sandbox's own test tries it) keeps the Mac's own `curl` from the system's certificate service, so
  `https://example.com` fails there (line 12), while git over https works. `enableWeakerNetworkIsolation` is the setting meant for that. To settle before that profile is used.
- With the sandbox on, an http hook reaches its address without that site being on the sandbox's list; Claude Code's docs ask for it to be added.
- A PermissionRequest hook may change the chat's mode in Coder; the docs say the desktop app ignores that.
- `sandbox.filesystem.ask` (a card for a path after the answer), `ripgrep`, `bwrapPath`, `socatPath` and your own proxy ports are not built.
- The folder's question is one yes or no for all its connectors; each can be changed on its page afterwards.
