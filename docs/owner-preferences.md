# How the owner likes things done

Started fresh on 2026-11-05, when everything from the old website builder was
deleted (the old file is in git history).

## Approval
- **Spending:** no paid run or AI call without the owner's approval. Propose the
  exact request and a cost estimate first.
- **Presses:** Claude may run workflows itself when the owner asks (2026-11-05). Deletion runs still need the owner's word each time.
- **Git:** no pull request unless asked.
- **Deploy (owner, 2026-11-29: "next time just deploy automatically pls"):** once a
  fix or feature is finished and its tests pass, merge it to `main`, deploy it live
  and test it in the browser, without waiting to be asked.
- **Deleting:** nothing permanent (Workers, storage, databases, branches) without
  the owner's word, and then through a button they press or a list they see.
- **Secrets:** never read or print a secret's value. The owner types secrets in.

## Working
- Plain, simple English. One step at a time when the owner has to do something.
- Always show UI changes as screenshots in the chat. The owner directs the
  design: don't restyle beyond what's asked. Offer options as screenshots.
- On/off settings are switches, never tick boxes (2026-12-15). Tick boxes only for picking items from a list
  or a one-off confirmation. Question cards are not switches (2026-12-15, "the questions dont need switches lol, it was
  for the settings"); a question with several answers uses round markers like the single-answer card, a dark dot when
  picked (owner, 2026-12-15, "bro like this").
- **Nothing that shows in the chat is a white card (2026-12-16, "make it a rule for things that show in the chat for
  now and on, unless being told otherwise"):** anything that pops up in the chat (questions, plans, permission cards,
  files, helpers, background tasks, suggested connectors, notices, and any new one) floats: no white background, no
  border, no box, lined up with Coder's text. Buttons stay buttons. Kept as they are: the person's own message bubble
  (owner: "leave it like it is"), the message box, code blocks and file changes (they need a background to read),
  and menus or windows that open over the page. Only the owner can make an exception.
  Exceptions the owner made (2026-12-16, "leave it with the card and also for the plan too"): the key card and its family
  (change a file, run a command, Gloopy's paused cards) and the plan card keep their card. What floats starts at the x of
  Coder's words, and controls on its right end on the chat's right edge ("make sure it's parallel").
- Never write GitHub's skip-CI marker anywhere.
- Every change ships with tests, an owner-notes entry and a push.
- **Test everything in the browser (2026-11-08, "we need to test everything in
  the browser bro, pls, remember that"):** every feature and fix is tried live on
  gofarther.dev in the browser, with Grok (then the same in Claude Code, to
  compare). Automated tests and checks on Claude's side are not enough on their
  own.
- **Record live tests, then delete the recording (2026-12-16, "when you test it, please record it ... Once we're done with something, you can delete the recording so they don't occupy space"):** live tests of a tool or feature in the desktop app are recorded on video and sent to the owner. Once that thing is done, its recording is deleted. This replaces the two rules below.
- **Record page checks (2026-11-24, "record page checks").** Click-through checks of the page are recorded on video again. Other tests stay unrecorded unless the owner says otherwise.
- **No more video recordings (2026-11-12, "for now on dont record anymore ,
  pls"):** live tests are no longer filmed. Results are written up from what the
  page and the chat show, with screenshots where they help.
- **Live tests on Low (2026-11-13, "please do it on low m its burnimng usage like
  crazy"):** run Gloopy's live tests with its effort set to Low, and keep the runs
  few and short (group several checks into one run, check what's free first).
- **Tool by tool (2026-11-08, "Ok do that"):** while going through one tool, keep
  anything that is not that tool in its own list, marked as outside it, and ask
  the owner before fixing it. Something the tool's change breaks elsewhere may be
  fixed with it, but say plainly that it is outside the tool and why.
- **The order for each tool (2026-11-08, "first of all, we gotta go look on
  Claude Code's write tool and see what it does and see what ours does. And then
  … after we copy or use what they do, then we can actually start testing it"):**
  1) see everything Claude Code's tool does (its docs, and trying the real tool on
  real files, case by case); 2) see what Coder's does, the same cases; 3) copy what
  Claude Code's does; 4) only then test it live in the browser. Not before.
- **Follow Claude Code, nothing extra (2026-11-13, "i also want to make sure we
  are following claude code docs , i dont wanna start making extra stuff
  right ?"):** Coder does what Claude Code does: its docs, and its own program
  where the docs say nothing. Don't add behavior Claude Code doesn't have. Where
  Coder does more or less than Claude Code, say so plainly and ask before
  keeping it.

## Coder (as it is on 2026-12-13)
- **Local only (2026-12-03):** a chat runs on the person's own computer, in a folder they trust, inside the desktop
  app for Mac and Windows. Nothing from the cloud or GitHub should block or shape local work. There is no container
  and no cloud machine. Cloud chats and Gloopy are paused, not deleted ("stop, not delete"; 2026-12-13: "Dont delete
  gooopy code tho").
- A chat starts from a folder, a GitHub repository (cloned onto the computer) or nothing at all (a fresh scratch folder).
- Free for now, and open to any account since 2026-12-24 (`everyone` in `CODER_USERS`; before, only the listed emails).
- Model: Grok 4.7 with its effort levels (Low, Medium, High, Extra high). Anything Grok doesn't have is out, or needs
  a Coder-side answer the owner approves.
- The chat's mode menu is Manual, Plan and Auto again (owner, 2026-12-15; it had only Plan and Auto from 2026-12-11).
  Auto is the default. The Permissions page (in the sidebar, under More, since 2026-12-17; it was in Settings) keeps a Manual list (Always allow, Ask, Never) and an Auto list (Always
  allow, Never); risky commands and the special permissions are Ask or Never only. Plan has no list of its own.
  Plan uses Auto's checker by default (owner, 2026-12-16: "put a switch on the settings, but as default the safety
  check"): a command Plan would ask about is checked instead, runs if approved, refused if not; the switch "Use Auto's
  checker in Plan" in Settings, General turns it off, and Plan then asks.
- Coder has the full tool set (files, commands, search, web, browser, helpers, pages, memory, schedule, connectors);
  it finishes by answering in words. There is no tool that ends the conversation (removed on purpose, 2026-12-08).
- Coder reads only its own names: `.coder/`, `~/.coder/`, `CODER.md` (2026-12-08: "switch to .coder"). `CLAUDE.md`
  and `.claude/` are not read.
- The sidebar: New chat, the chats, Pages, Schedule, Plugins (Skills and Connectors) and Memory. Settings (the gear,
  the avatar or the name) has Profile, General and Permissions.
- Remote Control (2026-12-10): a chat running in the desktop app can be watched and driven from the phone app.
- No cap on a person's chats (owner, 2026-12-16: "No limit, since it is in the user's device"); the old cap of 50 is
  kept only for the paused cloud chats.
- **No mods (2026-12-15):** the owner doesn't want plugins that change how the app itself looks or behaves ("I don't
  like it"). A deliberate difference from Claude Code; a plugin's mod part is ignored.
- Code changes are done by background helper agents, so the owner can keep chatting.
- Changes are shown in the Changes pane only: no white "CHANGES +N" box under a turn in the chat.

### How it started (2026-11-05), kept for the record
- Same style as the old sites agent's chat, its own folder, Worker and container.
- Code goes through each user's own GitHub, through a GitHub App (chosen: "A").
- A Linux terminal; any code project; its own projects; run and show it.
- The chat looks like the Claude app: light grey bubbles, "Ran …" lines, several commands grouped in one box, plain answers, model and effort under the box.
- Model picker: Grok 4.7 with its effort levels (Low, Medium, High).
- Coder's tools: `bash` only (the owner removed `ask` and `done`). It finishes by answering in words.
- Coder has, from Claude Code: several chats at once (3 per person), the repo's own rules (CODER.md, CLAUDE.md, AGENTS.md), memory per repo, comments on the changes, background commands, slash commands.
- The left tabs: Coder and the Gloopy agent (the yellow figure; coming soon).

## Nothing about Claude Code on the site (owner, 2026-11-30)

"Whenever you put something in the frontend of our site, even though we are comparing it to Claude Code, you can't put in the frontend anything about Claude Code. If we are going to make a business we can't do that."

- No "Claude Code", "Claude" or "Anthropic" in anything a user sees: the page, its cards, buttons, tooltips, help text, the docs page, emails, error messages, and text Coder's machine sends that is shown in the chat.
- Comparing with Claude Code stays fine in code comments, tests, docs/ files and in chat with the owner.

