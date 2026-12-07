# Investigations

Questions to look into properly later, in plain English. Each one says what we want to know, why, and what we know so
far. Newest first.

## Noted for later: hook alert labels for questions (2026-12-07)

When the AI needs the owner, Claude Code's Notification hook says why: `elicitation_dialog`-style "asking a question" (AskUserQuestion), `idle_prompt` ("finished, waiting"), or `permission_prompt` ("needs permission"). Coder only ever sends `permission_prompt`, even for a question card (`coder/container/coder-agent.mjs`, around the `permission_prompt` notification), and never sends `idle_prompt`. So a hook set to fire only for questions, or only when idle, never fires. The owner has no hooks today, so nothing changes for them; owner (AskUserQuestion review, item 5): "Note it". Build it if they ever set up alert hooks.

## To discuss: how Docs and Sheets are made (2026-12-07)

**Claude Code:** documents and spreadsheets are not ordinary pages. The AI writes them through a separate service,
"Claude Docs", that lives on claude.ai. It edits a doc piece by piece (a section, a table, a comment) instead of
rewriting the whole file, several people can edit and comment on the same doc, and it can be exported (for example to
Word or PDF).

**Coder today:** Docs and Sheets are two of Coder's own page types. The AI writes the page's content as data and Coder
draws it as a document or a spreadsheet, kept with Coder's other pages. Nothing outside Coder is needed.

**Status:** the owner asked to note this and explain it better (Pages tool review, different on purpose 11). Nothing
changed yet.

## To discuss: scheduled tasks and tools set to Ask (2026-12-07)

**Today:** in a scheduled task nobody can answer a card. When a tool on Ask (Bash, Edit, Pages, ...) needs a yes, the run
waits, then ends by itself and is marked "Needs your answer" in the Schedule history; nothing after that point runs.

**Claude Code (routines docs):** in a scheduled run it publishes new private pages and updates the owner's own pages
without asking.

**Owner's leaning (Artifact tool review, item "different 15"):** respect Ask in scheduled tasks rather than skip it.

**Options discussed:**
1. Only for publishing pages: with Ask, skip that publish, note "this page update needs your OK", carry on.
2. For every tool on Ask: skip just that action, note it, carry on; list the skipped actions in the run's history so
   the owner can approve them later. Catch: later steps may depend on a skipped one.
3. Keep today's behaviour: the run stops at the first card.

**Status:** to discuss later. Nothing changed yet; "different 15" (fix 25) waits on this.

## To discuss: what a helper does after you say "No" (2026-12-07)

**Claude Code:** after a permission denial, a helper may try a different approach to get the job done (changelog 2.1.0).

**Coder today:** helpers are told "if they say no, don't try it another way": the denied thing is dropped. No owner note
says this was chosen on purpose.

**The trade-off:** Claude Code's way gets more done, but a helper might find a way around what the owner meant to stop;
Coder's way is safer ("no" means drop it), but a helper may give up on things it could do differently.

**Status:** the owner wants to discuss this later (Agent tool review, item D, 2026-12-07). Nothing changed yet.

## Which jobs Claude Code hands to a different model (2026-12-07)

**Why (owner, 2026-12-07):** Coder runs on Grok only today, so every job uses the chat's model. Coder will have more
models in the future, and then it could do what Claude Code does: send some jobs to a cheaper, faster model and others
to a stronger one. Before that, we want the full list of which jobs Claude Code moves, to which model, and why.

**What we know so far** (from a quick search of Claude Code's docs on 2026-12-07; not yet read in full):
- **Helpers (subagents):** each helper can run on its own model (Opus, Sonnet or Haiku), set by the AI when it starts
  the helper, in the helper's own file (`model:`), or for all helpers with a setting (`CLAUDE_CODE_SUBAGENT_MODEL`).
- **The Explore helper** (reads and searches only) runs on a model picked for that job; the docs say it moves to Opus.
- **The code-review helpers:** "By default, these subagents run on Haiku when the reviewer spawns them."
- **Auto mode's safety checker:** "a separate classifier model reviews actions before they run"; its model can be set
  (`CLAUDE_CODE_AUTO_MODE_MODEL`).
- **Plan mode:** a Haiku session "would normally upgrade to Sonnet in plan mode", so planning gets a stronger model.
- **The advisor:** an "advisor model" can be asked for a second opinion.
- **Small background jobs** (for example chat titles, short summaries, reading a fetched web page) use a small, fast
  model in Claude Code; to be confirmed page by page.
- **Fallback:** when a model is unavailable, `fallbackModel` lists which model to use instead.

- **When a request is refused (owner, 2026-12-07, Agent tool review):** in Claude Code, if the servers refuse or flag a
  request, the main chat switches to another model and tries again; a helper does not switch, it stops and reports the
  error. Coder offers one model today (Grok 4.7), so there is nothing to switch to. When Coder has a second model, do it
  Claude Code's way: the main chat retries on another model (with a note in the chat), helpers stop and report.

**Still to find out:** the complete list of jobs that use a model other than the chat's; for each, the default model
and the setting that changes it; and which of them Coder has (today all on Grok) and would want to split once it has
more models.

**How to do it:** all of Claude Code's docs pages are downloaded in one go and searched for every place a model is
chosen (as done for the Agent tool on 2026-12-07), then each is checked against Coder's code.
