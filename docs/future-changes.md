# Future changes

Ideas the owner wants kept for later, in plain English. Newest first. An entry that has since been built says so
under "Built".

## Remote Control (2026-12-07)

**What it is (Claude Code):** control a session running on one computer from another device, such as your phone; pages
and the rest work through it.

**Coder today:** none; Coder is a local-only desktop app used on the computer it runs on.

**Status:** the owner said "remote control will come in the future" during the Artifact (Pages) tool review on
2026-12-07 (different on purpose 2). A big separate feature.

**Built (2026-12-10):** phase 1 is in. A chat running in the desktop app can be watched and driven from the phone
app; the switch is in the chat's header and its settings are in Settings, General (`coder/desktop/remote.js`,
`coder/src/coder-remote.mjs`). So "Coder today: none" above is no longer true.

## A Motion page type and /motion (2026-12-07)

**What it is (Claude Code):** a page type for animations: moving graphics, animated explainers, short animated scenes
made from code. `/motion` starts one.

**Coder today:** no Motion type and no `/motion`; the AI can still write an animated page by hand as a normal page.

**Status:** the owner put it here during the Artifact (Pages) tool review on 2026-12-07 (missing item 13). A whole new
page type, so a bigger job.

**Update, same day:** the owner moved it to the Artifact fix list ("add it and also the motion thing too"), to be built
with the Data page type.

**Built:** the Motion page type and `/motion` are in the code now (`coder/src/coder-page-types/motion.mjs`, `coder/container/coder-page-skills.mjs`).

## Mods for Coder (2026-12-07)

**What it is (Claude Code's docs, "Mods overview"):** a mod is a plugin with its own code that runs inside the app and
changes how it looks and behaves. It can draw new panels or a bar above the message box (with tabs, buttons, text
fields), restyle what the app already draws, step into a tool call (pause it to ask you something, answer it without
running the tool, or send a request to a different model), add instant `/commands` that run without the AI, and keep
track of things across events. Mods work in Claude Code's terminal, its desktop app and the VS Code extension.
Examples Anthropic shares: `token-weather` (a forecast of how full the AI's memory is), `blast-radius` (holds a risky
command and shows what it would change, with Proceed / Cancel) and `replay-theater` (`/replay` steps through the last
turn's edits). Claude Code's own `/diff` is a mod.

**Coder today:** plugins with skills, helpers, hooks and connectors, but no mods: nothing an add-on can run inside
Coder's window.

**When built:** a mod should also be able to block a helper from starting, with the message the AI gets in Claude Code,
"Subagent spawn denied by a plugin" (Agent tool review, item "different on purpose 12", 2026-12-07). A big job.

## Rewind: undo a helper's changes one by one (2026-12-07)

**Today:** Rewind follows Claude Code: it undoes the main AI's file changes, not the changes a helper made.

**The idea (owner, 2026-12-07):** a helper can change many files at once (say 20), while a normal chat step usually
changes one. So instead of all-or-nothing, keep track of every single change a helper makes, and when rewinding show a
list of them, so the owner picks which to undo and which to keep. For example:

> **Rewind: the helper "Fix the payment bug" changed 20 files**
> - [x] checkout.js: added a price check
> - [x] cart.js: fixed rounding
> - [ ] README.md: updated notes (keep)
>
> **Undo selected**

**Starting point:** Coder already saves a copy of each file before every edit, helpers' edits included (the
checkpoints that Rewind uses), so the per-change history mostly exists; what is missing is recording which helper made
each change and the list to pick from. A bigger job; not started.
