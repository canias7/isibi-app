# Future changes

Ideas the owner wants kept for later, in plain English. Newest first. An entry that has since been built says so
under "Built".

## Local connectors: 13 gaps found against Claude Code's docs (2026-12-14)

**Status:** found by a full check of Claude Code's connector docs and changelog on 2026-12-14. The owner said "note it"
before going to sleep; nothing is built yet. Web (account) connectors already match closely; these are all about local
connectors (the ones on the person's computer: `coder/container/coder-agentmcp.mjs`, `local-mcp.mjs`,
`local-mcp-oauth.mjs`, `local-mcp-manage.mjs`). Suggested order: 4 first (safety).

1. **Questions mid-task (elicitation).** Claude Code: a server can show a form or a sign-in link mid-task. Coder: local
   servers get "Method not found" (`coder-agentmcp.mjs` sends empty capabilities).
2. **Folders and ping.** Claude Code answers `roots/list` and `ping`. Coder: an error to both.
3. **Resources.** Claude Code: @-mention them; list and read tools. Coder: web connectors' resources only.
4. **"Always ask" flag and result size.** Claude Code honours `_meta["anthropic/requiresUserInteraction"]` and
   `_meta["anthropic/maxResultSizeChars"]`. Coder drops both for local tools, so a tool meant to always ask can be
   allowed without asking. Safety.
5. **Own OAuth client** (servers without registration, e.g. Slack). Claude Code: `--client-id`/`--client-secret`.
   Coder: web connectors only; local sign-in stops.
6. **Fixed callback port.** Claude Code: `--callback-port`, `http://localhost:PORT/callback`. Coder: random port on
   127.0.0.1.
7. **Staying signed in.** Claude Code: refresh and retry on 401, adds `offline_access`, re-sign-in prompt on
   `insufficient_scope`. Coder: refresh only on expiry.
8. **Sign-in discovery from `WWW-Authenticate`.** Claude Code follows it. Coder only tries the well-known addresses.
9. **Paste the callback address** when the browser redirect fails. Claude Code has it; Coder doesn't.
10. **Old SSE-only servers set as `http`.** Claude Code falls back to SSE. Coder never connects.
11. **Plugin servers' `${user_config.*}`.** Claude Code fills them in. Coder starts the server without them.
12. **Newer protocol (2026-07-28) and MCP tasks.** Claude Code has both. Coder's local side is fixed at 2025-06-18.
13. **Tool names keep their case.** Coder lowercases local tool names.

Smaller ones also seen: no GET notification stream, no `add-json` or `ws` in `/mcp add`, no timeout field in the local
form, tokens revoked on removal (Claude Code only deletes them), no "needs sign-in" startup notice, no "Server message"
row, no `.mcpb` bundles, no channels, no skills from local servers, pictures PNG/JPEG only, local prompts not in the
command list (waiting on the owner's design call).

Also seen while testing on 2026-12-14: a web-address local connector shows "Connected" and a command one "Running";
and adding a local connector from the Connectors page picks the most recent chat's folder without asking.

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
