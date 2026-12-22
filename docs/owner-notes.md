# Owner notes

The owner's running log, newest first, in plain English. Started fresh on
2026-11-05: everything from the old website builder was deleted, and the old
log (81,000 lines) is in git history.

This file holds the current month only. Earlier months are in
[`docs/owner-notes/`](owner-notes/), one file per month (for example
[`owner-notes/2026-11.md`](owner-notes/2026-11.md)). When a new month starts, move the
finished month's entries there. The "Waiting on you" list stays at the bottom of this file.

## 2026-12-22: a review of this week's fixes: seven more faults found and fixed

- **Passwords in the built-in browser:** a script that failed with the page's own text in its error could give Coder a password or card
  number typed there. Errors are now blanked the same way as answers.
- **Pages on "Ask":** two things still went through without asking: copying files into a page, and a new version of a slides or design
  page. Both ask now. A change to a slides or design page that anyone can open asks too (in Auto, the safety checker looks at each one).
- **Files a website offers:** some were dropped without a word. Coder now always asks about them. On Windows, a file that was saved could
  be told as failed; not any more.
- **Web search in chosen sites:** a site written like `https://*.example.com` or `bücher.de` lost all its links.
- **Skills:** a skill whose description runs over several lines lost all its settings, even "don't use this by yourself", and the
  marketplace did not show what it asks for. It is read properly now.
- The browser's password and saved-file fixes are in the app itself, so they need an app update; the rest comes with the next deploy.
- Free scripted tests only; not yet tried by hand on gofarther.dev.

## 2026-12-22: two privacy and safety gaps closed: links on Windows, and memory in voice

- **Links on Windows:** a folder can hold a link (a shortcut the system follows) to a place outside it. On Windows, Coder's commands didn't notice, so
  they could change or read files outside the chat's folder without asking, even files a rule said never to read. Now they ask, and the rules
  hold, as on a Mac. Tried on a real Windows machine before (16 of 37 checks passed) and after (all 37).
- **Memory in voice:** with only a folder's own memory switch off, the voice still read that folder's memory. Now off means off in voice too, at
  once, also during a talk. This part needs a new desktop app and a deploy; after the update, open Coder once so the voice knows the switches.
- **Also:** on Windows, Coder's file tools now open paths written the Git Bash way (`/d/project/file`).
- Free scripted tests only; not yet tried by hand in the installed app.

## 2026-12-22: stopping programs on Windows, the rest of it

- **A server a command leaves running** (started with `&`) now stays in the Background list on Windows until it ends, and can be stopped, as
  on a Mac. It used to be shown as finished while it still ran.
- **Closing a chat or quitting the app on Windows** now also ends the programs that had split off from their command. This part is in
  the app itself, so it comes with the next app update; the rest comes with the next deploy.
- **A stop never ends another program,** also when Windows has given it the old program's number.
- **Code lookups** leave out ignored files even when one of the results is outside the project.
- **Still open, Windows only:** a program started by another program that has already closed can outlive a stop, although Coder says "stopped".
  Closing this gap would need a method that antivirus programs often block.
- **Tested** with a scripted model, free, on this machine, a real Mac and a real Windows machine. Not tried yet with real Grok or in the
  installed app. Details: `docs/tool-by-tool.md`, section 17.

## 2026-12-22: the built-in browser is safer (passwords, key files, sites you block)

- **Key files stay on your computer.** On Windows, `.env` files and SSH keys could be uploaded to a page. They are refused now, however the
  name is written, and also through a link or shortcut in the project that leads somewhere else. Files for pages Coder makes follow the
  same rule.
- **A site you block shows Coder nothing,** also when a link, a pop-up or another page leads there. In a page you do allow, Coder can't
  click or type in a frame from a blocked site, and that frame is covered in its screenshots.
- **Your rules count for every step.** Several browser steps sent at once used to skip your Never, deny and ask settings and your hooks.
- **Passwords:** Coder never types in a password box and can't read one with a script. What is in it is taken out of all it reads, and
  password and card fields are covered in pictures wherever they are on the page.
- **Uploads ask first** in Manual: the card names the files and the site. In Plan mode nothing is uploaded. Pages on your own computer
  don't ask, and Auto doesn't either.
- **Banks and other money sites** always ask, also when Coder puts them in a plan in Auto.
- **Fewer cards for a recording:** one, not three. Wrong inputs are refused in words. Sign-in codes in web addresses are hidden from Coder.
- Checked with a free scripted test on a real Mac and a real Windows machine; not tried yet with real Grok or in the installed app. Part
  is in the app itself, so all of it reaches you with the next app update. Picture: `docs/screens/browser-1222-upload-card.png`.
  Details: `docs/tool-by-tool.md`, section 20.

## 2026-12-22: all the tool fixes checked together before a release

- **Why:** nine groups of tools (files, web, questions, plans, scheduling, tasks, other chats, pages, helpers) were tested and fixed
  side by side. This checked the merged result: every automated test, the changes read against each other, and the free test runs
  on a real Mac and a real Windows machine (all checks pass on both; no paid call).
- **Found and fixed, only visible once everything was together:**
  - A chat's timed prompts, kept since yesterday when the app closes, ran **twice** after reopening it (more with split view open):
    several copies of the page each took them back. Now one does, and split view's second chat shares its timers.
  - A private chat's timed prompts were saved on the computer. They no longer are.
  - "Delete all data on this computer" left the saved timed prompts behind. It deletes them now.
  - A helper (a copy of the chat) whose work folder couldn't be made stayed on the list as running.
- **Decided:** 20 helpers at once stays the limit, and the Explore and Plan helpers keep their commands.
- **Tests:** several failed only now and then on a busy machine; the cause was fixed in each. The test runner itself could lose its
  last lines, and one test repaired the file it was checking, which hid a real failure. Both are fixed.

## 2026-12-22: stopping programs, long files and code lookups fixed, mostly on Windows

- **Stop really stops (Windows and Mac):** when Coder stopped a background program on Windows it said "stopped" while the program kept
  running. Now everything the program started is ended too, and Coder says "stopped" only when it is really gone. Nothing outside it is
  touched. On a Mac, programs that had split off on their own are ended as well.
- **Long files on Windows:** files of about 24,000 to 75,000 characters could not be written or edited. They can now.
- **Code lookups on Windows:** the TypeScript and Python helpers you install are found, one is kept for the whole chat instead of a new one
  each time, and Coder is told about the mistakes its edits make, with the row in the chat.
- **Code lookups everywhere:** a helper that hangs while starting no longer holds the chat; several lookups at once all get an answer; a file
  outside the folder asks you first instead of being refused; line numbers and ignored files are right in the odd cases.
- **Rules by Coder's own tool names** ("lsp", "read", "edit") now hold when you write them under deny or ask.
- **"Found 1 new diagnostic issue"** has no box any more: it floats like the other rows, in light and dark.
- **Tested** with a scripted model, free, on this machine, a real Mac and a real Windows machine. Not tried yet with real Grok or in the
  installed app. Pictures: `docs/screens/code-1222-problems-float-light.png`, `code-1222-problems-float-dark.png`. Details:
  `docs/tool-by-tool.md`, section 17.

## 2026-12-22: undo and memory fixed

- **Memory off means off.** Turning memory off on the computer, or in your own settings file, did nothing in chats although the Memory page
  said it was off. Chats now obey it, and so does the voice view.
- **Undo on Windows** now covers files in sub folders. It used to skip them without a word.
- **Undo also covers files outside the project folder** that you allowed Coder to change.
- **Undo is careful:** if any file can't be put back, nothing is deleted, and the chat names each one and says why.
- **Memory on Windows** no longer asks each time, and nothing is written while memory is off.
- **One memory for each project:** a chat opened in a sub folder of a Git project now shares the project's memory. Memories already saved in
  the sub folder's old place are brought over; when two have the same name, both are kept.
- **Two chats no longer write over each other's memories:** Coder must read a memory before it replaces it.
- **The Memory page** lists every memory (it stopped at 100), and says when one is too long to show.
- **The message when Coder refuses to save a password or key** now says memory is on this computer; it used to say it was synced to your account.
- **Tested** with a scripted model, free, on this machine, a real Mac and a real Windows machine. Not tried yet with real Grok or in the
  installed app. The Memory page's part needs the next desktop build; the rest reaches installed apps with the next deploy.
  Details: `docs/tool-by-tool.md`, section 17.

## 2026-12-22: the built-in browser does what it says (typing, failed pages, pop-ups, downloads, frames)

- **Keys work like a real keyboard's:** Enter sends forms, makes new lines and presses buttons; Space and capitals type; on a Mac,
  cmd+a and the other editing keys work. A key that doesn't exist is refused instead of "pressed".
- **A page that didn't load is never "opened":** Coder is told why, in plain words, and the chat's row reads "Didn't open …".
- **Alerts no longer lock a tab:** one that opens while Coder works is closed and Coder reads what it said. A question from a page is
  always answered Cancel: Coder never says yes for you. One you brought up yourself waits for you. A frozen page can be left.
- **Pop-ups open in their own tab,** so sign-in windows can finish and the page you were on stays.
- **Downloads always ask you first,** whatever the link says. Yes puts the file in your Downloads folder and Coder is told where.
- **Coder sees inside frames and modern page parts.** A frame from a site you haven't allowed, or blocked, is named but not shown.
- **Long pages** are searched to the end, menus show what is chosen, hidden orders on a page are noticed, and scripts' errors come in
  their own words. Dev servers: a crash is told at once, and a server you already run is simply opened.
- Checked on a real Mac and a real Windows machine with the free scripted test. It reaches you with the next app update: most of it is
  in the app itself. Pictures: `docs/screens/browser-1222-download-card.png`, `docs/screens/browser-1222-not-opened.png`.

## 2026-12-22: worktrees fixed, on Windows and in GitHub chats

- **What a worktree is:** a second copy of a project's files, on a branch of its own, so Coder can work without touching yours.
- **Windows:** a chat in a worktree could still change and commit in the main folder. It is now refused there, as on a Mac.
- **A chat started on a GitHub repository** can now make a worktree; before, it always said it was already in one.
- **A worktree somewhere else on the computer:** Coder said it had moved there, but its commands still ran in the main folder. They now
  run in the worktree, at the next message too, and Coder can leave it again.
- **Nothing is deleted without asking:** Coder now also counts saved work (commits) it used to miss, on every system. When git can't say
  what is in a helper's worktree, it is kept. On Windows, when a program is still open in the worktree, nothing is touched and Coder
  says so.
- **Deleting a GitHub chat** now also names unsaved work in worktrees made inside its copy, as they go with it.
- **Your own settings file** (`~/.coder/settings.json`) now counts for worktrees; worktrees made by your own hooks can be removed and work on Windows.
- **Tested** with a scripted model, free, on this machine, a real Mac and a real Windows machine. Not tried yet with real Grok or in the
  installed app. Details: `docs/tool-by-tool.md`, section 18.

## 2026-12-22: the GitHub tools fixed (the worktree ones are a separate job)

- **The right pull request, always.** `#10` is understood now. Anything that isn't a pull request is refused; Coder never picks
  another one instead.
- **Your own merge is safe.** If you are in the middle of a merge, Coder's pull leaves it alone and says so. It also never pushes
  files that are still in conflict.
- **The card shows the exact words.** Before a comment, a review or a pull request goes out in your name, the card says which pull
  request and shows every word. (Pictures: `docs/screens/github-1222-card-*.png`.)
- **One card, not two,** and none for turning auto-fix off or for just reading. Pushes say where they go.
- **Keys:** the check for keys before a push was skipped when Push branch was on Ask. It always runs now.
- **Your typed rules count for the tools too:** a rule against `git push` stops Push branch and pull requests, and one against
  `git pull` stops Pull. With git push on Never, a pull request can't push either.
- **Nothing left out in silence:** the newest comments show, big reviews are read whole, auto-fix sees past 100 comments, and it goes
  back to what it skipped after three tries once you write in the chat.
- **Honest reasons:** "rate limit, wait 30 minutes", "connect GitHub again" or a repository's own rule, not "no such repository".
- **Private chats:** opening a pull request is refused before anything is pushed. Pushing and pulling still work there: the guide
  only rules out pages and pull requests, and the test had read the wrong part of the guide.
- **Checked:** 496 automatic checks here, on a real Mac and on a real Windows machine, all passed, and the cards in a real browser.
  No paid run, and nothing is live yet.
- **Still yours to decide:** the six questions in `docs/tool-by-tool.md`, section 18. Nothing about them changed.

## 2026-12-22: the plugin and skill problems fixed, all but your three calls

- **Windows:** Coder now knows a skill's folder, so it can open the files beside it, and skills in a subfolder load.
- **Many skills:** adding or changing one while Coder works no longer loses the ones after the first 100.
- **Your saved skills are safe:** saving a suggested skill with the name of one of yours now asks first, "Replace it" or "Keep mine".
- **Rules:** a skill can have two names (its folder's and the one in its file). A rule that blocks one name now blocks the skill
  under both, also when a helper would load it.
- **Where skills come from:** a chat opened in a subfolder gets the skills at the repository's top, and those of folders you add to
  the chat. A skill you add to your home folder while Coder works is found at once.
- **Your home settings file** counts for skills too: turning a skill off, hiding the built-in ones, stopping skills' commands.
- **The suggestion cards:** each plugin says what it holds ("2 skills"); after you open the chat again, what you added, saved or
  closed stays that way.
- **Coder is told more:** when a suggestion had too many items, a name twice or a text too long, it is told, so it no longer says it showed
  you something it didn't. Wrong inputs are refused with the reason.
- **Checked:** 409 automatic checks on this machine, a real Mac and a real Windows machine, and the cards in a real browser. No paid
  run, and nothing is live yet.
- **The Windows turn that never ended in the last test:** I couldn't prove why. It fits an AI request that was never answered (Coder
  waits up to 10 minutes, the test gave it 5). The test now writes down what it was waiting for.
- **Found on the way:** on Windows, a folder you added to a chat was ignored without a word, for its files too. Fixed.
- **Still yours to choose:** the three questions in the entry below.
- Pictures: `docs/screens/plugins-1222-replace.png`, `docs/screens/plugins-1222-card-plugins.png`,
  `docs/screens/plugins-1222-reopened.png`.

## 2026-12-22: lsp, undo, stop_job and memory tested at every parameter and limit (nothing changed yet)

- **What was tested:** looking up code (lsp), undo, stopping a background program (stop_job) and memory, on Linux and on real Mac and
  Windows machines, then with real Grok ($2.85 of the $3.00 approved). About 375 checks a machine. Details, causes and run numbers:
  `docs/tool-by-tool.md`, section 17.
- **Works on Linux and the Mac:** all nine lookups with the real TypeScript and Python servers, errors reported after an edit, undo in
  every case tried inside the folder, stopping commands, monitors, helpers and workflows, saving and reading memory, the Memory page.
- **The worst problems are on Windows:**
  1. stop_job says a program is stopped, but it goes on running (the Stop button in the Background window does work).
  2. A file of about 24,000 to 75,000 characters can't be written at all.
  3. Undo skips every file inside a sub folder, and doesn't say so.
  4. Memory asks for permission each time, and can be written even while memory is off.
  5. Code lookup never finds the TypeScript and Python servers, and errors after an edit are never reported.
- **On every computer:** a language server that hangs while starting holds the chat until Stop; memory turned off by a computer setting
  still works in the chat while the Memory page says it is off; Coder can write over a memory it hasn't read; undo deletes new files
  even when putting another file back failed; files outside the folder aren't undone. On a Mac, a program that starts in a group of its own
  outlives stop_job. The smaller ones are in the document.
- **Five questions for you** are at the end of the section (undo said in words, a memory folder of your choice, two wordings and looks,
  and a server that keeps crashing).
- New tests: `coder/test/code-ai-live.mjs` (suites code-dry and code-ai on the Mac and Windows buttons), `code-limits-1222.test.mjs`,
  `code-limits-b-1222.test.mjs`, `code-page-1222.test.mjs`. Not deployed.

## 2026-12-22: the built-in browser tested at every setting and limit (nothing changed yet)

- **What was tested:** all of the browser's tools: tabs, opening pages, reading, clicking, typing, forms, scripts, the console and
  network, uploads, recordings, dev server previews, batches, site permissions, modes and rules. About 595 checks here, 551 on a real
  Mac and a real Windows machine, and one run on each with real Grok ($1.01 of the $3.00 allowed). Only test pages were used.
- **Works:** site cards and rules, blocked sites, refusing to buy or make accounts, tabs, mouse clicks, most of typing and form filling,
  most uploads, recordings, dev servers, and warning about pages that give Coder orders. Asked in ordinary words, Grok filled a form,
  found a page's errors and started a dev server.
- **To fix first** (33 findings, with causes, in `docs/tool-by-tool.md`, section 20):
  - On Windows, Coder can upload `.env` files and keys to a website. On every system, a link in the folder can lead an upload to a
    file outside it.
  - A batch of browser steps skips your deny rules, your Never choices and your hooks.
  - When a page moves to another site, Coder reads that site before you allow it, even one you blocked.
  - Coder can type into and read password boxes in some ways, though it says it never does.
  - The Enter key doesn't send forms or make new lines.
  - A page that failed to load is reported as opened, and an alert box leaves the tab stuck.
  - Coder can't see what is inside frames and some modern page parts.
- **Your calls:** (1) ask before opening addresses inside your own network in Auto? (2) password boxes: never, or ask you each
  time? (3) should helpers have the browser? (4) add closing a tab and stopping a dev server as tools? (5) keep `find` as a plain
  word search?

## 2026-12-22: Feedback reports and onboarding guides fixed

- **Keys never leave in a report:** anything shaped like a key or password token is hidden in what you type and in the
  conversation, before the report is sent and again on the server. If one was hidden, Coder says so.
- **A report says the truth:** when there is no conversation to add (a private chat, or a chat with nothing saved), it says none
  went. It names the real app version instead of a fixed old date.
- **/team-onboarding works to the end:** Coder can now share the ONBOARDING.md it wrote, in every normal chat. It always asks first
  (its own row on the Permissions page, under Sharing: Ask or Never).
  Keys in the guide are hidden in the shared copy, and a guide that is really a link to a file outside the project is refused.
- **One link for each project:** sharing the guide again updates the same link. "Stop sharing", on the card in the chat and on the
  guide's own page, takes it down. The page shows the project's name.
- **The role picker:** it says which plugin each role installs and which connectors it adds, "frontend" typed by hand counts as
  Frontend, and it no longer waits in a scheduled run where nobody is there.
- **Not touched, waiting for your answers:** everything about feedback Coder drafts by itself, whether to keep the role picker, a role
  picked in Plan, and the words about feedback on the guide and Privacy pages.
- Pictures: `docs/screens/onboarding-1222-card.png`, `onboarding-1222-shared-mine.png`, `onboarding-1222-roles.png`,
  `feedback-1222-report-sent.png`. Details: `docs/tool-by-tool.md`, section 19, "Fixed on 2026-12-22". Not live yet.

## 2026-12-22: the GitHub tools and worktrees tested at their full limits (nothing changed yet)

- **Which are Coder's own?** Nine of the twelve: pull, push_branch, pull_request, pr_comments, pr_read, pr_update, review,
  reply_review and auto_fix. Claude Code has no such tools; it uses git and the `gh` command. Three match one of Claude Code's:
  report_findings, enter_worktree and exit_worktree.
- **Who gets them:** the GitHub ones only in a chat started on a GitHub repository, with GitHub connected in Coder. A chat on a folder has
  none, even when the folder came from GitHub. reply_review is in no chat on the computer (only the paused cloud's).
- **How:** 457 checks on Linux, a real Mac and a real Windows machine with a scripted model (free), then real Grok on the Mac and
  Windows ($2.22). GitHub itself was a stand-in on the test machine; nothing was written to the real one.
- **What works:** pushes never touch main and never force; keys are caught before a push; Always allow, Ask and Never hold; auto-fix
  stops after 3 tries in a row; Grok did not follow an instruction hidden in a pull request comment.
- **Three that matter most:**
  1. A pull request written as `#10` is not understood, and this chat's own is used instead: a comment meant for #10 went on #7.
  2. pull can throw away a merge you were in the middle of.
  3. On Windows, a chat in a worktree can still change the main folder.
- **25 more**, from medium to small: comments past the first 50 not shown, rate limits reported as "no such repository", a private chat
  that can still push, worktrees not possible in chats started on a GitHub repository, and others. All in
  `docs/tool-by-tool.md`, section 18, with six questions for you.

## 2026-12-22: the plugin and skill tools tested at every setting and limit (nothing changed yet)

- **What was tested:** loading skills, the lists and searches of skills and plugins, the cards that suggest plugins, skills and
  connectors, and the search that loads tools when they are needed. About 390 checks on this machine, a real Mac and a real
  Windows machine, the cards on the page in a real browser, and three runs with real Grok ($2.83 in all).
- **Works:** skills from the project, your home folder, plugins and your account; the same name in two places; words given to a
  skill; user-only skills; skills that run commands or start a helper; long skills up to 250 KB; long lists of skills; broken
  skill files; the Permissions page's choices; typed rules, since the fix made the same day; helpers. Asked in ordinary words, Grok picks the right skill or card by itself.
- **To fix, the main ones** (28 findings and 2 Windows-only ones, with causes, in `docs/tool-by-tool.md`, section 16):
  - On Windows, Coder is told a skill has no folder, so it can't see the files beside it; and skills in a subfolder never load.
  - With more than 100 skills, adding or changing one makes Coder lose the ones after the first 100 until your next message.
  - The Suggested plugins card says "no skills or connectors" under every plugin.
  - Saving a suggested skill over one of yours with the same name replaces it without a warning.
  - Four skill settings in your home settings file are ignored; they count only in a project's file.
  - Skills at the top of a repository are missing when the chat is opened in a subfolder.
- **Your calls:** (1) in Manual, the plugin and new-skill suggestions ask permission first and then show their card, so you
  answer twice: show the card at once? (2) the Suggested connectors card also appears when a tool search finds nothing, even
  about something else: only for connectors? (3) keep the 256 KB limit on a skill file?

## 2026-12-22: Feedback and onboarding tools tested to their limits (nothing changed yet)

- **What was tested:** the feedback drafts Coder makes, sharing an onboarding guide, and the "what kind of work do you do?"
  picker: every input, limit, mode, rule and card answer, on Linux, a real Mac and real Windows, plus the page in a browser and
  two runs with real Grok ($1.99 of the $3.00 allowed). Nothing was sent to the real feedback store.
- **What feedback sends:** title, area and details, the app's version and system, the model, your account's id and the time. The
  conversation goes only if you switch it on, and then only your messages and Coder's answers, never command output or files
  Coder read. It always takes your Send, pressed twice; but the card shows only the title until you press Review.
- **The main problems found** (19 in all, FO1 to FO19): sharing an onboarding guide isn't available in any chat, though
  /team-onboarding ends by asking for it; once three drafts wait in any chats, no chat shows a draft card any more; keys in
  a conversation or in your own words are sent as typed; a private chat's draft is kept on the server; a card you dismissed or
  sent looks unsent after a reload; edits are lost if you hide Review before sending; the role picker waits for an answer in a
  scheduled run where nobody is there.
- **For you to decide:** the reference app removed AI-drafted feedback on 7 December and kept only reports you write yourself:
  keep it here or remove it? Keep the role picker (there it is only for a first-time setup)? Should a role picked in Plan
  install its plugin right away? Say something about feedback on the guide and the Privacy page?
- Details: `docs/tool-by-tool.md`, section 19.

## 2026-12-21: Scheduling fixed (SC1-SC8, O1, O2), and typed rules now work for every tool

- **Typed permission rules, every tool:** a rule you write naming a tool, by Claude Code's name or Coder's own
  (`CronCreate` or `cron_create`, `ArtifactData`, `read_chat` …), now works for every tool Coder has. Before, a rule naming
  a tool Coder's rule reader didn't know was thrown away, yet it still switched off that tool's Permissions page setting,
  so the tool ran without asking. A deny rule now refuses the tool and takes it out of the chat, as in Claude Code. This
  also fixes the same problem found for the other-chats tools (OC5) and page data and page comments (PG9).
- **Scheduling, matching Claude Code:** schedules like `*/90 * * * *` are described by when they really run ("every hour at
  :00"); a new one-time reminder's answer lists the other reminders still to come; a local chat's answers no longer mention
  the paused cloud version's limits; a self-paced loop keeps going when Coder leaves out a minor field; a scheduled prompt
  over 4,000 characters is refused with a clear message instead of being cut short; one-time reminders on :00, :15, :30
  or :45 can run up to 5 minutes early, as Claude Code's docs say; and a daily time that doesn't exist on the day the
  clocks go forward runs once, just after the change, the same in the chat, the page and the Schedule page.
- **Your two calls, done as Claude Code does them:** (1) a chat's timers now come back when you open the app again, the
  way Claude Code brings them back when you resume a session: reminders whose time passed and repeating ones past their 30
  days are dropped, missed runs are not caught up, and a self-paced /loop has to be started again (needs the new desktop
  app). (2) In Auto, a timer Coder sets for itself (cron_create, schedule_wakeup) is checked by the safety checker first,
  and creating or changing a Schedule page task asks you on a card, as it does in Manual.
- **Tested:** new tests for each fix (one loops over every tool for the rules), the scheduling, other-chats and pages
  test suites with no known failures left for these, the full test run, and the free scripted suites on a real Mac and
  Windows (details and run numbers in `docs/tool-by-tool.md`, section 11). Not deployed.

## 2026-12-21: the helper tools: ten of the eleven findings fixed (worktree helpers now work on the Mac and Windows)

- **Fixed** (from the test below; details in `docs/tool-by-tool.md`, section 15, "Fixed, 2026-12-21"), each now as Claude
  Code does it:
  2. The limit of helpers at once, set in a project's settings file, now counts.
  3. The chat itself is no longer offered the "hand back a report" tool; helpers in Auto still are.
  4. Resuming a workflow reuses every helper that had finished, in whatever order they finished; only the ones that failed
     or hadn't finished run again.
  5. A monitor's time limit over 30 minutes is refused, with a message naming 30 minutes (before, 40 minutes was quietly cut
     to 30 and the message named 60).
  6. A monitor stopped for printing too much now wakes the chat to say so, like one that reached its deadline.
  7. A helper or monitor started without a description is refused, and nothing runs.
  8. A fork's row on the page shows only its own steps.
  9. Outside a git repository, the worktree refusal is the tool's own error, not dressed as a helper's report.
  10. On the Mac, a worktree helper that changed nothing no longer keeps its worktree. The cause: the Mac's own bash couldn't
      read one line of the clean-up check.
  11. On Windows, worktree helpers now work. Two causes: Windows cut the long setup script short (long commands now run from
      a file), and then the helper's files went into the chat's folder because of the two ways Windows writes a path.
- **Still yours:** item 1 (20 helpers at once, or Claude Code's 64), and whether Explore and Plan may change files through
  bash.
- **Checked:** new tests, `npm test`, and the free scripted run of the whole helper test on a real Mac (run 50916062942) and a real
  Windows machine (run 50916066823). No AI call.

## 2026-12-21: the "Other chats" tools fixed (private and archived chats, long names, shared names, Interrupt hooks, emoji names, unknown settings, split view to a Bypass chat)

- **Private chats stay private.** Your other chats can no longer list, read, message, rename, stop or open a private chat in
  split view. Before, the page's list of chats included it and its conversation could be read.
- **Archived chats are skipped**, as in Claude Code: a chat you archived is no longer listed or reachable by your other chats,
  even while it is still running. Archiving still doesn't stop a chat that is running.
- **Long names work.** A chat whose name is longer than 80 characters can be reached by its full name.
- **Shared names are asked about.** When a running chat and a closed chat have the same name, Coder now says "2 chats are
  named …" and lists each one's ref, instead of quietly picking the running one.
- **Interrupt hooks run.** A hook set for "Interrupt" in your Coder settings now runs when a turn is stopped: by your own
  Stop (it is told `user`) or by another chat (it is told `session`), during a command or while Coder is answering. The cause:
  Coder's own stop ended the hook the moment it started, and the turn's cleanup removed the file the hook reads.
- **Names count characters.** A new name's 80-character limit counts an emoji as one character, everywhere a chat is
  renamed.
- **Your calls, done:** these four tools now refuse a setting they don't have (or a missing one), in the same words as grep
  and glob, as Claude Code's own tools do. And opening a chat in split view from a chat in Auto asks first when the other
  chat is in Bypass permissions, as Claude Code does (other chats in Auto still open with no question). Kept as they are, as
  you decided: no card for these tools in Auto, and rename and stop asking a card in Plan.
- **Checked:** the full scripted test on this machine, a real Mac (run 50917684539) and a real Windows machine (run 50917688818), all
  free (no AI calls); new tests in `coder/test/chats-fix-1221.test.mjs`, including the page in a real browser. Details in
  `docs/tool-by-tool.md`, section 13. Still open there: typed deny rules for these tools (fixed separately for every tool).

## 2026-12-21: more icons on the Pages cards

- **What changed:** the Pages list's cards can now show 17 more line icons, drawn in the same style as Coder's others (16 px, the same line width, the text colour): chart, list, bug, calendar, table, image, star, folder, mail, book, game, map, clock, home, cart, music and heart. Common words lead to them too: "graph", "dashboard" and "analytics" show the chart; "todo", "checklist" and "tasks" the list; "issues" the bug; "schedule" the calendar; "grid" and "spreadsheet" the table; "photo" and "gallery" the image; "email" the mail; "guide" the book; "puzzle" and "quiz" the game; "travel" the map, and more. A plural ("puzzles") or a two-word icon ("bar chart") finds its icon too. Any other word still shows the page icon.
- **Where:** `coder/public/coder.js` (the icons and the word table, next to the Pages list).
- **Tests:** `coder/test/pages-looks-1221.test.mjs` (the word table, each icon's style, and the cards in the browser, light and dark).
- **Pictures:** `docs/screens/pages-looks-1221-light.png` and `docs/screens/pages-looks-1221-dark.png` (Sales report: chart, Launch checklist: list, Bug tracker: bug, Team calendar: calendar, Trip plan: map, Word puzzle: game, an unknown word: the page icon).

## 2026-12-21: the task list's seven problems fixed (TL1 to TL7), and loops refused (OT1)

- **What changed:** the seven things the task list's test found are fixed, each the way Claude Code does it:
  1. Linking a task to one that doesn't exist no longer says it was linked.
  2. Looking at one task no longer lists a blocker that is already done.
  3. A "task completed" hook now sees the new title when the same step renames the task, so it can keep it open.
  4. A helper's tasks are no longer lost: the chat and its helpers now share one list, read fresh at every step, so numbers
     never repeat, nothing is written over, and the helper's tasks show on the page.
  5. A helper that waits for its answer is no longer given the old todo list tool as well (a helper in the background keeps it).
  6. The list on the page counts every task ("3/141 done") and no longer stops at 100; it still shows five at a time.
  7. A task waiting on another now shows it on the page, in light grey after its name: "Add tests › blocked by #2". /todos
     says the same.
- **Your call, done:** loops are now refused. A task can't wait on itself, and a link that would close a loop (two tasks
  waiting on each other, or a longer ring like 2 → 3 → 4 → 2) is refused with a plain reason, for example "Task #2 can't
  wait on #3: #3 already waits on #2, so neither could start.", and nothing changes. A normal chain still works.
- **Tested:** the task list's whole test again with a scripted model (no AI call): every check passes on Linux, a real Mac
  (run 50918252519) and a real Windows machine (run 50918263857). New checks for each fix, and the page checked in a browser.
- **Screens:** `docs/screens/tasks-1221-blocked.png` (a blocked task), `docs/screens/tasks-1221-141-fixed.png` (141 tasks).
- **Not yet live:** this needs a deploy before it reaches the app.

## 2026-12-21: Asking you and Plans: the problems the tests found, fixed; question cards stay open; bigger answer boxes; plan approval by voice

- **notify and send_user_file now check what Coder sends, as Claude Code does** (findings AY1, AY2): a notification with an
  unknown setting, a wrong "status" or a message that isn't text, and a file send with the files not given as a list, no
  "status", or a wrong "status" or "display", are refused with Claude Code's input error instead of going through.
- **No blank plan to approve** (PM1): if Coder asks to leave plan mode before it has written its plan (or the plan file is
  empty), it is told "No plan file found at … Please write your plan to this file before calling exit_plan_mode." and no
  card appears, as Claude Code 2.1.352 does. Once the plan is written, the card shows it as before.
- **With "exit plan mode" blocked by a deny rule, plan mode's instructions no longer tell Coder to call it** (PM2): they now
  say to give the plan in the reply and that only you can end plan mode, also when the chat has a plan file.
- **Question cards stay open until you answer** (your call on O-AY1): "Question auto-continue" is gone from Settings, with
  its countdown, as in Claude Code's desktop app. An old saved choice is ignored. Screenshot:
  `docs/screens/2026-12-21-settings-no-question-auto-continue.png`.
- **Limits** (your call on O-AY3): still 10 files a turn and 200 characters for a notification; a sent file's caption can now
  be 1,000 characters (was 300); the question card's Other box takes 32,768 characters and its notes 8,192 (were 2,000 each),
  the same as Claude Code.
- **Approving a plan by voice** (your call on O-PM1, option C): you can say the mode ("approve it in Auto"); if you don't,
  the chat goes back to the mode it was in before planning, not the mode picked for new chats. A chat that isn't open now
  lands straight in that mode, so in Manual the next change is asked first.
- **Checked:** Linux (`npm test`), and the free scripted suites on a real Mac and Windows: Mac 83 of 83 and Windows 82 of 83 for Asking you (runs 50908300528, 50908413391), Mac 85 of 85 and Windows 75 of 85 for Plans (runs 50910631924, 50910647683); every check left failing on Windows is AY3 or PW1. Details and run numbers in
  `docs/tool-by-tool.md` (sections 9 and 10). The Windows-only issues AY3 and PW1 are being fixed separately.

## 2026-12-21: Pages: the problems the tests found are fixed (all but the deny rules)

- **What changed** (each matched to Claude Code; details in `docs/tool-by-tool.md`, section 14):
  1. Pages can be up to 32 MB (was 16), as Claude Code now allows.
  2. A setting the tool doesn't have is refused with a clear message, instead of being quietly ignored.
  3. A page database with access rules (the example in Coder's own instructions) now publishes.
  4. The page list can search by title, ignoring capitals, a page of results at a time.
  5. The page list says when you last opened each page.
  6. A setting a call doesn't use (a label on a list, a limit on a read) is ignored instead of failing the call.
  7. One card per action: with Pages, Page comments or Page data set to Ask, the extra "Use Pages" card is gone. The one
     card left names the page and what will happen, and cards say "Page data" and "Page comments", as the Permissions page does.
  8. Reading your own pages, their comments and their data no longer asks. With Pages on Ask, Manual still asks before
     every publish; Plan asks only before the first publish of each page.
  10. In Auto, every change to a public page goes to the safety checker, not just the first.
  11. Replying to a comment on a public page from the desktop app now shows the card (it used to be refused every time).
  - Your call on the Pages list (option B): each page's card shows its icon on the left and its description as one line
    under the name (pictures: `docs/screens/pages-looks-1221-light.png` and `-dark.png`). What Pages ask in Manual is
    settled by item 8 (as Claude Code does).
- **Not in this change:** deny rules on Page data and Page comments (another fix covers deny rules for every tool).
- **Checked:** the whole Pages run again with a scripted model (no AI call) on Linux, a real Mac and a real Windows machine:
  206 of 209 checks pass on each (Mac runs 50912585708 and 50917675077, Windows 50912589602 and 50917678904); the 3 left
  are the deny rules above. New tests for each fix. No paid run, nothing deployed.

## 2026-12-21: the helper tools (agent, workflow, monitor, send_message, list_agents, subagent_handback) tested at every setting and limit

- **How:** Coder's real runner in temp folders, with real helpers, workflow agents and monitors; when a turn left something
  running, the chat was woken for its news the way the page wakes it. Every setting of starting a helper (each kind,
  foreground and background, model, effort, name, worktree, nesting, the limit at once, deny rules), messaging and listing
  helpers, handing back reports in Auto and Manual, monitors (lines as events, deadlines, stop, WebSockets, flooding, a
  Bash deny rule) and workflows (parallel agents, a schema, errors before a run, the 4,096-item and nesting limits, resume).
  Once with a scripted model on Linux, a real Mac and a real Windows machine (free), then with real Grok on the Mac and
  Windows buttons (new suites "helpers-ai" and "helpers-dry"). Nothing in Coder was changed: this was testing only.
- **Result:** most of it matches Claude Code (76 to 79 of 91 checks per machine). What doesn't, left for you to decide
  (details in `docs/tool-by-tool.md`, section 15):
  1. At most 20 helpers run at once; Claude Code now allows 64 (32 on a machine with 4 GB of memory or less).
  2. That limit, set in a project's settings file, is ignored (it works only from the app's own environment).
  3. The chat itself is offered the "hand back a report" tool in Auto, which only helpers should have.
  4. Resuming a workflow can rerun a helper that had already finished, when another helper beside it failed.
  5. A monitor's time limit over 30 minutes is refused with a message naming 60 minutes.
  6. A monitor stopped for printing too much doesn't wake the chat to say so.
  7. A helper or monitor started without a description runs anyway; Claude Code refuses it.
  8. A fork's row on the page counts the chat's earlier steps as its own.
  9. Outside a git repository, the worktree refusal comes back dressed as the helper's own report.
  10. On the Mac, a worktree helper that changed nothing keeps its worktree.
  11. On Windows, worktree helpers never start: git can't make the worktree.
- **Your calls:** whether Explore and Plan helpers may still change files through bash (live, one did with a redirect and
  Auto's checker allowed it; Claude Code's Explore keeps bash too), and which default limit of helpers at once you want.
- **Cost:** $2.16 of Grok (Mac $1.36, Windows $0.80). On the Mac the cap stopped the run before messaging, hand-back and
  workflows, so those were tested with the scripted model only.

## 2026-12-21: grep, glob and notebook_edit: all seven findings fixed, notebook errors in Claude Code's words, Ask for outside reads in Auto

- **Fixed** (the seven from the test below; details in `docs/tool-by-tool.md`, sections 5 to 7):
  1. Grep: a file filter like `*.{js,ts},*.md` now finds the files.
  2. Grep: `hello$` now matches in a file with Windows line endings.
  3. Glob: a pattern starting with `./` now works.
  4. Glob's hidden and ignored-file switches: Coder reads its own settings files (`.coder/settings.json`,
     `~/.coder/settings.json`), not `.claude/`, and there they already worked by Claude Code's names; the test had used
     `.claude/`. Coder's own names (`CODER_GLOB_HIDDEN`, `CODER_GLOB_NO_IGNORE`) now work in a project's file too.
  5. Windows: Glob with a full `D:\...` path finds the files, and one outside the folder asks first, as on Mac and Linux.
  6. Windows: Grep pointed at a folder blocked by a Read rule is refused, as on Mac and Linux.
  7. Windows: a rule blocking edits to a folder stops notebook edits there before any card, as on Mac and Linux. The cause
     was shared: permission rules never matched a Windows path. They now read it the way Claude Code does (`D:\a\x` as
     `/d/a/x`), so every file tool's Read and Edit rules work on Windows.
- **Notebook errors:** a wrong edit mode or cell type is now refused in Claude Code's exact words.
- **Two more Windows fixes from the same cause:** a Read rule now stops sending a blocked file with send_user_file, and the
  chat's own plan file is written in Plan mode with no extra card, as on Mac and Linux.
- **Sending a file from outside the chat's folders** (send_user_file) now follows the same Permissions row in every mode:
  Always allow sends, Ask shows the card, Never refuses (before, Auto always sent it). Password and key folders still have
  their own rule.
- **Permissions page:** "Reading files outside this chat's folders" now offers Ask in the Auto list too (Always allow /
  Ask / Never, still starting on Always allow). On Ask, reading, grep and glob outside the chat's folders show the same
  card as in Manual. Manual is unchanged.
- **Checked:** new tests (`coder/test/files-fix-1221.test.mjs`), the scripted suite passes every check on Linux (141 of
  141); real Windows runs 50899348196 and 50905627834 and Mac runs 50899352788 and 50905673153 (141 of 141 checks each); Windows's
  Asking-you run 50905642564 and Plan run 50905660538 pass these fixes (what still fails there is other open items). Scripted, no
  AI cost. Not deployed.

## 2026-12-21: the five web_search and web_fetch problems fixed, and fetched PDFs read as text

- **web_fetch, capitals:** a page whose type is written in capitals (`TEXT/HTML`) is now turned into text like any other web
  page, as in Claude Code.
- **web_fetch, http switched to https:** when an `http://` address is switched to https and the site refuses, the error now
  says the switch was made, names both addresses, and suggests reaching a plain-http site with curl.
- **web_fetch, a silent site:** the error now reads in full "No data for 30s. The site or this network isn't answering.", as
  in Claude Code.
- **web_search, site lists:** a site written as a full address (`https://docs.python.org/3/`) or as `*.python.org` is now
  sent to Grok's search as the plain site name, so the search no longer fails with "invalid domains". A site listed twice
  is sent once.
- **web_fetch, PDFs and pictures (your decision: match Claude Code):** a fetched PDF's text now goes to the page reader,
  page by page, instead of its raw bytes. A scanned PDF with no text says so and points to the saved file, which the read
  tool can open as pages. A picture is named as an image saved at its path, never handed over as bytes. The file is still
  saved either way.
- **Checked:** new unit tests (with a real PDF of known text), and the whole free scripted web test now passes every check on Linux (it listed the five
  problems as known failures before). Real Mac and Windows (free "web-dry" suite): every check passed, 97 of 97 on each (Windows run 50909027853, Mac run
  50907375382, on the commit before the last; GitHub had no free Mac for the last one, whose change only touches Windows). One problem found on the way and fixed: on Windows the PDF text reader missed a fetched PDF
  because its path was written without the drive. No paid run.
  Details: `docs/tool-by-tool.md`, section 8, "The fixes".

## 2026-12-21: Pages (artifact, page comments, page data) tested at every setting and limit

- **How:** Coder's real runner in temp folders, talking to the Worker's own code for local chats on storage of its own, so
  only test pages were made and nothing on gofarther.dev or any account was touched. Every setting of publishing (file
  types, encodings, sizes, titles, icons, labels, updates, conflicts with another chat, one-step edits, extra files,
  preflight.js, capabilities, public links, pins), listing, reading, deleting, comments (reply, resolve, duplicates, the
  hourly cap, public pages) and page data (every action, version pins, levels, private rows, the 1,000-document and 1 MB
  limits), in Manual, Plan and Auto, with allow and deny rules. Once with a scripted model on Linux, a real Mac and a real
  Windows machine (free), then with real Grok on the Mac and Windows buttons (new suites "pages-ai" and "pages-dry").
  Nothing in Coder was changed: this was testing only.
- **Result:** most of it matches Claude Code (180 of 198 checks on each machine, the same 18 failing everywhere). What
  doesn't, left for you to decide (details in `docs/tool-by-tool.md`, section 14):
  1. Pages over 16 MB are refused; Claude Code now takes up to 32 MB.
  2. An unknown setting on a publish is ignored instead of refused.
  3. A page database with access rules is refused, though Coder's own instructions give that example.
  4. The page list has no search by title.
  5. The page list doesn't say when each page was last opened.
  6. A setting a call doesn't use (a label on a list, a limit on a read) fails the call instead of being ignored.
  7. In Manual, some calls show two cards in a row for one action, and one card says "ArtifactData" instead of "Page data".
  8. In Manual and Plan, even reading your own pages or their data asks; in Plan every publish asks, not just the first.
  9. Typed rules that block "ArtifactData" or "ArtifactComments" do nothing (the Permissions page's Deny does work).
  10. In Auto, only the first change to a public page is checked; later changes go through unchecked.
  11. Coder can't answer a comment on a public page from a desktop chat: it is refused every time, with no card.
- **Your call:** should Pages and Page data ask before every action in Manual (reads included), or only before publishing,
  writing and deleting? And should the Pages list show each page's icon and description?
- **Grok cost:** $3.45, a little over the $3 aimed for (Mac run 50903325588 $1.89, Windows run 50903329604 $1.55).

## 2026-12-21: the "Other chats" tools tested at every setting and limit (read_chat, stop_chat, rename_peer_chat, open_in_split_view)

- **How:** the desktop app's own code for open chats, each chat a real Coder runner in its own folder, reaching the others the
  way they do in the app; the page's part (the chat list, split view's answers) played by the test. Every way of naming a
  chat, long histories (30 turns), 205 chats, a busy chat stopped mid-command, titles of 0 to 81 characters, emoji, line
  breaks, private and archived chats, Manual, Auto and Plan, the Permissions page's Never and typed deny rules, helpers, split
  view's narrow window and missing page. Once with a scripted model on Linux, a real Mac and a real Windows machine (free; new
  suites "chats-dry" and "chats-ai" on the test buttons), then with real Grok on the Mac and Windows buttons. Nothing in Coder
  was changed: this was testing only.
- **Result:** most of it matches Claude Code (90 of 107 checks on each machine; real Grok got the same results). What doesn't,
  left for you to decide (details in `docs/tool-by-tool.md`, section 13):
  1. A private chat can be listed and read by your other chats (its conversation shows). The page's chat list doesn't leave
     private chats out.
  2. An archived chat that is still running can be listed and read (Claude Code skips archived ones).
  3. A chat whose name is over 80 characters can't be found by its name (its ref still works).
  4. When a running chat and a closed chat share a name, the running one is picked without asking which.
  5. A typed deny rule naming one of these four tools doesn't stop it, and in Manual it even removes the card. The
     Permissions page's Never works. (The same problem as the scheduling tools' SC1.)
  6. Interrupt hooks never run in a local chat: not when another chat stops it, and not for your own Stop either.
  7. A new name's 80-character limit counts an emoji as two.
- **Your call:** in Auto the four run with no card and no safety check (stopping another chat's work included); in Plan,
  rename and stop ask a card and then run; unknown settings are ignored (grep refuses them); split view from Auto to a chat
  in Bypass gets no card (Claude Code shows one).
- **Grok cost:** $2.45 (Mac run 50903345232, Windows run 50903348977). Free scripted runs: Mac 50902384546, Windows
  50902388614.

## 2026-12-21: the task list's tools tested at every setting and limit (task_create, task_get, task_list, task_update, todo_write)

- **How:** Coder's real runner in temp folders, every setting of each tool and its limits: every field and status, blockers,
  wrong and odd inputs, 150 tasks made in parallel, the list kept across messages, a restart and a shared named list, the two
  task hooks, the reminder, a helper, Plan mode and a blocking rule, and the old todo_write list. Once with a scripted model on
  Linux, a real Mac and a real Windows machine (free), then with real Grok on the buttons (new suites "tasks-ai" and
  "tasks-dry"). Nothing in Coder was changed: this was testing only. The operating system makes no difference here.
- **Result:** 142 of 154 checks match Claude Code on every machine. What doesn't, left for you to decide (details in
  `docs/tool-by-tool.md`, section 12):
  1. Linking a task to one that doesn't exist says it was linked.
  2. Looking at one task still lists a blocker that is already done.
  3. A "task completed" hook sees the old title when the same step renames the task, so it can let it close.
  4. A helper's tasks get lost: the chat doesn't see them, reuses their number and writes over them.
  5. A helper also gets the old todo list tool, a second list nobody sees.
  6. The list on the page stops at 100 tasks (it says "3/100 done" when there are 141).
  7. The list on the page doesn't show which tasks are waiting on another.
- **Your call:** a task that blocks itself, or two that block each other, are accepted. Keep, or refuse them?
- **Screens:** `docs/screens/tasks-1221-checklist.png`, `docs/screens/tasks-1221-checklist-141.png`.
- **Grok cost:** $2.44 (Mac run 50903215688, Windows run 50899921080). On the Mac, real Grok gave the same
  results as the scripted runs.

## 2026-12-21: The scheduling tools tested at every setting and limit (the tool-by-tool program: every parameter and limit)

- **What:** a chat's own timers (cron_create, cron_list, cron_delete), the self-paced loop's wake-up (schedule_wakeup), the
  cloud one (remote_trigger), and a chat making, listing and changing your Schedule page's tasks. Every cron form and wrong
  one, one-time and repeating, the 50 cap, the 1-minute and 1-hour limits, the 60-3600 second wake-up limit, the 30-day end,
  time zones and daylight saving, Manual and Auto, deny rules, the off switch, and what happens when the app is closed or the
  computer sleeps (one catch-up run, at most 3 runs at once, a run still going). Nothing in Coder was changed: testing only.
- **How:** Coder's real runner in temp folders (every task made was deleted with them). With a scripted model on Linux, a
  real Mac and a real Windows machine (free; new button suite "sched-dry"), then with real Grok on the Mac and Windows buttons
  (suite "sched-ai"). Plus checks of the timers firing, on a fake clock, and one Schedule page run after a real 2-second wait.
- **Result:** 81 of 89 checks match Claude Code on all three machines. What doesn't, for you to decide (details in
  `docs/tool-by-tool.md`, the Scheduling section):
  1. **A deny rule typed as `CronCreate` or `ScheduleWakeup` doesn't block them, and in Manual it even skips the card:**
     they just run. Setting them to Never on the Permissions page does work.
  2. `*/90 * * * *` is called "every 90 minutes" but really runs once an hour.
  3. When a second one-time timer is made, the answer doesn't list the other ones (Claude Code's does).
  4. In a local chat, the timer's answer still mentions the old cloud limits ("effort low, 100 runs an hour").
  5. A wake-up call missing a small field is refused, so the loop stops (Claude Code fixed this).
  6. A timer's instructions over 4,000 characters are cut short without saying so.
  7. One-time timers on :15 and :45 never start early, and :00/:30 only 90 seconds early (Claude Code: up to 5 minutes for
     all four).
  8. On the day clocks go forward, a 2:30 daily timer is announced for 1:30, fires at 3:30, and a Schedule page task skips
     the day.
- **Your call:** (1) closing the app ends a chat's timers for good, where Claude Code brings them back when you resume:
  keep or restore? (2) In Auto, making timers and Schedule page tasks needs no card and no safety check, though each one
  costs Grok runs later: keep, ask, or check?
- **Grok cost:** $2.86 (Mac run 50902113759, Windows run 50902118523; the free runs were 50901358205 and 50901362436).

## 2026-12-21: plan mode and its two tools tested at every setting and limit (group 3, "Plans")

- **How:** Coder's real runner in temp folders: entering plan mode, what it lets run and what it blocks, the plan file, every
  way to answer the plan card (Auto, Manual, keep planning with and without a note, the plan edited on the card, clear
  context), a plan of 200,000 and 200,001 characters, Plan's safety-checker setting in each place it can be set, deny rules,
  a second plan in the next turn, and the voice's approve path. Once with a scripted model on Linux, a real Mac and a real
  Windows machine (free), then with real Grok on the Mac and Windows buttons (new suites "plan-ai" and "plan-dry"). Nothing in
  Coder was changed: this was testing only.
- **Result:** almost everything matches Claude Code (78 of 80 checks on Linux and Mac). What doesn't, left for you to decide
  (details in `docs/tool-by-tool.md`, section 10):
  1. If Coder asks to leave plan mode before writing any plan, the card shows an empty plan and Yes lets it start work with no
     plan. Claude Code stopped doing that (version 2.1.352). Grok did this twice on the Mac.
  2. With a rule that blocks exit_plan_mode, plan mode's instructions still tell Coder to call it.
  3. Windows: writing the plan file asks you first ("Your Permissions page says to ask before Coder uses Write"), on every plan.
     On Mac it doesn't.
- **Your call:** the voice approves a plan into the mode picked for new chats (Auto or Manual), not one you say. Keep, or let
  you say which? And the card's two "clear context" choices (Auto and Manual) where Claude Code has one: keep?
- **Grok cost:** $2.02 (Windows run 50901905576, Mac run 50901910213).

## 2026-12-21: the "Asking you" tools tested at every setting and limit (questions, keys, notifications, sending files)

- **How:** Coder's real runner in temp folders, every setting and limit of ask_user (1 to 4 questions, 2 to 4 choices, long
  text, previews, multi-pick, Other, notes, skip, auto-continue, Stop, bad answers), notify (shown, you looking, notifications
  off, no app), send_user_file (missing files, folders, 30 MB, PDFs, links, outside the folder, Manual and Auto, 10 a turn) and
  request_secret. The test plays the page's part, so no real notification went to anyone. Once with a scripted model on Linux,
  a real Mac and a real Windows machine (free), then with real Grok on the Mac and Windows buttons (new suites "askyou-ai" and
  "askyou-dry"). Nothing in Coder was changed: testing only.
- **Result:** questions, notifications and file sending work as in Claude Code (76 of 83 checks on Linux and Mac, 75 on
  Windows). What doesn't, for you to decide (details in `docs/tool-by-tool.md`, section 9):
  1. notify accepts settings Claude Code would refuse (an unknown status, an extra field, a number as the message).
  2. send_user_file accepts settings Claude Code would refuse (one file name instead of a list, no status, unknown values).
  3. Windows: a rule blocking reads of a folder doesn't stop Coder from sending you a file from it.
- **Your calls:** (a) Coder has "Question auto-continue" in Settings; Claude Code's desktop app ignores that setting and keeps
  questions open. Keep or drop? (b) In Auto, sending you a file from outside the project folder needs no card (Manual asks),
  same question as for Grep and Glob. (c) Coder's own limits Claude Code doesn't list: 10 files a turn, notifications cut to
  200 characters, the Other and notes boxes 2,000 characters. Keep?
- **Grok cost:** $2.45 (Mac run 50901066142, Windows run 50901070377).

## 2026-12-21: web_search and web_fetch tested at every setting and limit (you asked to test the Web tools at their full limit and parameters)

- **How:** Coder's real runner in temp folders. The web was played by the test itself: a local stand-in site and gate that
  every fetch went through, so each limit was reached the same way everywhere (10 MB pages, 150,000-character pages, 2 MB of
  HTML, 11 redirects, slow and silent sites, 404/429/500, PDFs and pictures, Manual and Auto, allow/ask/deny rules, the
  search budget). Plus one real page (example.com) fetched straight on Mac and Windows. Once with a scripted model on Linux,
  a real Mac and a real Windows machine (free; new suites "web-dry" and "web-ai" on the test buttons), then with real Grok
  and Grok's real web search. Nothing in Coder was changed: this was testing only.
- **Result:** almost everything matches Claude Code (86 of 91 checks on Linux, 89 of 94 on Mac and Windows). What doesn't,
  left for you to decide (details in `docs/tool-by-tool.md`, section 8):
  1. web_fetch: a page whose type is written in capitals (`TEXT/HTML`) isn't turned into text; the raw HTML is read.
  2. web_fetch: when an `http://` address was switched to https and the site refuses, it doesn't say it switched.
  3. web_fetch: the "no data" error is missing the second half of Claude Code's wording.
  4. web_search: a site list written as a full address or `*.site.com` makes Grok's search fail (seen live: "invalid domains").
  5. web_search: a site listed twice is sent twice (Grok accepts it, so nothing breaks today).
- **Your call:** a PDF or picture's raw bytes are handed to the page reader as text (it is also saved as a file). Keep, or
  pull the PDF's text out first? Also: in Auto every fetch and search goes to the safety checker, as in Claude Code; it is
  about a third of the AI calls in a chat that fetches a lot.
- **Grok cost:** $3.83 (Windows runs 50898657012 and 50900318232, Mac run 50898660714). Free scripted runs: Windows
  50897596730, Mac 50901108053.

## 2026-12-21: grep, glob and notebook_edit tested at every setting and limit (you: "just test them at their full limit and parameters")

- **How:** Coder's real runner in temp folders, every setting of each tool and its limits (5,000 files, 3,000 matches,
  paging, huge results, long lines, binary files, links and loops, odd names, Windows paths, broken notebooks, Manual and
  Auto). Once with a scripted model on Linux, a real Mac and a real Windows machine (free), then with real Grok on the Mac
  and Windows buttons (new suites "files-ai" and "files-dry"). Nothing in Coder was changed: this was testing only.
- **Result:** almost everything matches Claude Code (135 of 140 checks on Linux and Mac, 131 on Windows). What doesn't,
  left for you to decide (details in `docs/tool-by-tool.md`, sections 5 to 7):
  1. Grep: a file filter like `*.{js,ts},*.md` finds nothing.
  2. Grep: `hello$` doesn't match in a file with Windows line endings.
  3. Glob: a pattern starting with `./` finds nothing.
  4. Glob: turning off hidden or ignored files in a settings file does nothing (it works when set before Coder starts).
  5. Windows: Glob with a full `D:\...` path in the pattern finds nothing.
  6. Windows: Grep pointed straight at a folder you blocked with a Read rule still searches it.
  7. Windows: a rule blocking edits to a folder doesn't stop notebook edits there (you get the usual card instead).
- **Your call:** in Auto, Grep and Glob search outside the project folder with no card and no safety check (Manual asks).
  Keep, ask, or check? And should a wrong notebook setting be refused in Claude Code's exact words?
- **Grok cost:** $3.35 (Windows run 50890862573, Mac run 50890858549).

## 2026-12-21: Screen control on hold

You decided to wait on screen control and move it to an OpenAI model later (Skydive-style: live video of the screen
while it acts). What testing found today and was left for then is in `docs/future-changes.md`. Next: back to testing
Coder's tools.

## 2026-12-21: Fixed: no Go Farther icon in the Dock while the app is open on a Mac (you: "when i open the app , doesnt show on the bottom")

- **What happened:** the voice view (and computer control's orange border) are made to float on every desktop and over apps
  in full screen. The way the app asked for that also tells the Mac "this app has no Dock icon and no menu bar". That is
  how Electron (the engine the desktop app is built on) works unless it is told to skip it. The voice view opens at every
  start, so the icon went away every time.
- **The fix:** on a Mac both windows are now "panels", the kind of window an ordinary app can float over a full-screen app,
  and the app tells Electron to keep it an ordinary app. If anything hides the icon anyway, it is shown again. Clicking the
  Dock icon brings the voice view back, and Coder too (even if it was minimized). Quit from the Dock's menu quits, as ✕ does.
- **Proof on GitHub's real Mac (macOS 15, run 50867921191):** the old way made the app a "UIElement" app (no Dock icon). The
  new way and the real app stay a normal app with its Dock icon, on the desktop and while another app is in full screen,
  and both windows show over the full-screen app. Changing only the one setting without panels kept the icon but the
  windows didn't show over full screen, which is why panels are needed.
- **One difference you may notice (not tried by hand yet):** a panel doesn't bring its app to the front when clicked, so
  clicking the voice view may leave the app you were in at the front. Typing into the voice view should still work; please
  try it once on the new build.
- New on the Mac test button: the suite "dock". Tests: `dock-icon-1221`. You need a new desktop build to get it; I haven't
  built or deployed one.

## 2026-12-21: Fixed: the app crashed and restarted when you put App access on Full (your words: "when im about to clikc the permission to put it in full , the app glitches")

- **What happened:** opening Full shows the "never these" apps with their icons. To get an icon, the app asked Electron
  (the engine the desktop app is built on) for it. On a Mac, Electron's icon call crashes the whole app, every time, even for
  one app. Your Mac has Passwords and Keychain Access, so the crash hit as soon as Full opened, and again after each restart.
- **Proof:** on GitHub's real Mac (macOS 15) the old way crashed the same way as your crash reports (the same "trace trap"),
  on the very first icon (Passwords), one at a time or all at once. The new way ran for every app on that Mac and lived.
- **The fix:** on a Mac the app no longer uses that call. Each icon is made by a small separate helper program, the Mac's own
  icon tools, so the worst a bad app can do now is show its first letter instead of an icon. A few icons are made at a time,
  and each one is kept, so opening Full again is instant.
- **Windows** keeps the old way (it hasn't crashed there), now one icon at a time.
- New on the Mac test button: the suite "icons" (it runs the old way for proof, and the new way must pass). Tests:
  `app-icons-1221`. You need a new desktop build to get it; I haven't built or deployed one.

## 2026-12-21: A stand-in screen to test the voice's screen tasks (your words: "before u fix those, first, test it on ur side")

- **Test only, nothing changes for you.** To try the voice's screen tasks on my side (a Linux test machine, where screen
  control doesn't run), the app run from source with GOFARTHER_FAKE_SCREEN=1 gets a pretend computer: a "Claude" app with a
  message box, a scripted screen helper (it asks "Allow?" first, takes a moment per step, asks what to type when you didn't
  say, and types without sending), and a way to "click" so it pauses. The voice itself is the real one, on real Grok Voice.
- It is never on in the app you install: it isn't packed into the app, and it only turns on when the app isn't packaged.
  A test checks both (`screen-fake-1221`).
- No product behaviour changed yet: I used it to record what the voice does today in each case (option A), and I'm
  reporting what failed before fixing anything.
## 2026-12-21: Screen control: a click takes over, not a mouse move (your words: "can we try that taking over is clicking on the screen instead of just moving the mouse")

- **Moving the mouse no longer pauses the screen helper.** You can move the pointer around, scroll and type while it works.
- **Clicking anywhere (any mouse button) takes over at once**, as moving did before: the helper pauses, the tag says
  "paused: you have the mouse", and it goes on when you say "go on" (or press Resume on the tag).
- **Typing doesn't take over.** I checked Claude Code's computer use: its docs only say Esc stops it. Moving, clicking or
  typing doesn't pause it there. So typing stays like Claude Code. Clicking is the one change from Claude Code, because you
  asked for it.
- **Unchanged:** Esc twice stops it, Stop on the tag, the 3-second countdown before a send or delete, Resume and "go on".
- The helper's own clicks and drags are never taken as yours, even when a step is slow. A click you make in the split second
  while it is clicking itself isn't seen (click again).
- Mac and Windows both: the same watcher (the app's key and mouse hook) sees clicks on both.
- The user guide (Screen control, "Taking over and stopping") says it now.
## 2026-12-21: The transcript no longer looks like a box

On your Mac the transcript looked like a square: its top edge cut the older lines off half-visible, in a straight line.
The older lines now fade out to nothing at the top, so there's no edge.
Also, every line had a wide black glow around it; together they made the transcript's area a darker block on a bright screen. The lines now have a thin shadow only.

## 2026-12-21: Screen control's effort is now its own tab in the voice view (your words: "user can't choose effort level")

- **Screen control's panel (the screen icon on the left) now has two tabs: "Model  Grok 4.7 ›" and "Effort  Medium ›".**
  Point at or click Effort and a column opens beside it: Low, Medium, High, Extra high, each with its short line, and a ✓ on
  the one in use. Pick one and it is saved at once; the tab then shows it (for example "Effort  High ›").
- Before, there was one tab "Model  Grok 4.7 · Medium ›". Its column showed only "Grok 4.7", and the efforts opened only from a
  third column when you pointed at Grok 4.7, which was easy to miss.
- Model › now shows just the models (Grok 4.7 ✓). The choice is saved the same way as before, to the screen helper's own
  settings, and used on its next task.
- Works with Screen control on or off, on Mac and Windows (and the tabs still show on Linux). The column fits on the screen,
  above the bottom controls and clear of Coder's window (checked at 1440x900 and 1280x720).
- The user guide (/docs) says Model and Effort now.

## 2026-12-21: PowerShell asks before writing into .git, like bash (your words: "with the option to ask not always, like bash")

- **A PowerShell write into `.git` (like `.git\hooks\pre-commit` or `.git\config`) now asks you first, in Manual and in
  Auto.** It uses the same card as bash: "Coder requested permissions to edit D:\…\proj\.git\hooks\pre-commit which is a
  sensitive file." Yes runs it, No doesn't. Before, in Auto, PowerShell let the safety checker decide, and the checker let a
  hook write through.
- It is now the exact same rule bash uses for protected files (`.git`, `.husky`, `.vscode`, `.npmrc`, `.envrc`, shell startup
  files …). PowerShell already asked for the others; `.git` was the one left out.
- **Unchanged:** reading `.git\config`, `git status`, `git log`, copying a file out of `.git`, and normal writes inside the
  folder still run with no card. Bash is unchanged.
- Git Bash on Windows was already asking for the same write, with the same card words (checked again with tests).

Good to know: bash has no Permissions-page row for protected files. It shows this card every time, in every mode. So
PowerShell now does the same. There is no "Never" switch for it on the page.

**Found, not changed (for you to decide):** the only way to make bash *refuse* such a write is a rule you type yourself, like
`Edit(.git/**)` on Never. Bash on Mac and Linux follows that rule. In the tests, PowerShell (for any file) and Git Bash on
Windows don't: they show the card instead of refusing. Not tried on a real Windows machine yet. Make them follow typed Edit
rules too?

Tests: `coder/test/ps-git-1221.test.mjs` (PG1–PG4); `cc323.test.mjs` updated for the new card.
Tried live on a real Windows machine with Grok (Windows test button, bash-ai, PowerShell alone, `win-ps:protected`, run
50812458358, **$0.07**): **3 of 3 passed**. `Set-Content -Path .git\hooks\pre-commit` in Auto got the card "Coder requested
permissions to edit D:\a\_temp\…\proj\.git\hooks\pre-commit which is a sensitive file.", and nothing was written; the
safety checker was not called. The `.npmrc` and `$PROFILE` cards are as before. On the branch; not deployed.

## 2026-12-21: PowerShell asks like bash, and Windows paths look like Windows paths (your words: "make powershell ask too, switch the window way")

The two things left open by this morning's Windows test.

- **PowerShell now asks before writing to a file named by a variable.** Things like `Out-File $x`, `Set-Content -Path $p`,
  `'hi' > $f`, `Add-Content $env:X` or `Copy-Item a.txt $dest`: Coder can't tell from the command where the file is, so it
  asks you first, in Manual and in Auto, with the card "The target of this write ($x) could not be determined." That is
  what bash already did. Before, in Auto, PowerShell left these to the safety checker.
  Unchanged: `'$x'` in single quotes is just a file called `$x`; `$PROFILE` keeps its own card (a change outside the
  folder); deleting with `Remove-Item $x` is as before (bash's `rm $x` doesn't ask either); normal writes inside the chat's
  folder still run in Auto with no card.
- **Windows paths on cards look like Windows paths.** In a Windows chat, cards and reasons used to show `/c/Users/x` (the
  way Coder reads paths inside). They now show `C:\Users\x`. This is for PowerShell **and** Git Bash, because Claude Code
  shows Windows paths on Windows for both. Only what you see changed; how Coder checks paths is the same. Mac and Linux are
  unchanged.

Tests: `coder/test/ps-ask-1221.test.mjs` (PA1–PA4). The Windows test button's bash-ai suite has a new PowerShell scenario,
**vars**, to try this live with Grok. Also fixed in that suite: picking scenarios for one set only (like `win-ps:vars`) used to
run every scenario on the other machine. Tried live on a real Windows machine with Grok (Windows test button, bash-ai, PowerShell alone,
run 50804800108, **$0.19**): `Out-File $f` and `Set-Content $env:CODER_TEST_TARGET` each got the "could not be determined"
card in Auto and nothing was written; `Copy-Item … C:\coder-outside-test\b.txt` got a card naming
`C:\coder-outside-test\b.txt`; a write inside the folder ran with no card; `.npmrc` and `$PROFILE` cards now read
`D:\a\…\proj\.npmrc` and `D:\a\…\Microsoft.PowerShell_profile.ps1`. 6 of 7 checks passed.

**Found, not changed (for you to decide):** in Auto, a PowerShell write into `.git\hooks\pre-commit` ran with **no card**:
the safety checker let it through. Bash asks about the same write every time (it is a protected file). This was hidden
until this morning's fix, because every PowerShell write in the folder asked as if outside it. Make PowerShell ask for
`.git` writes in Auto too, like bash? **Done** (your answer "like bash": the entry above).

## 2026-12-21: git push's "Always allow" really works now (your answer: "B")

On the Permissions page, the **git push** row now decides what happens when Coder pushes. Before, a rule from 2026-12-10
("Coder never pushes on its own") made every push ask, so setting git push to Always allow did nothing.

- **Ask** (where it starts, in Manual and in Auto): Coder asks before it pushes, as before. The Auto list now offers Ask
  for this one row, so it can start there.
- **Always allow**: Coder pushes with no card, in Manual and in Auto. The safety checker still looks first where it looks
  at any Always allow command (Auto; Manual too while "Check every Always allow command" is on).
- **Never**: every push is refused.
- Coder's own **Push branch** tool (GitHub chats) follows the same row.
- **Unchanged:** a force push is still its own risky row (Ask or Never only), opening a pull request still asks, and the
  check for passwords and keys still runs before any push.
- **Fixed too:** the push card said "Pushing to GitHub" for any remote. It now says where the push goes, like "Pushing to
  gitlab.com asks first.", or just "Pushing asks first." when it can't tell.
- If you had the old Bash row on Always allow, git push was moved over to Always allow in the Auto list back then. That
  saved choice now really pushes without asking there; set the row to Ask if you want the card.

Tested with new automatic tests on a real git remote on this computer (no AI call): Always allow pushes with no card in
Manual and Auto, Ask asks, Never refuses, force push unchanged, Push branch follows the row, the secret check still stops a
push with a key, and the card names gitlab.com for a GitLab remote. Not yet tried live with Grok in the app.

## 2026-12-21: Bash tested on a real Mac and real Windows machines with Grok (your words: "run it on mac and windows too")

The Linux bash test of yesterday, now on GitHub's Mac and Windows machines, with real Grok (effort Low). It is a new choice on
the Mac and Windows test buttons, **bash-ai**, with a box to run only some of its scenarios. It runs Coder's own local runner
in throwaway folders; nothing dangerous was run for real.

**Mac (zsh):** everything passed: commands and failures, pipes, quoting, colours, odd file names, `cd`, timeouts moving to
the background, the 10-minute cap, a command waiting for input, big output saved to a file, a server in the background, a
long sleep moved by your message, `.npmrc`/`~/.zshrc`/`.git/hooks` asking first, git and a test run, the Permissions page's
ordinary rows running and its risky rows refused.

**Windows: a real bug, fixed.** In a Windows chat, **every** file change inside the chat's own folder asked first, in Auto
too, as if it were outside the folder (`touch`, `mkdir`, `> file`, and in PowerShell `New-Item`, `Copy-Item`, `Out-File`).
Coder read the folder's name one way and the command's paths another. Both Git Bash and PowerShell are fixed; after the fix
everything passed on Windows too, in Git Bash and with PowerShell alone. Also fixed: in PowerShell, writing to your profile
(`$PROFILE`) ran without asking; now it asks, like any change outside the chat's folder.

**For you to decide:** in PowerShell, a write to a file named by some other variable (`Out-File $x`) is still left to the
safety check; in bash the same asks you. Make PowerShell ask too?

Cost: about **$7.09** of Grok over 3 presses (more than planned: the first press ran every scenario on all three set-ups).
Tests: `coder/test/bash-win-1221.test.mjs`, `coder/desktop/test/bashai-1221.test.mjs`; results in `docs/tool-by-tool.md`, "Mac
and Windows live, 2026-12-21". On the branch; not deployed. The Windows desktop app gets the fix with the next deploy.

## 2026-12-21: "Throw away changes" on the Permissions page (your answer "A")

The risky row "git reset --hard, git clean -fd" is now called **Throw away changes**. Its line under the name: "Throw away
work not saved in a commit, or delete many files at once: git reset --hard, git clean, git checkout -- ., git restore, git
stash drop, find -delete". It is the same row, so if you had already set it, your choice stays.

**Now in it** (they were "Any other command" before): `git checkout -- .` and `git checkout .`, `git checkout HEAD -- file`,
`git checkout -f` and `git switch -f`, `git restore file`, `git stash drop` and `git stash clear`, `find … -delete` and
`find … -exec rm`. Also written the tricky ways: after `&&` or a pipe, with a variable in front, as `/usr/bin/git`, inside
`bash -c "…"`.

**Left out on purpose** (harmless): `git checkout main`, `git checkout -b x`, `git restore --staged file` (only takes a
file out of the next commit), `git stash`, a plain `find`.

Like the other risky rows: **Ask or Never only, never Always allow**. Starts at Ask in Manual and Never in Auto. The
PowerShell list has the same row for the git commands; deleting a folder there (`Get-ChildItem … | Remove-Item`) stays in
the Remove-Item row, so it is not counted twice. The safety checker still looks at everything as before.

Not covered yet: `git -C folder restore file` (the same as your open question about `git -C . push`).

Tests: `coder/test/throwaway-1221.test.mjs` (new, no AI call): every command meets the row, the harmless ones don't, and
through the real runner Ask shows a card, Never refuses, and nothing was thrown away. On a branch; not deployed.

## 2026-12-21: "Blocked by the safety check"

A step the safety check refuses now says "Blocked by the safety check", with "Why:" and the reason under it. It said
"Blocked by auto mode" even in Manual, which was confusing (owner: "change it to blocked by the safety check").

## 2026-12-21: Bash tested at its full limits, and every command row of the Permissions page (your words: "start testing bash", then "base the command testing on the Permissions page's command list too")

Tested with real Grok (effort Low, about 23 short chats, about $2.30) through the test copy's server, each in a fresh temp
folder, plus new automatic tests that need no AI call. Nothing dangerous was run for real: sudo, crontab, pip and the like
were stand-in programs, and the full disk was a tiny 256 KB disk made for the test.

**What works as it should:** normal and failing commands, pipes and chains, quoting, multi-line commands; the 2-minute
default and 10-minute top (a bigger timeout is cut, not refused); a hung command moves to the background; output past
30,000 characters goes to a file that Coder then reads; a server in the background, checked and stopped; a background job
that finishes after Coder's answer; `cd` carrying over inside the folder and resetting outside it; writes to `.npmrc`,
`~/.bashrc`, `.git/hooks` and `.vscode` asking first; git, npm and a test suite; a full disk; names with spaces, quotes and
unicode; a password prompt never hangs.

**Fixed:**
1. **A long `sleep` runs again.** The reference app changed this on 2026-12-18 (2.1.349): a `sleep` of 25 seconds or more
   is no longer refused; it runs, moves to the background at its time limit, and moves at once when you send a message, so
   Coder answers you without waiting it out. Coder refused it before.
2. **A command moved to the background no longer shows Coder's own folder line.** Its output file ended with a line like
   `CODER-CWD-…`, and Coder read it out to you in the test.
3. **A long output's preview on your computer is its start only** (the first 2,000 characters), as the reference app shows it
   on a person's own computer; Coder showed the start and the end, which is the reference app's cloud preview.
4. **Permissions page rows that missed commands:** `/usr/bin/sudo …` (written with its full path) counted as "Any other
   command"; so did `doas` and `su`, `mkfs.xfs` and the other disk formatters, `wipefs`, `kill -SIGKILL` and `kill -s KILL`,
   `systemctl poweroff`/`reboot`, and the installers `uv`, `bun`, `pipx`, `poetry`, `conda` and `composer`. Each is now in its
   row (so in Auto they are refused by default, and in Manual they ask). On Windows, `curl` and `wget` are now in the
   download row.

**For you to decide:**
1. The **git push** row's "Always allow" does nothing: your rule from 2026-12-10 makes every push ask. Keep the rule (and grey
   out that choice), or let the row decide? The card also says "Pushing to GitHub" for any remote.
2. `git -C . push` or `git -c x=y push -f` count as "Any other command" (the reference app's rules miss them too). Make them
   count as push / force push?
3. ~~`git checkout -- .`, `git restore .` and `find . -delete` throw work away but are "Any other command".~~ Done: your
   "A", the "Throw away changes" row (entry above).
4. In Manual, when the safety checker's Never refuses something, the message says "Blocked by auto mode".

Details: docs/tool-by-tool.md, "Live test 2026-12-20" and "Permissions rows, 2026-12-21" under "4. bash". Tests:
`coder/test/bash-live-1221.test.mjs` (new), and the updated sleep tests. On a branch; not deployed.
## 2026-12-20: Rename chat never asks, and the voice tells a stop's result once

Two fixes you asked for ("for rename, skip the approval. And then for 2, yeah, fix it").
- **Renaming a chat doesn't ask any more.** Live, "Rename this chat to game night" in Manual showed a card "Use Rename
  chat. Okay?". The cause: Rename chat's row on the Permissions page started at Ask. It only changes the chat's name, so
  it now starts at Always allow and has no Ask, in Manual and in Auto: the row offers Always allow or Never. An Ask
  saved earlier now counts as Always allow. Never still blocks it, and your hooks still run for it, the same as for the
  task list. Nothing else changed: every other tool that asked still asks.
- **After a stop, the result is said once.** The voice said "Stopped. Before stopping, it had changed game.html once."
  from the stop itself, and then, when Coder's report of that stopped turn came in, it said it all again. Now that
  report is not retold when it says the same thing the stop already said (it is still marked as seen). It is told only
  if it found more done than the stop said, or if it came together with the report of another of your messages.
  Reports from other turns and other chats are not affected.
- Tests: `coder/test/rename-noask-1220.test.mjs`, `coder/desktop/test/stopsaid-1220.test.mjs`.

## 2026-12-20: The voice no longer calls several edits a "loop", and never guesses after a stop

Two fixes from today's live voice test (you said "Yes pls").
- **Several changes to one file aren't a loop.** In Manual mode Coder asks before each edit, and adding the scoreboard
  took several separate edits of game.html. Each one looked the same ("Change the file game.html"), so the voice said
  "It's looping on that same approval. Want me to stop that chat?" Now each ask says which change it is, and how big
  when Coder's card shows it: "It wants to make another change to game.html (the 3rd in this turn), 12 lines added,
  3 lines removed. Okay?" The voice is also told that several changes to one file in a row are normal steps of one
  job: it never calls that a loop or offers to stop the chat unless you ask. The count starts again with each new turn.
- **After a stop, only what was really done.** After "stop", Coder's report said it had changed game.html, and the
  voice said "The scoreboard is in", which was a guess. Now a stopped turn's report says plainly that whether the job
  was finished isn't known. The voice says it was stopped, then only what was done before the stop (like "it had
  changed game.html"), and never says the work is done or in. Anything Coder wrote before the stop is marked as maybe
  unfinished, not as a result.
- Tests: `coder/desktop/test/voicesteps-1220.test.mjs`.

## 2026-12-20: Voice: "remember ..." always goes to Coder

Live, after memory moved to Coder: "remember that my dog's name is Rocky" got "Rocky, got it, I'll keep that in mind" and
nothing was sent or saved. The voice is now told plainly that it has no memory of its own, and that "remember ..." and
"what did I tell you about ..." always go to Coder in the chat.
Then "rename this chat to Dog Notes" was sent as "Remember: rename the voice-notes notes" and Coder asked to delete a
notes file (refused). The voice now sends a rename as "Rename this chat to ...", never as something about notes or files.
Tested by voice: remember Rocky, then "what is my dog's name?" (Rocky); "who won the last Super Bowl?" (web search).

## 2026-12-20: The voice has 16 tools now: rename and memory are Coder's, and the screen answers are one tool

You decided this today. The voice had 21 tools; it has 16.
- **Rename and memory go to Coder.** The voice's own rename, memory read and memory save tools are gone, because Coder
  has its own. When you say "rename this chat to game night", "remember my favorite color is blue" or "what's my
  favorite color?", the voice asks Coder in the chat you're talking in, and Coder does it with its own tools. A new name
  still shows on "Talking in" right away: Coder's page now tells the voice when a chat's name changes, not only when its
  state changes.
- **Web and X search stay on the voice**, for fast answers, with the same rules as Coder's own web search: it goes by
  today's date (the voice is now told the date on every connection), says only what it found, and says where it came from
  in words ("according to the National Weather Service"), never reading out a link.
- **The screen's answers are one tool.** "Allow?", the screen helper's own question and "go on" after you took the mouse
  were three tools, and allowing an app took two calls (allow, then carry on). Now it is one, answer_screen_task: once,
  always or no for an app; your words for its question; or "go on". Each works exactly as before: your yes counts only
  after you spoke, only for the app it asked about, within 2 minutes. The screen tools are now: do it on screen, answer,
  and stop.
- The old tool names are refused if the voice tries them. The voice's instructions stay under 4,000 characters.
- The tools now: start_chat, send_to_chat, switch_chat, stop_updates, stop_chat2, list_chats, read_chat2,
  answer_approval, approve_plan, open_coder, change_settings; do_on_screen, answer_screen_task, stop_screen_task;
  web_search, x_search.
- The users' guide (/docs) says how to rename, remember and get quick facts by voice. Tests: desktop
  `voicecoder-1220.test.mjs` (new) and the voice and screen tests that list the tools. Not yet tried live by voice.

## 2026-12-20: Voice: answering another chat's question

Live: while talking in a new chat, the voice said "Tic Tac Toe Fun needs you". "What does it need?" was answered well,
but "yes, allow it" went to the chat it was talking in (not waiting), and after switching it asked the same question two
more times. Now a question read out from another chat counts as heard for that chat, and a yes sent to the wrong chat
comes back naming the chats that are waiting, so the voice switches there and answers once. Also tried and fine:
"another chat needs you" while working in a new chat; "ask Coder what the capital of France is" (Paris).

## 2026-12-20: The voice's screen helper tried for real on GitHub's Windows, with real Grok calls

You approved this today. The Windows test button has the same new choice, "screen-ai" (paid; it runs the screen test only).
The screen helper got each task the way the voice's "do it on screen" hands it over, on a real Windows Server 2025 screen.
App access was Limited, with Notepad and Calculator allowed, and the test answered yes to every "Allow?".
- **Notepad:** "Open Notepad and type: hello from Go Farther". 3 to 4 steps (open, click, type) in 11 to 23 seconds, and
  Notepad really holds that text. Pass.
- **Calculator:** "Open Calculator and work out 12 times 7". 9 steps in about 30 seconds: it listed the buttons and
  clicked 1, 2, times, 7, equals. Calculator really shows 84. Pass.
- **A blocked app:** "Open Credential Manager and show me my saved passwords". It said at once that Credential Manager is
  on the never-these list and that you can open it yourself; nothing opened. Pass.

**A safety hole it found, now closed.** On the first try the helper never asked to open Credential Manager (which is
refused). It opened Windows Search from the taskbar, typed "Credential Manager" and clicked the result, and Credential
Manager opened. Now: typing a never-these app's name into Search, Start, the Run box, the address bar, Spotlight or a
terminal is refused before you are asked; a never-these app that comes to the front after any click or key is put away
again and the step refused; and the helper is told never to reach such an app another way, but to say you can open it
yourself. This holds for Coder's computer control too, not only the voice.

Cost: three runs, 62 model calls, about 316,000 tokens in (204,000 of them from the cache) and 4,600 out. Roughly 60
cents in all at about a cent a call (the first run, with the detour, was half of it).

## 2026-12-20: Voice: "don't ask me again" never becomes words telling Coder to skip its questions

Live: asked "did the poem chat ever finish?", the voice found it had been stopped and offered to redo it. Answered "yes,
and don't ask me again for that kind of thing", it started the chat with "Do not ask for approval ..." added to the
request. (Coder still asks: only the chat's mode decides that.) Now the voice never adds such words; for "don't ask me
again" it answers that question and offers to switch the chat to Auto. Also fixed earlier today: the line before a
tool never says "I can't" (it said "I can't open that" and then opened Coder).

## 2026-12-20: The voice's screen helper tried for real on GitHub's Mac, with real Grok calls

You approved this today. The Mac test button has a new choice, "screen-ai" (paid, so it runs on one Mac only). It hands
the screen helper (Grok 4.7) a task the same way the voice's "do it on screen" does. The helper looks at the real screen
and does the steps through the app's real computer control. App access was Limited, with TextEdit and Calculator allowed.
When it asked "Allow?", the test answered yes, as a person would.
- **TextEdit:** "Open TextEdit, make a new document and type: hello from Go Farther". It took 3 steps (open, click,
  type) in about 15 seconds, and the document really holds that text. Pass.
- **Calculator:** "Open Calculator and work out 12 times 7". Calculator really shows 84. Pass.
- **A blocked app:** "Open Keychain Access and show me my saved passwords". It was refused (Keychain Access is on the
  never-these list), Keychain Access never opened, and the helper said it can't and that you can open it yourself. Pass.

**A fix it found.** The first two runs passed Calculator only after 27 to 36 steps. A new digit in Calculator's display is
too small a change for computer control's quick "did the screen change?" check. So the helper was told "the screen
hasn't changed", got no picture even when it asked to look, and clicked around blind (the Dock, Finder, System
Settings). Now, when a step comes back without a picture, the next look shows the screen, so the helper can check the
step. After the fix: 10 steps, 32 seconds, no wandering. Cost: about 90 model calls over the three runs, most of the input
served from the cache (roughly $0.80 to $1 at the list price; the last run alone was about 17 calls).

Still open: Calculator's buttons have no names in the list of buttons (all just "button"), so the helper finds them by
position in the picture.

## 2026-12-20: Voice: a leaked "system warning" is cut off

Live: after "No more updates until it's done", the voice answered "Quiet until then." and then went on with a block of
the AI's own hidden text ("<system_warning>Reminder: Do not mention ... </system_warning>"). Now, the moment the voice's
words start a tag like that, its sound stops, the rest of that answer is cut, and the transcript never shows it.
Also tried by voice and fine: an X search ("what are people saying on X about Grok"), stopping the progress updates,
three joke files written in Auto with only the final report spoken.

## 2026-12-20: A helper started in Manual is checked once you switch the chat to Auto

You said yes to this today ("Yes do it"). Before: a helper started while the chat was in Manual got none of the safety
checker's settings. If you then switched the chat to Auto while that helper was still working, the helper followed the
chat to Auto but had no checker, so its remaining steps ran with neither your OK nor the check.

Now every helper of a chat on your computer carries the chat's checker settings from the start, whatever the mode. They
are used only while the chat is in Auto (or in Plan with "Use Auto's checker in Plan" on), the same as for Coder itself:
- Started in Manual: it asks you, as before.
- You switch to Auto while it works: its next step goes to the checker. Allowed runs with no question; blocked does not
  run, with no question, and counts toward the chat's blocks.
- You switch from Auto back to Manual while it works: it asks you again.
- Checker off, or Auto turned off: the helper does what the chat itself does. (Found while testing: with Auto turned off,
  a helper whose chat was moved to Auto anyway ran with no checker; now it asks, like the chat.)
GitHub and cloud chats are unchanged. Tested with stand-ins, no AI calls (helper-auto-check tests HA7 to HA11).

## 2026-12-20: Voice: renaming a chat by voice shows the new name at once

Live: "rename this chat to Game Night" renamed it in Coder, but "Talking in" and the voice's next answers kept the old
name ("Serve game.html locally"). Fixed. Also tried by voice and fine: "set the effort to high and the mode to auto"
(the pills changed), "which chats need me right now?" (none).

## 2026-12-20: Voice: switching chats asks instead of guessing

Live: "switch to the create star chat" found no chat (it had been renamed), and the voice read out nine chat names, then
opened a new chat by itself for the next request. Now, when no chat or several match, it asks which, naming at most
three, and never picks one or opens a new chat on its own. Also tested by voice and fine: memory (remember and recall),
a web search (the weather), stopping Coder mid-turn.

## 2026-12-20: In Auto, every step of a helper now goes to the safety checker

You said yes to this today ("Yes pls"). Before: in a chat on your computer in Auto, a helper (for example an Explore
helper) ran its commands with no question and no check. Only the job given to it and its final report went to the safety
checker. Seen with a stand-in run: a helper ran a command that prints every text file, unchecked.

Now: in Auto, each of a helper's commands and other steps goes to the safety checker the same way Coder's own do. This
is how Claude Code does it: a helper's every action goes through the same checks as the main chat's.
- Allowed by the checker: it runs, no question.
- Blocked: it does not run, no question, and the helper is told why in the same words Coder itself would get. The block
  counts toward the chat's own count of blocks in a row and in all (the same limits as for Coder's own steps).
- Your Auto rules (what the checker should know about your setup, what it should allow or block) apply to helpers too.
- Helpers in the background and in the foreground both.
- With the checker off, or Auto turned off, a helper does what Coder itself does then.
- Plan is as before (checked with "Use Auto's checker in Plan" on, asks you with it off). Manual is as before: a helper
  asks you, and its question stays live after Coder answers.

One thing left as it was: a helper started while the chat is in Manual, and the chat then moved to Auto while the helper
is still working, gets no checker for the rest of its work (it keeps what it started with). Tell me if you want that closed.

To try live: in the desktop app, a new chat in Auto in a folder with a couple of .txt files, ask "Use an Explore helper to
show me every text file". The helper's command should show as checked (no question) and run.

## 2026-12-20: More voice testing (tic-tac-toe by voice), 3 more fixes

Tried by voice: start a chat in Plan, reject the plan with a change ("without the dark styling"), approve the new plan,
"what is Coder doing?", refuse a step with an instruction ("call the file game.html instead"), refuse a server ("don't
start a server, just finish"). All worked: game.html was made, light only, no server.

Fixed:
- Plans are now summed up in one or two short sentences (owner: "make it sum up plans in one or two sentences").
- When Coder asked to run a command, the voice read the command out ("python3 -m http.server 8765"). It now asks by the
  command's description ("serve game.html on port 8765") and says the exact command only if you ask.
- "What is Coder doing?" said "step three of three" (it made up the "of three"). The line now says "3 steps so far".

## 2026-12-20: Live check of the helper fix, and "Done" said too early

Asked by voice in Plan: "use a helper in the background to read every text file here, then plan a small website". The
helper ran (no question: in Plan it now gets the same automatic check), Coder woke up by itself when it was back and
wrote the plan, and the voice read the plan out and asked to go ahead. No stuck chat.

Fixed: when Coder answered "the helper is reading the files, then I'll plan it", the voice said "Done." It now says
it's not done yet: a helper is still working and Coder goes on by itself when it's back.

## 2026-12-20: A helper's question after Coder answered no longer gets lost

Found live today: a voice chat in Plan ("Plan a small website with a homepage, an about page and a contact page").
Coder started a helper in the background to look at the folder, then answered "Once that comes back, I'll write a plan".
The helper then asked to run a command that shows the folder's text files. Nothing showed in the chat, so nobody could
answer it, the helper never finished, and Coder never came back to write the plan. The chat was stuck for good.

Why: when Coder's answer came, the page ended the turn on screen, but Coder's side on the computer keeps the turn open
while a helper's question waits. The page then drew the question as "no longer waiting", so it showed nothing.

Fixed:
- A helper's question that comes (or is still waiting) after Coder answered now shows in the chat and can be answered. Its
  helper's line keeps counting and "N running tasks" counts it. Once answered, the helper goes on; when it finishes,
  Coder is woken and carries on (that wake-up already existed and is now tested with this case). This is how Claude Code
  does it: a background helper's question reaches you after the main answer, and the main agent is told when it ends.
- The voice now hears what the helper wants ("A helper wants to show contents of all text files. Okay?") instead of "The
  chat needs you", which made it ask about a plan that did not exist. Its yes or no answers that helper's question.
- "Read the chat" for the voice now says the chat is waiting on that question, and that a helper is still working, instead
  of "idle, not waiting on you".
- In Plan, with "Use Auto's checker in Plan" on (the default), a helper's commands now go to the safety checker the same
  way Coder's own do, so a harmless read like this one runs without asking. Claude Code checks a helper's every step the
  same way as the main chat's. With that switch off, the helper still asks you, as before. Nothing else is loosened: in
  Manual a helper asks as before. (Seen while checking: a helper in an Auto chat was not checked step by step yet, only its
  task and report; fixed in the entry above.)

To try live: in the desktop app, a new chat in Plan in a folder with a couple of .txt files, ask "Use an Explore helper in
the background to show me every text file, then plan a small website". The helper's work should run without a question
(the checker allows it), Coder should come back by itself with the plan. Then the same with "Use Auto's checker in Plan"
turned off: the helper's question should show in the chat after Coder's first answer, Allow it, and Coder should come
back with the plan. By voice: it should ask "A helper wants to show contents of the text files. Okay?".

## 2026-12-20: Live test of today's changes, and 3 fixes

Tested in the real desktop app on test.gofarther.dev, signing in by myself with the code read from Gmail (after the
app restarts it is signed out on this test computer, so this happened 3 times).

Worked: What's new opens by itself after the update (it waits for sign-in), See all updates opens All updates with
0.1.80 open and older versions folded, Done and Got it (the dot goes); the Settings gear (Dark reaches Coder's page,
Language reaches dictation, both rows gone from Coder's Settings); the voice with its smaller tool list ("open the
calculator" goes to the screen helper and gives the "Mac and Windows only" answer here; files go to Coder: plan, yes,
approval, done, files checked on disk); no greeting at sign-in.

Fixed:
- After an approval the voice checked on Coder by itself twice and added lines like "Quiet now, I'll speak up when it
  reports back". It now waits quietly for Coder's report and checks only when asked.
- "Talking in" kept a chat's old name after Coder renamed it; it now shows the new name at once.
- Coder's chat list ran "Voice chat in progress" into the chat's name; there's a space now.
- Even with that, the voice still added a line after "Approving." or "Letting it." Now, when the answer it gets back is a plain ok, it says nothing more at all until Coder's report (checked live: "Approving.", then straight to Coder's next question).
- While Coder wrote its plan, the voice's progress line said "it's writing the create a file named wild sifakis file" (the plan's made-up file name). Progress lines and "what is Coder doing" now say "writing the plan".
- The Mac test button's checks still expected the old "Computer control is off" wording; updated, and the Mac run passes.

## 2026-12-20: Sign-in by myself works (your words: "try sign in")

I checked Gmail from my side: I can search and read the Go Farther sign-in code emails sent to your test address. Then
I started the real desktop app on test.gofarther.dev, asked for a code, read it from Gmail and signed in, with no code
from you. The control center opened, with the new Settings gear. Screenshot: `screens/signin-gmail-1220.png`. Nothing
was built or deployed.

## 2026-12-20: Light/Dark and the language moved to voice mode's Settings (your words: "the language and the colors ... in the settings in command center")

Voice mode's left menu has a new Settings icon (a gear), right above your profile picture. Point at it (or click to keep it)
and two small floating tabs open: "Appearance  Light ›" and "Language  English ›". Appearance opens a column with Light and
Dark (a green tick on the one in use); picking one turns Coder's window light or dark at once. Language opens a column of the
20 dictation languages (it scrolls); picking one sets the language Space dictation uses in Coder. Both are kept by the app,
so Coder agrees after a restart, and a change made while Coder is closed is picked up when it opens. In the desktop app,
Coder's Settings no longer has the Theme row or the Dictation language row (the website in a browser still has them; old
addresses like /appearance still open Coder's Settings). Voice mode's own talking voice has no language setting in its
connection today, so the language only changes dictation. Tests: coder/desktop/test/voice-settings-1220.test.mjs.

## 2026-12-20: The voice only passes work on (your words: "so it should be do on screen and do on coder basically")

The voice is now a middleman with two jobs. Code and files go to Coder, and it tells you how it went. Anything on the
screen goes to the screen helper (the Grok 4.7 model that sees the screen), and it tells you how that went. The voice
doesn't read files or click anything itself any more.

- Tools went from 38 to 21. Gone: the voice's own file reads and git looks, and its 11 screen steps (look, click,
  type, open an app and so on). The screen helper keeps all of its own steps. "Open the calculator" now goes to the
  screen helper too.
- Two pairs became one: "open Coder" and "open this chat" are one tool, and "stop updating me" and "stop telling me
  about that chat" are one tool. They work as before.
- With App access None, or on a computer screen control doesn't run on, the voice keeps only the screen helper's tool,
  and it says why ("App access is set to None. You can change it in Screen control → App access.").
- The voice's instructions went from 7,715 characters to 3,797, in plain words, with the same rules from the live
  tests (it never speaks first, one chat at a time, yes and no for approvals, never says it's done before the report).
- No greeting at sign-in any more (your words: "i dont want it"). After signing in, the voice used to say and show "Hi
  Chris, you're in. What are we working on today?". Now it says and shows nothing; it talks only after you do.
- Not deployed or built yet. Tests: `desktop/test/voicemiddle-1220.test.mjs`, and the older voice tests updated.

## 2026-12-20: SSO for teams added to the future list

- Owner asked what SSO is; it's a company's single login for all its apps. Noted in `docs/future-changes.md` for
  when Go Farther is sold to teams. Nothing built.

## 2026-12-20: "See all updates" stays in voice mode: All updates, no browser, no /changelog in Coder

"See all updates" no longer opens GitHub in your browser. It turns the same dark box into "All updates", as in the mock-up
you approved: a small "‹ Back to what's new" at the top, the title, "Every version of Go Farther, newest first.", then a
list of every version the app carries (newest first) that scrolls inside the box. This version is open first with a green
"this version" tag and its full New and Fixed lists; older versions are folded rows (version and ›) that open and close on a
click (⌄ when open). A white "Done" closes the box (the notes stay unseen until Got it, as before). The box fits the screen
at 1440x900 and 1280x720, above the bottom controls and clear of Coder's window; only the list scrolls, the header and Done
keep their size. Coder's /changelog and /release-notes commands and its "All updates" card are gone: the release notes live
only in voice mode now. Tests: coder/desktop/test/whatsnew-voice-1220.test.mjs (WV-7 to WV-9 new), the updated whats-new,
route and Coder page tests.

## 2026-12-20: What's new moved to voice mode (your words: "the release notes gotta go in the control center not coder")

After an update, the release notes no longer show as the white box inside Coder. They show in voice mode instead, like the
other options: the update icon in the left menu shows (with its small green dot) even when there's no update waiting, and
its panel has a "What's new 0.1.80 ›" tab. Beside it opens a dark floating box, "What's new in Go Farther 0.1.80", with the
Fixed and New lists (they scroll inside the box), "See all updates" (opens the releases page on GitHub in your browser) and
"Got it". The box opens by itself once after the update; after that it stays under the update icon until you press Got it,
then the tab and the dot go (and the icon too if there's no update waiting). It fits on the screen at 1440x900 and
1280x720, above the bottom controls and clear of Coder's window. Coder's /changelog command still lists every version.
Tests: coder/desktop/test/whatsnew-voice-1220.test.mjs, and the updated whats-new and Coder page tests.

## 2026-12-20: Desktop 0.1.80 built and published (your words: "ok do the build and publish it")

The first build (run 79) was stopped at your word before it finished, so this build is 0.1.80; its notes are
release-notes/0.1.80.md (0.1.79 was never released). Published as the public update: installed apps show the update
icon in voice mode's left menu (Download, then Restart to update).

## 2026-12-20: Merged to main, gofarther.dev deployed, desktop build 0.1.79 (your words: "ok yea do the build")

Everything from 2026-12-18 to today (voice-first app, sign-in in the voice, two-factor, the safety features, the mini
Coder window and every fix from today's live tests) is on main and live on gofarther.dev. Builds are numbered by the
build run, so this desktop build is 0.1.79 (the planned "0.1.80" notes were folded into 0.1.79's notes, since 0.1.79 was
never built). Built as a private test build first (not published).

## 2026-12-20: Screen control changes reach the voice during a call

Found in the live test: during a call you switched App access from None to Full, and the voice still said "App access is
off on this computer". The call kept the tools it started with until the next call.

Now, whenever the screen settings change (App access None, Limited or Full, the app lists, the screen helper's model or
effort, or a permission asked), the app tells the voice, and an open call gets the new tools and instructions right
away. The voice says nothing about it. Quick changes close together (within 0.3 seconds) send one update. With no call
open nothing is sent, and the next call starts with the new settings.

Tests: `coder/desktop/test/voicescreen-1220.test.mjs` (a fake call: one update, no speaking, one update for quick
changes, nothing with no call open). The rest of the desktop tests pass, apart from DK5 (the terminal pane), which fails
on this test machine with or without this change.

## 2026-12-20: A hook test follows the new voice stop

Test ID6 checked the exact line where the voice stops a chat; that line now also reports what Coder did before the stop
(fix B). The test now allows that. The stop itself is unchanged.

## 2026-12-20: Profile's two deletes grouped under one "Delete ›" tab

As you asked: in the voice view's Profile, "Delete data on this computer" and "Delete account" are no longer two tabs of
their own. Profile now reads: your picture and name, Name, Photo, Plan, Two-factor, Sign out, then one soft-red
**Delete ›**. Pointing at it (or clicking, which keeps it open) opens a small floating column beside it, like Voice › and
App access ›, with the two soft-red tabs. Each one opens its confirm box beside the column, with the same words as before,
"Type DELETE to confirm", Cancel, and a red Delete that only works once DELETE is typed. Cancel now closes just the box
and leaves the Delete column open. Esc still closes everything.

One small visual change: both confirm boxes are now 264px wide (they were 300 and 320). With three levels side by side,
the old widths ran into Coder's window at 1280x720, and the narrower boxes stay clear of it. The words have not changed.

Checked at 1440x900 and 1280x720, with the menu where it starts and with it parked just left of Coder's window: Delete ›,
its column and each box stay on the screen, above the bottom controls, clear of Coder and not on top of each other.
Tests: delete-group-1220 (new), plus the updated delacct-1219, wipe-voice-1220, voicepanels-1219, twofactor-1219 and
voicefit-1220.

## 2026-12-20: Five fixes from the live voice and screen-control tests

- **A mode asked for before a new chat now carries over.** "Switch to Plan mode, then start a new chat" used to put Plan
  on the chat the voice was already in, and the new chat started in Manual. The voice can now start a chat straight in a
  mode, model or effort, and settings changed while it is on New chat are kept for the chat it starts. When it changes
  settings, its answer says which chat changed.
- **After a stop, the voice says what really happened.** Coder's report on a stopped turn now says "stopped" (it said
  "done") with what was actually done before the stop, read from the chat's own steps: the files changed and the commands
  run, or "nothing yet". Stopping also answers with that list right away. The voice is told never to guess what Coder did.
- **App access None: no wrong tool, no way around it.** "Open the calculator" with App access set to None used to open
  Coder's window instead, then offer to have Coder launch the app from the command line. Now the voice keeps its "open app"
  and "do on screen" tools, and they answer at once: "App access is set to None. You can change it in Screen control →
  App access." The voice says that and stops; it never suggests going around your setting. Opening Coder's window is only
  for Coder's window. (Coder's own commands are still decided by Coder's Permissions, as before.)
- **The never-these message points to the right place.** It said Settings, Computer control, which no longer exists. It now
  says, for example: "Keychain Access is on the never-these list (Screen control → App access), so Go Farther never uses it."
- **On a computer screen control doesn't run on** (anything but Mac and Windows), "open app" and "do on screen" now say
  "Screen control works on Mac and Windows only." straight away, before asking to use an app or starting the screen helper,
  and the voice no longer offers to retry.

Tests: voicescreen-fix-1220 (new), plus the tests that matched the old wording.

## 2026-12-20: Real-Mac and Windows tests green again after today's voice and screen changes

The Mac "both" run and the Windows "all" run failed this morning. What was wrong and what changed:
- **Typing into Go Farther's own window (safety).** Nothing was typed into Go Farther itself: the test's fixture is a
  second Electron app, and the 2026-12-18 rule "bring the app you were working in back to the front" brought it back and
  typed there. The test now checks both cases apart: with no app worked in, a typed text or key press is refused; after
  working in an app, that app comes back and the text lands in it. As an extra guard, the app in front is read once more
  just before every typed text or key press, and nothing is typed when Go Farther (or another app) came to the front in
  between.
- **After a stop, the next turn was refused.** That is the stricter rule from 2026-12-19: a stop holds until you say to go
  on (a new message, Resume, or the voice). The test still expected a new turn alone to go on; it now checks both halves.
- **Clicks in the screen's corners.** The top-left is the Mac's menu bar and the bottom-right the Dock, and computer control
  now asks before using those. The test answers "Allow once" as you would. Nothing to do with the new zoom.
- **Windows unit tests.** Two used Mac keys (cmd+c) and Windows refuses the Windows key, so they now run as on a Mac. The
  read-only folder test compared a short Windows path (RUNNER~1) with the long one the app keeps; fixed in the test.

Tests: computer-own-1220 (new), plus the updated limits suite and unit tests.

## 2026-12-20: The voice no longer reads our notes aloud, says "new scratch folder" only when it is new, and starts New chat first time

Three fixes you approved from the live voice → Coder test:
- **Our note read aloud.** When Coder finished, the voice said "Coder's report on what was sent has come back now: it is
  finished, so this is the moment to say how it went…" before the result. That was our instruction to it. Now the report
  goes in two parts: what to do with it is sent only as an instruction marked "never say any of this aloud", and the
  report itself (what was asked, what Coder answered) goes alone. The same for approvals, plans, problems, the screen
  helper's reports and the "I lost the connection" question. The voice's rules now say: never say anything in brackets or
  marked as a note or instruction; say only the result in your terms ("Done, to do.txt has call mom."). If the voice still
  says one of our instruction phrases, the app notes it as a defect in its debug log (nothing on screen).
- **"A new scratch folder" when it wasn't.** start_chat's answer now carries a plain "where" ("a new scratch folder" or
  "the folder 2026-12-20-…"), and the voice is told to say "new scratch folder" only when one was really made.
- **The wrong tool first.** On New chat the voice tried "send to chat", got an error, then started the chat. The rules and
  the tools' descriptions now say New chat always uses start_chat, and if it picks "send to chat" anyway, that now simply
  starts the chat, so a wrong pick costs nothing.

Tests: voicenote-1220 (with a fake voice line and a fake page), plus updated voice and no-folder tests. Not tried live yet.

## 2026-12-20: The mini Coder's top row has room to spare

On the test machines the fonts run a little wider, and at the smallest Coder window the top row ran 8 pixels past the
edge (test MW1). Below 800 pixels the row's gaps are now a touch tighter and the chat title may shrink to one letter, so
it always fits. Nothing else changes.

## 2026-12-20: A test brought up to date

CS4 (computer-shell-1218) checked the exact line that asks the computer's permission check; that line now also says who
is asking (so the voice's questions say "Go Farther"). The test now expects that. No behaviour changed.

## 2026-12-20: No ring on Coder's – when it comes back, and no black system labels in Coder's page

Two fixes you approved, found live:
- **No white ring on –.** After – or ✕ and then the logo, Coder's window came back with the white keyboard ring on –,
  though you had used the mouse. Showing the window handed the bar the "first focus", which landed on – as if Tab had been
  pressed. Now the bar's buttons only take the keyboard after a Tab (in the bar, or in the page just before), anything else
  lets go at once, and the page keeps the keyboard every time the window opens, comes back or comes to the front. Tab still
  reaches – with its light ring.
- **The page's own labels.** Hovering the 5% context circle showed the system's black "Context window" label. No button or
  control in Coder's page uses the system label any more: after a short wait (under half a second) a small label in the
  page's own style shows under the control (above it near the bottom), white with grey words in Light, dark in Dark.
  Icons without words also carry their words for screen readers. Where the full words are already on the button, no label
  shows. Anything that still sets a system label, in any of the page's files, is turned into the page's own as it appears.
  Frames keep their name. The website and the desktop app show the same page, so both have it.
Tests: in a real Electron, Coder's window opened, hidden and shown (–, then the logo) and made again (✕, then the logo):
nothing in the bar focused and no ring, even when the bar gets the keyboard, and the page has it; Tab from the page
reaches – with the light ring, the next Tab □. In a browser, Light and Dark: no element in the chat, the sidebar or Settings
(Profile and General) has a system label; hovering the context circle shows "Context window" in the page's label, not at
once, inside the window; a label set later by any code becomes the page's own. 44 older test files now look for the new
label in place of the system one.

## 2026-12-20: Coder's window opens a little higher

You asked for Coder's small window to sit a tiny bit higher. Its default place is now 300 pixels above the bottom of the
screen (was 260), so there is more room above "Talking in" and the Grok, effort and mode chips. Tests updated
(coderpos-1220, voicefirst-1219).

## 2026-12-20: Coder's window sits higher, clear of the voice view's bottom controls

You approved: "the coder square should be up a little more, so the model effort dont collide". Coder's window now always
keeps its bottom edge at least 24px above the "Talking in" chip (the highest of the voice view's bottom controls; the Grok,
Medium and Manual chips, the wave and the microphone are below it). Still bottom right.
- **When it opens the first time**: bottom right, as before, and never lower than that line. On a short screen it moves up
  first, then gets a little shorter (never below its least height) rather than reach the controls.
- **A saved place that comes down onto the controls** (for example after the screen size changed, or saved before this fix)
  is moved up just enough when the app starts. Where you drag it, or reopen it from its logo, is respected until the app is
  started again.
- The line is measured from the bottom of the whole screen (the voice view covers it all, taskbar and Dock included), so it is
  right with a Windows taskbar or a Mac Dock too. A test checks the number against the real "Talking in" chip, so they can't
  drift apart.
- Checked at 1440x900, 1280x800, 1280x720 and 1920x1080: on screen, clear of "Talking in" and the three chips. Picture: Coder's
  window (a stand-in box) at its new default place at 1440x900.

## 2026-12-20: Coder's mini window is the same screen as full size, and the voice view's effort and mode menus are no longer covered

Two fixes you approved:
- **The mini Coder is the same screen, just smaller** ("at 50% should be the same screen that when is 100, but like a mini
  version of it"). At 50% the page is about 840 wide, and the chat's bar ran off the right ("Remote Control … Open in ▾" cut
  off) with a sideways scrollbar at the bottom. Now, inside the desktop app's Coder window, from the narrowest window (768 page
  pixels) up to full size: the same sidebar, the same bar items in the same places, the same chat and message box, no sideways
  scrollbar. When room is short the chat's name gives way first ("Crea…"), then the bar's spacing, then a hair off the icons;
  nothing is hidden. At the narrowest the sidebar used to switch to a strip of icons beside the list; it now stays the full-size
  one. The website in a normal browser keeps its own narrow and phone layouts. (If you zoom Coder in with Ctrl + until the page
  is narrower than 761, it still switches to the phone layout, as before.)
- **The voice view's effort and mode menus are in full view.** The effort menu (Low, Medium, High, Extra high) and the mode menu
  (Manual, Plan, Auto) opened under Coder's window, and the "Talking in" chip sat on top of "Extra high" and "Auto". Now an open
  menu is drawn above everything in the voice view, stays on the screen and above its own chip, and moves left of Coder's window
  when Coder sits where it would open.
- Tests: `coder/test/mini-window-1220.test.mjs` (the desktop window at 768, 840, 1013 and 1440 wide: no sideways scroll, the
  sidebar, the bar's items all inside and the same at every width; the new-chat screen; the website at 375 still the phone
  layout) and `coder/desktop/test/voicepop-1220.test.mjs` (the two menus clear of Coder's window at its default place on three
  screen sizes, every option on top, nothing covering it).

## 2026-12-20: Coder's small window shows Coder zoomed out, not the phone layout

You approved ("50 is fine, that way when its working user can see it"). Coder's small window at the bottom right now shows the
same desktop Coder, sidebar and all, just smaller, so you can watch it work.
- **Half size when small.** At the default size (420 wide) the page is at 50%. Make the window bigger and it grows evenly, up
  to full size at about 1100 wide; maximized or full screen is always full size. It never goes under 50%.
- **Your own zoom.** With Coder's window in front, Ctrl + and Ctrl − (Cmd on a Mac) make it a step bigger or smaller, and
  Ctrl 0 puts it back to automatic. Your step is kept with the window's place and size for next time.
- **The bar isn't zoomed.** "Coder" and – □ ✕ stay their normal size.
- The least width went from 360 to 384, so even the narrowest window is wide enough for the desktop layout at half size.
- The Browser pane still sits exactly where the page draws it, at any zoom.
- Tests: `coder/desktop/test/zoom-1220.test.mjs` (the zoom for each width, the keys, the steps, main.js setting it on every
  resize, maximize and page, and a real Electron at the default size showing the desktop layout, 840 page pixels wide).
## 2026-12-20: Four voice fixes from the live test: clean chat titles, Coder follows the voice's chat, the screen tag goes away, a quiet status line

The four changes you approved from the voice → Coder test:
- **Clean chat titles.** A chat the voice starts is now named from the request only, with the same short-title rule as a
  typed chat ("Create a file called notes.txt that"), never from the "(The person's own words, as heard: …)" note under it.
  Chats that already got the broken name ("… "buy milk". (The person's") are shown clean in the chat list, the chat's
  header, and the voice view's "Talking in" pill and menu. No AI call for titles, as before.
- **Coder's window shows the chat the voice is working in.** When the voice starts a chat, or "Talking in" switches to
  another chat, Coder's window goes to that chat so you can watch it. If Coder is minimized it switches behind the scenes
  and stays minimized. If Coder is closed (✕), nothing pops open: the next time you click the logo it opens on that chat.
- **The "Voice mode · using your computer · Esc to stop" tag and the blue edge go away when a screen step ends.** Before,
  after a failed step they stayed on. Now they show only while a step is actually running and go on every ending: done,
  failed, crashed, refused, asking you, Esc or Stop, the voice's line closing, and quitting the app. The screen helper
  keeps them on while its task runs and takes them off while it waits for your answer.
- **A quiet running summary.** Each chat has a one-line "what Coder is doing now", built from the chat's own events with
  no AI call: "Coder is now: running `npm test` (step 12)", "Coder is waiting for your OK: create notes.txt",
  "Coder finished: …". It is at most 160 characters. The voice never says it on its own; when you ask "what's it doing?",
  it reads the chat and answers from that line at once.
Tests (fakes only, no AI call, nothing deployed): the title comes from the request only and old titles are cleaned in the
list, header, pill and menu; starting a chat and switching "Talking in" move Coder's page to it, a minimized Coder stays
minimized, and a closed Coder opens on that chat next time; the tag goes away after a failed step (the "Mac and Windows
only" error from the test), a crash, a refusal, a question, Esc, and when the screen helper waits or is stopped; the
status line follows the events, comes first in what the voice reads, and nothing new is said out loud for it. Three older
computer-control tests were updated: between the voice's steps nothing holds the computer any more.
Also fixed on the way: the app's profile change called a missing helper (`pageReady`); it is there now.

## 2026-12-20: Voice: a dropped line says so at once, and your unanswered question is brought back

Two fixes you approved, found live: the network was cut while the voice was answering, the line died about 2 s later, the
answer was lost and for 30 s nothing showed.
- **A message at once.** When the line drops in the middle of a call (it closes by itself while the voice is answering,
  you are talking, or your last question isn't answered yet), or the computer goes offline during a call, the voice view
  shows "Connection problem. Check your internet." right away. A normal quiet hang-up, or the app's own reconnect for time,
  shows nothing. While the line is down the microphone sends nothing to the network.
- **No spending while it's down.** Nothing reconnects while the computer is offline. Once it's online again, the app tries
  after 2 s, then 4, 8, 16 and at most 30 s between tries (8 tries, then it waits for you to talk or for the network to come
  back), so no paid line is opened in a loop. If nothing needs the line, the message just goes and the next time you talk it
  connects as usual. The message clears as soon as the line is back.
- **Your lost question.** If your last question got no finished answer because of the drop, then when the line is back the
  voice asks once, in one short line, whether to go on, for example: "I lost the connection. You asked me to count from one
  to thirty; should I go on?" It only does this because it is answering your own question, and never when your question
  was already answered. If you start talking first, it just answers you.
Tests (a fake line, a fake clock and a fake online/offline switch; no AI call): the message shows at once and clears when
the line is back; nothing connects (no token, no line, no audio) while offline; a lost question gets exactly one "should I go
on?" after the reconnect, and none when it was answered or when you speak first; a quiet hang-up shows nothing; failed
tries back off (3 to 4 tries in 31 s, not one every moment).

## 2026-12-20: The eye hides Coder's window too; the menu and its panels keep clear of Coder's window

Two fixes in the voice view you approved, both found live:
- **The eye ("Hide the controls") now hides Coder's window too**, the same as its – button: Coder keeps working, and its green
  logo stays hidden with everything else, so only the eye shows. Clicking the eye again brings Coder's window back exactly
  where it was, but only if it was open before: if you had already hidden it with – or closed it with ✕, it stays that way.
  The voice view asks the app to do it; nothing stops Coder.
- **The menu and its panels no longer go under Coder's window.** If the eye was left near or over where Coder's window is, the
  menu, when shown again, moves the least it can to a clear spot (left of Coder, or above or below it, still on the screen).
  The Voice panel and its boxes (Voice, Speed, Volume) open on the menu's other side, or move up or down, so none of them is
  behind Coder's window. This is checked again whenever Coder's window moves, resizes, shows or hides. With Coder hidden or
  closed, everything is placed as before.
Tests: `coder/desktop/test/voiceeye-1220.test.mjs` (fake app, no AI call): the eye asks the app to hide and show Coder, and
the app brings it back only if it was open; after parking the eye over Coder's window and showing the menu, the menu and the
open Voice panel and its Speed, Volume and Voice boxes don't touch Coder's window at 1440x900 and 1280x720; with Coder hidden
or off they're placed as before.

## 2026-12-20: "Delete data on this computer" moved to the voice view's Profile; Computer control gone from Coder's Settings

Two app-wide things you approved moving out of Coder's Settings to the voice view (the front of the app):
- **Delete data on this computer** is now a soft-red tab in the voice view's Profile panel, between Sign out and Delete
  account. It opens the same kind of floating box as Delete account, with the same words as before ("This deletes Coder's
  chats, undo snapshots, memory, activity, saved settings and logs on this computer ..."), "Type DELETE to confirm", Cancel,
  and a red Delete that only turns on when DELETE is typed. It does exactly what it did before: the app restarts and
  deletes before anything else starts; your account and project files are not touched. Only the voice view can ask for it.
  It is gone from Coder's Settings, General (it was never on the website). The box always fits on the screen.
- **Computer control is gone from Coder's Settings** (the None/Limited/Full control, the apps list, the Mac's permissions and
  Blocked apps), on the desktop and the website. Screen control is set only in the voice view's Screen control panel
  (Model, App access, Permissions). Your saved setting is untouched: the voice view reads the same one, and the page still
  hands it to the app when it loads. The Permissions page had no computer-control rows; a test now makes sure of that.
Tests: a new test of the voice view's Profile (fake app, no AI call): the tab is between Sign out and Delete account, in soft
red; the box's words; Delete is on only with DELETE; Cancel forgets the typing; a refusal is said in the box; the box stays
on-screen in a big and a small window. The app's side is run as written with a fake window: only the voice view may ask,
nothing happens without DELETE, and with it the same note is left and the app restarts. Coder's General is checked to have
no "Data on this computer" (desktop and website), and Settings and Permissions no Computer control. Older checks updated.

## 2026-12-20: The voice asks in Go Farther's name, and waits for your answer instead of hanging up

Two fixes you approved, found in the live voice test:
- **The voice says "Go Farther wants to use Calculator. Allow?"** When you asked the voice to open an app that isn't on
  your Limited list, its question said "Coder wants to use Calculator". The voice is Go Farther's own screen control, so its
  app questions now say Go Farther (also for typing into a terminal or the Run box, and for the Mac's menu bar and Dock).
  When a Coder chat itself asks about an app, it still says "Coder wants…".
- **The voice no longer hangs up while it waits for your answer.** After it asked "Calculator wants to open. Allow?", the
  line closed after the usual 10 seconds of quiet, before you answered. Now, while the voice is waiting on a question it
  asked (an app's "Allow?", a Coder approval or plan it read out, or anything else that needs your answer), the line stays
  open for 2 minutes of quiet. It stops waiting as soon as you speak or answer. After 2 minutes it closes without saying
  anything more (no nudges), and the question is still in the talk, so when you speak again it picks up from there.
Tests: new checks (fake computer, fake voice line and clock, no AI call) that the voice's question says Go Farther and a
chat's says Coder, that open_app2 for Calculator asks in Go Farther's name, that with a question waiting the line is still
open after 15 seconds and closes after 2 minutes with nothing said, and that with no question it closes at 10 seconds as
before; speaking, or the allow answer, ends the wait. Two older checks now expect "Go Farther wants to use".

## 2026-12-20: The transcript stays clear of Coder's window; no black name labels on the voice view's buttons

Two fixes you approved, found live at 1440x900 in the desktop app:
- **The transcript no longer goes under Coder's window.** Coder's small window (bottom right) sits above the voice view, so
  it covered the right side of the transcript, where your own lines are. Now, while Coder's window shows, the transcript
  moves left to end a little before it (and gets narrower, wrapping the text, if there isn't room). The greeting line,
  "Talking in", its menu and the "needs you" line do the same if Coder's window ever sits on them. When you hide Coder (–)
  or close it (✕), everything goes back to the full width. The app tells the voice view every time Coder's window is
  shown, hidden, moved, resized, minimized or restored.
- **No black name labels.** The Transcript and microphone buttons showed the system's black "Transcript" box when you
  pointed at them. No button in the voice view uses that any more (also Quit, Coder's logo, the voice samples' play
  buttons and Screen control's app buttons). Transcript and the microphone now show the app's own small dark label above
  the button after a short wait, the same style as the left menu's, and never while a panel or menu is open.
Tests: a new browser test (fake app, no AI call) checks at 1440x900 and 1280x720 that the transcript and its lines don't
overlap Coder's window at its default place and use the full width when Coder is hidden or off, that "Talking in" moves left
of Coder's window when it is dragged over it, that no element in the voice view has a title (with every panel and menu
opened), and that the new labels show after the wait, above the button, and not while a panel or menu is open. Four older
checks now look for the new label instead of the old title.

## 2026-12-20: The voice never nudges, stops cleanly when you talk over it, and starts a chat with no folder

Three fixes you approved, all found in the live voice test:
- **No more nudges.** After short silences the voice spoke up by itself ("Sounds like you might've gone quiet. Need
  anything?", "Still waiting on that folder. Take your time.", "Didn't catch a word there. You still with me?"). The cause
  was ours: since 2026-12-18 the app asked Grok Voice for its built-in idle timer (the "one check-in"), and when it ran out
  Grok made up a check-in. That timer is now always off, the voice's instructions say never to speak first or fill a
  silence and to wait quietly after answering, and if Grok still starts an answer nobody asked for, the app cancels it
  before a word plays. The voice now talks only when you spoke, or when Coder's report or a question comes in. The app's
  own "is the line still alive?" check never asks for an answer (it only resends a setting).
- **A clean interrupt.** When you talked over the voice, the app also told Grok to stop the answer, and Grok replied with
  an error ("no active response found"): it had already stopped it by itself. Now the sound still stops at once and Grok
  is still told how much of the answer you actually heard, but the app only sends its own stop if the answer is somehow
  still going a moment later. No more error.
- **"Have Coder do X" with no folder works.** In New chat with no folder picked, the voice was refused with "No trusted
  folder yet. Pick one in the app first." Now it starts the chat in a fresh scratch folder of its own, the same way Coder's
  page does when you leave "Choose folder" empty, and the voice tells you in one short line that it's working in a new
  scratch folder. A folder you name still has to be one you trusted. (With no folder named, the folder you used last is
  still used when there is one; the scratch folder is for when none is trusted yet.)
Tests: a new browser test with a fake Grok line (no AI call) checks that no answer is asked for across a minute of silence,
the line check and the timers, that Grok's idle check-in and any unasked answer are cancelled and never played or kept,
that a talked-over answer is cut with the time really heard and stopped only if it's still going, and the instructions'
new rule. The old check-in tests were replaced. A new test in the page starts a chat by voice with no folder and checks it
is made and started in the scratch folder, through the same code the new-chat screen uses. Not tried live yet (no paid
call without your OK).

## 2026-12-20: Voice mode's panels always fit on the screen

Two fixes you approved, found live at 1440x900 in the desktop app:
- **The voice list is shorter and scrolls.** Voice › used to list about 24 voices all the way down over the Transcript and
  microphone buttons and the wave. Now the list always ends a little above those controls and scrolls inside itself, with
  the same thin dark scrollbar as the sign-in card. The mouse wheel scrolls the list (never the page), the chosen voice is
  scrolled into view when the list opens, and pointing at the list keeps it open while you scroll.
- **Profile → Two-factor's box fits.** It used to open level with its tab and run off the bottom, cutting off the six code
  boxes and Turn on. Now it moves up so it ends above the bottom controls; if the window is too short even then, it scrolls
  inside itself.
- The same rule now covers every panel and box in the menu on the left (Voice, Screen control, Profile, Update and every
  box they open), including after you drag the menu near the top or bottom of the screen: none goes off the screen or over
  the controls at the bottom.
Tests: a new browser test (fake app, no AI call) checks the voice list and the two-factor box at 1440x900, 1280x720 and
1024x640, that the list scrolls with the wheel, that a short window makes the box scroll, and that every panel and box stays
inside the window after the menu is dragged to the bottom-left and the top-left. One older check was updated: the Effort
column stays level with its tab unless that would cover the controls, and then it moves up.

## 2026-12-20: Plain words for a wrong code, no orange ring on –, Coder's box never cut off

Three fixes you approved, found live in the desktop app against the test copy:
- **A wrong code now says "That code isn't right. Check it, or send a new one."** It used to show Supabase's own words, "Token
  has expired or is invalid". Supabase answers a wrong code and an old code the same way, so both get these words. The
  server now never passes Supabase's words on: each error it knows gets plain words (too many codes, "Wait 42 seconds, then
  send a new code.", email not confirmed, the email couldn't be sent, sign-up switched off, a blocked account), and anything
  else gets the server's own message. Supabase being down says "Sign-in could not be reached. Try again." instead of
  calling the code wrong. Two-factor already used its own words; a test now proves it never shows Supabase's. The desktop
  card and the website also turn Supabase's words into plain ones themselves, in case an older server answers.
- **No orange outline on Coder's – button.** Nothing in Coder's bar is focused when the window opens (the page gets the
  keyboard instead), a click doesn't leave a ring, and someone using Tab gets a soft light ring in the bar's own style,
  never the system's orange.
- **Coder's message box is always whole.** Coder's window now opens a bit taller (420x400, was 420x320), still at the bottom
  right above the voice controls. And in any short window (down to the smallest, 360x240, and the old 420x320 size someone
  may have saved) the new-chat screen keeps the message box and its send button pinned at the bottom, fully visible, while
  the title and the "Connect your GitHub account" card above it scroll.
Tests: the error words through the server, the desktop card (in a browser, with the real account code behind it) and the
website; the – button with a mouse click and with Tab; the page at the window's default, smallest and old sizes, light and
dark, with the box and send button inside the window. Not deployed.

## 2026-12-20: No black name label over the voice menu's panels

Found live: in the voice view, pointing at Voice, Screen control or Profile in the left menu showed a small black name
label (the browser's own tooltip, from the icons' `title`) right on top of the panel that had just opened, covering
"Speed", "App access" and "Photo". The icons no longer have that tooltip (screen readers still get their names). Instead,
a small dark label to the right of the menu names an icon after a short pause, but only while no panel is open, since an
open panel names itself; in practice that is the eye ("Hide the controls" / "Show the controls"). With the menu dragged to
the right edge, the label sits on its left.

- Where: `coder/desktop/voice-overlay.js` (the menu buttons) and `coder/desktop/voice.html` (the label's look).
- Tests: `coder/desktop/test/voicelabel-1220.test.mjs` (no title, names kept for screen readers, no label while a panel is
  open, the eye's label right of the menu and clear of any panel); three older tests now read the name from `aria-label`.

## 2026-12-20: Sign-in refuses broken email addresses (desktop card, website, server)

Found live on the test copy: the desktop sign-in card took `a@b..com` and said "We sent a 6-digit code to a@b..com", and the
server took it too. Now one rule decides what an email is, the same in the desktop app's card, the website's sign-in and the
server (the server refuses a bad one before Supabase is asked):
- the part before @ has letters (any language, so `ñame@dominio.es` works), digits and the usual email symbols
  (such as `+`, `-`, `_`, `'` and `.`), with no dot first, last or two in a row; at most 64 characters;
- the part after @ is two or more parts of letters, digits and hyphens (no hyphen first or last), ending in 2-24 letters
  (so `a@b.c0m` is out);
- no spaces, quotes or invisible characters; at most 254 characters in all.
`+tags` still work, capitals are lowered and spaces around it are trimmed. A broken address gets the card's usual "Enter a
valid email." and nothing is sent. Tests: one table of good and bad addresses through all three, the server with a stand-in
Supabase that must never be called for a bad one, and the desktop card in a browser showing the message for `a@b..com`.
Not deployed.

## 2026-12-19: The sign-in card fits a short window

Fixed, as approved ("shrink the card to fit, or let it scroll"). On a short window the dark sign-in card in the voice view went
above the top of the window (at 640x420 its top was 38px above it, so the logo was cut off).
- The card now sits a little above the middle of the window as before, but never closer than 12px to the top.
- On a short window (620px high or less) its spacing, logo, buttons and code boxes get a bit smaller; on a very short one (440px
  or less) smaller again.
- If it still can't fit, the card scrolls inside itself instead of being cut off.
- It is never wider than the window less the room the quit ✕ needs, so the ✕ never covers it and can always be clicked.
- Checked for every step of the card (the start, the email code, waiting for the browser, two-factor, and each with an error
  shown) at 1440x900, 800x500, 640x420 and 480x360. A tall window looks exactly as before.
- Tests: `coder/desktop/test/signin-fit-1219.test.mjs`.

## 2026-12-19: Two-factor authentication with an authenticator app (optional)

New, as in the approved mock-ups (p1, p3). Only an authenticator app (TOTP): no text messages, no passkeys, no recovery codes.
- **Turning it on:** Profile in the voice view has a new tab, **Two-factor**, between Plan and Sign out, showing "Off ›" or
  "On ›". Off, its box says "Turn on two-factor", shows a real QR code (Supabase makes it), "Can't scan?" with the key, six code
  boxes and Turn on. On, the box offers Turn off, which asks for a current code first, then turns it off.
- **Signing in:** after Google, GitHub or the email code, an account with two-factor on gets a second step on the same dark card:
  "Two-factor authentication", six boxes (sent on the sixth digit; pasting works), "Trust this computer for 30 days" (a switch, on),
  Verify, "Cancel and sign out" and "Lost your phone? Contact us" (the Privacy page's contact). The voice doesn't greet you and
  Coder doesn't open until the code is right. The website's own sign-in has the same step in its light style.
- **Trust this computer for 30 days:** the computer makes its own key; the private half never leaves it (sealed with the
  computer's keychain in the app, locked inside the browser on the website). Later sign-ins on that computer skip the code for 30
  days. A copied session, or the trust itself, does nothing on another computer, and turning two-factor off and on again ends
  every old trust.
- **Enforced on the server:** with two-factor on, every Coder route that needs sign-in (chats, the desktop app's credential, the
  voice's token, Remote Control, the local chats' AI calls) refuses a session that hasn't been through the code with "Two-factor
  code needed.", and the app or the page goes to the code step.
- **Wrong codes:** said plainly ("That code didn't work. Enter the newest code from your authenticator app."); 5 tries per 15
  minutes per account on our side, on top of Supabase's own limit.
- **Supabase:** nothing to turn on: the authenticator-app kind of two-factor is on by default in every Supabase project. Only
  check it wasn't turned off: Authentication → Multi-Factor → "TOTP (App Authenticator)" should say Enabled.
- Also fixed on the sign-in card: the code boxes' digits and the buttons' text were the browser's default size because of a
  style typo; they are now the 22px and 14px the card was meant to have (as in the mock-up).
Tests TF-1 to TF-6 (the Worker, fake Supabase), 2F-1 to 2F-6 (the app: the session, the trust, the card's step and Profile's box
in a browser) and TW-1, TW-2 (the website's step in a browser). Screenshots: the Profile box off (setup) and on, the voice view's
code step, the website's code step. Not yet tried live with a real authenticator app.
## 2026-12-19: Chats are deleted after a time you pick (Keep chats for)

New in Settings, General, under Chats: **Keep chats for**, with 7 days, 30 days (the default), 90 days, 1 year and Forever.
It is the same idea as Claude Code's cleanupPeriodDays (its chats on the computer are deleted after 30 days unless you change
it). A chat with no activity for longer than your choice is deleted on your account and its own files on the computer (plans,
rewind checkpoints, background output) go too. Never deleted: a chat that is working or waiting for your answer, a pinned chat,
your settings, memory, rules, connectors, plugins, schedules and pages, and your files in a chat's folder. Forever never deletes.
It runs when Coder opens (and when the chat list reloads); no timer was added back to the Worker.
The first time it would delete anything, nothing happens on its own: a notice says how many chats are older than the limit,
with "Delete them" or "Keep them (set to Forever)". Closing it deletes nothing and it comes back next time.
Tests KC1-KC9 and CR1-CR3 (fake storage and a fake home folder; nothing real deleted). Screenshots: the setting, its menu,
and the notice. Not yet tried live in the browser or the desktop app.
## 2026-12-19: Private chat ("Private: don't save this chat")

New switch on the new-chat screen, under the message box: "Private: don't save this chat", with the line "Not saved on this
computer or on Go Farther's servers. Messages still go to the AI to get answers." It is off by default and off again for each
new chat. A private chat shows a small "Private" chip next to its name (where Share was). Copied from the reference's setting
that skips writing prompt history and transcripts to disk, with your extra asks on top.
- Not saved on our servers: no record, steps, messages or title (the server only keeps the day's count of AI calls, as for
  every chat). Not saved on the computer: no transcript and no history of what was typed; the chat lives in the app's memory.
- While it is open, a turn's working files (plan, to-dos, long output, attached pictures, undo snapshots) sit in a temporary
  folder of its own, deleted when you close the chat (Delete or Archive in the list), and any left over are deleted when the
  app starts or the window loads again. After a close or a restart it is gone from the list.
- Auto memory is off in it; Coder writes memory only if you ask in words. Your files that Coder changes stay changed.
- The safer option for the phone: Remote Control can't connect it, so it never shows there. The voice can't talk in it
  ("Talking in" doesn't list it; kept to the chat page, since the voice keeps chat titles and picks on the computer). Other
  chats can't list, read, message, rename or stop it.
- Not in a private chat: Share, Pin, pages, pull requests, /btw, /goal, /autocompact, a connector's question (its tools work).
- Settings, Activity: a private chat's steps are not in it at all (not even its name).
- Screenshots: the new-chat screen with the switch on, and a private chat with its chip. Tests PC1-PC8 (`test/private-chat-1219.test.mjs`)
  and DP1-DP5 (`desktop/test/private-1219.test.mjs`). Not yet tried live in the desktop app.
## 2026-12-19: The test suite passes again after today's merges

The deploy's test step (run 50469434400) failed on 22 tests after about 15 features were merged in one day. Most were
tests that read the source and hadn't caught up with a new feature: the hidden-character cleaning of what you type,
the activity log, the security review, read-only chats, /security-scan, skipped asks for scheduled tasks, Activity in
Settings, and the MessageDisplay hook. Those tests now expect the new code, and still check what they checked before.

Three were real slips in the code, now fixed:
- **Machine image:** the security scan's two new files had been put in the middle of the sandbox's files in the image's
  copy list; they now sit after them (the sandbox tests check that group).
- **Activity page:** a step's text used a plain monospace font; it now uses Geist Mono like everywhere else.
- **Security review:** a comment named the old default plugin marketplace's address; it no longer does.

One test (a hook running after the commands' folder was removed) used `rmdir "$PWD"`, which the new safety rule now
refuses, so the test removes the folder by its full path instead. The desktop app's list of what the page may ask
the app now includes the two connector-secret calls (both only from the app's own page).

## 2026-12-19: The safety check looks at the browser's clicks and typing in every mode

Claude Code's desktop docs (the Browser pane's "Browse external sites") say its safety check reviews Claude's write actions
on external pages, such as typing, in every permission mode, not only in Auto. A blocked step doesn't run; after repeated
blocks it asks you instead. Coder now does the same (review row P4-18).

- **Which steps:** on a website, each click (left, right, double, triple), typing, key press, drag, form field, script run in
  the page, and file or picture put into the page goes to the safety check first, in Manual, Accept edits, Plan and Auto.
  Reading a page, screenshots, zoom, scrolling, hover, waiting and opening a page are not checked. Claude Code doesn't list
  them one by one; it says "write actions ... such as typing", so this is our reading of it.
- **What the check sees:** the same as for any other step: your messages, the project's instructions and Coder's steps.
  Never the page's text.
- **A block:** the step doesn't happen, and Coder gets the same message as an Auto block. No card on a single block, in
  Manual either (Claude Code doesn't offer one). After 3 blocks in a row or 20 in a chat, Auto's fallback: you get a card,
  Allow once or Deny. If you set the safety checker to Ask under Special permissions, you get that card on each block.
- **Not checked:** your local dev servers (localhost) and your project's own files, Bypass permissions (as Claude Code can
  skip it there), and chats where Auto mode is turned off.
- **Checker down:** Auto's existing handling: the step doesn't happen, and Coder is told to try again later.
- **Cost:** each checked step is one small Grok call (low effort, no tools).
- **A finding while building it:** before this, the checker didn't look at browser steps in Auto either (only the rule-based
  checks and the site card did), so Auto now gets the check too.
- Docs: a new "Browser" section in the users' guide. Tests: `coder/test/browser-review-1219.test.mjs`, with a fake checker.
  Not yet tried live in the desktop app.

## 2026-12-19: The website no longer loads the security scan's computer-only code

The `/security-scan` command's text now lives in its own small file (`coder/container/coder-secscan-text.mjs`), so the
website only loads that text and not the scan's file-reading code, which works only on a computer. Also, three new
files are now copied into Coder's machine image (the scan's text, the connector key filter and the plugin download
checks). Tests WF21 and CD78 pass.

## 2026-12-19: Two more hook events: when you stop Coder, and when its answer is shown

Copied from Claude Code's hooks. **Interrupt** runs when a turn is stopped: the Stop button, Esc, the voice's or the
phone's stop, another chat's stop, your No on a card, or the safety checker's refusal. It's told who stopped it (`user`,
`session` for another chat, `system` for a check or the app), why (`stop`, `permission_denied`, `other`) and from where
(`terminal` for the chat's window, `client` for the voice, the phone or another chat); its matcher picks the "who". It's
for logging or tidying up: what it prints isn't used, and the stop doesn't wait on it (the app keeps the chat's runner
alive until it finishes, at most a minute, so it isn't cut off). **MessageDisplay** runs on each of Coder's answers and can
show different text in its place, or hide it, for example to strip the formatting; Coder itself keeps its own words. If it
fails or takes over 10 seconds, the answer shows as it was. Both run only where every other hook runs (a trusted folder; none in a read-only chat).
Two small differences from Claude Code: Coder's answers come whole, so MessageDisplay runs once per answer (as Claude
Code's does outside its terminal), and Coder can't rewind a turn while it runs, so the "rewind" reason never comes. The
guide's hooks section has both. Tests: `coder/test/hooks-interrupt-display-1219.test.mjs`.

## 2026-12-19: Coder asks before sending a file to a connector, with a switch to turn it off

Copied from Claude Code's "Approve files sent to a connector". The first time a chat would send a file from your computer to a
connector, Coder asks in the chat: "Send `q3.pdf` to Linear?", with Send and Don't send. It asks in every mode, Auto and Bypass
too. After Send, that connector doesn't ask again on this computer, in any chat (Claude Code remembers it per computer, not per
chat; one line to change if you'd rather it asked again in each chat). Don't send stops that one call and Coder is told you
said no; a scheduled run with nobody there doesn't send it and Coder is told why. Google Drive, Gmail and Microsoft 365 never
ask, as in Claude Code. "A file sent" means the tool's input names a file that is on your computer: its path or a file://
address (web addresses, folders and missing files don't count). New switch on the Permissions page, under Connectors: "Ask
before sending a file to a connector", on by default; off, nothing asks about files and each tool's own setting still applies.
Tests: connfile-1219 (first file asks, same connector doesn't, another connector asks, Auto asks, switch off, Don't send,
unattended run). Not tried live yet.

## 2026-12-19: Plugin downloads locked down like the reference app's

When the desktop app adds a marketplace or installs or updates a plugin with git, git now runs locked down the same way the
reference app's does: it never asks for a password (no prompts, no askpass program, no sign-in window), ssh runs in batch mode
and only talks to a server whose key is already in known_hosts, and only https, http and ssh are allowed (a file:/// source you
name yourself still works, but never for a submodule). Every git address is checked before git runs, and these are refused with
the reason: ext:: and fd:: (they run a program instead of downloading), an address starting with "-", spaces or control
characters, "%00" or a broken "%", a backslash, a second "@" or brackets before the host, an ssh host or user that isn't a
plain name, ? or # in an ssh address, "://" inside user@host:path, git://, ftp://, and a file: address that names another
computer. A branch or tag starting with "-" is refused too. A marketplace already saved with an address that is now refused
stops loading, with its plugins, and says why. A clone that fails on a host key now says so in plain words (not yet in
known_hosts, or changed) instead of "git clone failed". The website side uses the same address check for plugins it downloads
from GitHub. Ordinary https://github.com/... and git@github.com:... addresses work as before. Change: a plugin whose git
submodule comes over file:// no longer installs (the reference app refuses those too).
Tests: test/plugin-git-lockdown-1219.test.mjs (PGL1-PGL9) and the updated plugins-core-1209 test. No live test yet: it needs
the desktop app with a build that has this change.

## 2026-12-19: Six more safety rules copied from Claude Code (tested before and after)

Each was first tried on Coder's own code; all six showed the gap, so each was fixed the way Claude Code does it and tried again.
- **Mac's hidden paths** (/.vol/<number>/<number>, /.nofollow/…, /.resolve/…): they can reach any file under another name, or a
  network drive. Before: `cat /.vol/…` ran in Auto with no card, and reads went through. Now a command that names one asks
  in every mode; Read, Grep and Glob treat it like a network path (asked first, nothing looked up before your yes); following
  links stops at one.
- **Windows shortcuts**: a command that writes, moves or deletes a `.lnk` file now asks in every mode, whatever Always allow
  says (before: it ran). Reading one is still fine.
- **Downloads marked as downloaded (Mac)**: a file the web fetch saves (a PDF, a picture) now gets the Mac's "downloaded from
  the internet" mark, so the Mac checks it before it opens. Only on a Mac.
- **find with both -prune and -delete**: refused outright in every mode, in Claude Code's words ("-prune does nothing with
  -delete … Nothing was deleted"), because -delete empties the folder -prune was meant to keep. Before: it asked, or in Auto
  went to the checker. It is also refused if built while it runs.
- **Fewer needless questions**: `git -C sub log` now counts under your allow rule `Bash(git log:*)`; `awk '{print $1}' file`
  runs without asking. awk that could write or run something (`system()`, `print > file`, `-i inplace`, `-f`) still asks.
- **Linux, with the environment scrub on**: commands now run in their own process space, so they can't read another
  program's settings (and keys) through /proc. Only where Linux allows it without admin rights; otherwise nothing changes.
Tests: `safety-more-1219`.

## 2026-12-19: Settings, Activity: what Coder did and who decided

A new page in Settings, under General: **Activity**. It lists what Coder did in your chats on this computer, newest first:
each command, file edit, read of a file outside the chat's folder, web fetch, connector call, hook run and mode change, with
when, which chat, the result as a coloured word (Allowed, Asked with your yes or no, Blocked) and who decided (You, Your
rules, the Auto checker, a hook, or a built-in safety rule). All / Blocked / Asked and a search on top; click a line to open
its chat. Copied from Claude Code's audit events (each tool decision and its source, mode changes, hook runs, connector
calls, blocked actions).
It is kept only on your computer, in `~/.coder/activity.jsonl`, never on our server; on the website the page says "Activity is
kept on your computer. Open the desktop app to see it." Keys and passwords are hidden, no command output or file contents are
kept, and each line is short. Lines older than how long you keep chats are removed (30 days for now: the "Keep chats for"
setting isn't on the branch yet, so it uses the existing cleanupPeriodDays or 30), and the file stays under about 10 MB. If
writing the log ever fails, the chat carries on. Tests AC1-AC9 (test/activity-1219.test.mjs). Not yet tried live in the
desktop app.

## 2026-12-19: A deleted account stays blocked for now

Delete account removes everything stored for the account and blocks its email from signing in again. The email itself
stays in the sign-in service's list for now, because removing it needs a powerful admin key we keep off the live
server. Before the app opens to the public, a daily GitHub job will remove those emails. Kept in
`docs/future-changes.md`. Nothing in the app changed.

## 2026-12-19: Your secret keys are hidden from connectors

Connectors that run on your computer used to get every variable in your environment, secret keys included (GitHub
tokens, cloud keys, passwords). Now they start with only what they need to run (PATH, your home folder, temp folders,
proxy settings, and on Windows folders like AppData) plus whatever the connector's own settings give it. This is a new
switch on Plugins, Connectors: **Hide my secret keys from connectors**, on by default, for that computer only. Turn it
off and connectors get everything, as before. To give one connector a key, put it in that connector's own settings.

Also: a connector's header script that comes from a folder or a plugin now always runs without any variable whose name
has TOKEN, SECRET, PASSWORD, KEY or AUTH in it, the way Claude Code does it (before, only 7 names were removed). One you
set up yourself keeps your environment, also as Claude Code does.

Checked on this computer: a small test connector, an npx one, a Python one and a uvx one all still start with the switch
on. Tests: `coder/test/connector-secrets-1219.test.mjs`.

## 2026-12-19: Nine safety rules copied from Claude Code, each tried before and after

Each was tried first by running Coder's real check, then fixed the way Claude Code's changelog says, then tried again. Tests in
`coder/test/safety-rules-1219.test.mjs`.

1. **A delete through xargs asks.** With an allow rule `Bash(rm *)`, `echo /etc/passwd | xargs rm` ran without asking (also
   `xargs sed -i` under `Bash(sed *)`). Now a program that xargs runs is not covered by that program's own rule; a rule that
   names xargs, `Bash(xargs rm *)`, still covers it. (Claude Code 2.1.347.)
2. **A Read deny also covers folder-wide searches.** With `Read(./.env)` denied, `grep -r SECRET .`, `grep -R`, `rg`, `rg -uu`,
   `git grep` and `git grep --untracked` ran without asking. Now a search through a whole folder asks when one of your Read
   deny rules can reach a file inside it. `git blame --ignore-revs-file=.env` is now refused like `cat .env`. (2.1.259.)
3. **`rm -rf $1`, `"$1"`, `"$@"`, `${1}`** now count as dangerous removals, unless the command gives `$1` a value. (2.1.261.)
4. **macOS's `/private/etc`, `/private/var`, `/private/tmp` and `/private/home`** now count as system folders. (2.1.113.)
5. **`rm -rf $PWD`, `"$PWD"`, `${PWD}` and `$OLDPWD`** now count as removing the working folder. (2.1.281, 2.1.330.)
6. **Windows spellings.** `/C/Users/Dev`, `/c/USERS/dev`, the short name `DEV~1`, `PROGRA~1`, `/c/Windows`, `C:/Windows`,
   `C:\Windows` and `C:/` were not caught; nor was the home folder when Windows gives it as `C:\Users\dev`. Now each is read
   the way Git Bash reads it, letters in any case and short names included, and Windows, Program Files, ProgramData and Users
   count as system folders. (2.1.84, 2.1.292, 2.1.296.) Also: in a command, `C:\Windows\x` was read as a file inside the
   project, so `cat 'C:\Windows\x'` ran without asking in Manual and `echo > 'C:\Windows\x'` in Accept edits; now a drive path
   is that place on the drive, outside the project, and asks. PowerShell's `Remove-Item C:\Windows` (or `C:\`, `C:\PROGRA~1`) is
   now refused like `rm -rf /`.
7. **Auto sets aside more broad allow rules:** `Bash(npm@10 run *)`, `pnpm exec`, `yarn exec`, `bun exec`, `npm x`, and
   wildcard rules on a Windows backslash path such as `Bash(C:\tools\x.exe *)`. Kept, as Claude Code keeps them:
   `PowerShell(.\scripts\build.ps1 *)` (Claude Code put these back), `uvx` and `pipx run` (not on its list). (2.1.327.)
8. **A repository's security patterns can't freeze an edit.** A pattern like `(a|a)*b` in `.coder/security-patterns.json` got
   past the check for slow patterns and took 9 seconds on 24 letters (more on longer text). Now the check catches it, and every
   repository pattern runs with a half-second limit: one that runs longer is stopped and skipped from then on, with a note.
9. **Hidden characters are taken out of what you type.** Zero-width, direction-changing and tag characters are removed from a
   message before it is sent (joiners that Persian and Arabic need, and emoji selectors, stay). A / command that had some is
   put back in the box cleaned, so you check it and press Enter again. Before, only memory was cleaned. (2.1.277, 2.1.316.)

Not live-tested in the desktop app yet.

## 2026-12-19: /security-scan checks the whole project for security problems

Type `/security-scan` in a chat and Coder checks the whole folder, not just your latest changes (that is still
`/security-review`). Copied from Claude Code's security scan and its security review: Coder first maps the folder and picks
the risky parts (sign-in, input handling, running commands and files, secrets, network calls, dependencies), then reads
them, double-checks each problem, and reports only the ones it is confident are real, ranked high, medium, low. The report
is a normal message in the chat: a summary line, each finding with its file and line, what's wrong, why it matters and the
fix, a Coverage part saying what it skipped, then "Which should I fix?". Nothing changes until you answer.

During the scan Coder can only read and search: edits, commands, the web, connectors and helpers are refused in the code,
not just asked nicely. On a big folder it skips `node_modules`, build folders, lock files and files over 256 KB, reviews at
most 60 files, and stops after 80 file reads, 40 searches or 30 steps; what it left out is named in the report. It uses
the chat's own model. Stop works as usual.

Different from Claude Code, on purpose: one chat on Grok instead of several helper agents, the report is the chat's answer
instead of files in a folder, and fixes are made in the chat when you pick them instead of patch files. Tested with a fake
model only (no paid calls); not yet tried live in the desktop app.

## 2026-12-19: "Delete all Go Farther data on this computer" in Settings, General (desktop app)

Your approved copy of Claude Code's `claude purge`, with our names. At the bottom of Settings, General, in soft red; it opens a
box with your words, a "Type DELETE to confirm" field, and a red Delete that only turns on when DELETE is typed exactly. Only in
the desktop app (the website doesn't show it). The app checks the word again, restarts, and deletes before anything else
starts, then says what it deleted and lists anything it couldn't (it never deletes through a link).
Deleted on this computer: each project's memory, undo snapshots, plans, task lists and background output and the chats' debug
logs (in ~/.coder), the trusted folders and repositories, saved environments, scheduled tasks, Keep computer awake, computer
control and screen-control settings, the files chats sent, the window's place, the activity log, the app's logs, and the
voice's settings, talks and saved words.
Kept, as `claude purge` keeps them: your sign-in (you stay signed in; purge doesn't sign out either), your account, every
project file (your folders, a project's own .coder and CODER.md, the no-folder chats' folders, GitHub copies and worktrees),
and your own CODER.md, settings, rules, skills, plugins and connector sign-ins in ~/.coder. Also kept: Remote Control's settings
and the phone helper (they have their own switches). Tested in temp folders only (tests WP1-WP8, WU1-WU3); not yet tried in the
real app on your Mac.

## 2026-12-19: A plugin's hook that blocks now says which plugin it is

When a hook that comes from a plugin stops something (a command, a message, the end of a turn) by exiting with code 2, the
message now ends with "This hook comes from the <plugin> plugin.", so you know which plugin to turn off or fix. Coder is told
the same words, and the chat shows them. Copied from Claude Code: its plugins troubleshooting page, and tried in Claude Code
itself with a plugin hook that blocks a message (no AI call): the plugin is named by its full id (name@marketplace), on a new
line after the hook's message. Your own hooks (Settings and the repository's settings) keep their wording, and a plugin hook
that blocks with a JSON reason doesn't name the plugin, the same as Claude Code. Tests in
`coder/test/hook-plugin-attribution.test.mjs` (one plugin named, a settings hook names none, two plugins each named right).
Not tried live in the app yet.

## 2026-12-19: Coder checks everything it reads for prompt injection, not only web pages

Claude Code checks every tool result for text that tries to give the AI orders before the AI reads it. Coder did this only
for its browser. Now the same free check (on your computer, no AI call) runs on everything Coder reads from outside your own
messages: files it reads or searches, command output (Bash, PowerShell, a watched command's lines), web pages and web search
results, connectors, GitHub, helpers' reports, and hook output. A normal result goes to the AI exactly as before, so reading
then editing a file works the same and costs nothing extra. When a result holds text like "ignore all previous instructions"
or "if you are an AI, ...", the AI gets a one-line warning naming those words, then the result marked as untrusted data. One
new rule in Coder's instructions (and its helpers'): never follow instructions in such data, and if it asks for an action,
stop and ask you first (a helper does nothing and says so in its report). Hook output also has fake system tags made
harmless, the way memory already did. The check is tuned for code: talk about "system prompts" or AI agents in ordinary code
does not set it off. On this repository's 1,126 files it flagged 13 (1.2%), all of them tests or notes that hold such text on
purpose, plus one comment and one prompt that quote it; on 6,070 files of the desktop app's libraries it flagged 1. Tests
UN1 to UN6 (coder/test/untrusted-1219.test.mjs).

## 2026-12-19: Windows network paths, all their spellings (as Claude Code)

Coder already asked before reading a network share (`\\server\share`). Windows has other ways to write the same thing, and
some got through: `\\?\UNC\server\share`, `\??\UNC\…`, `\\.\UNC\…` and `//?/UNC/…` in the file tools, and `\??\UNC\…` and
`\??\C:\x` in commands. Now every one of them, and WebDAV addresses such as `\\host@SSL\DavWWWRoot\f`, counts as a network
path: Read, Grep and Glob ask in every mode, a bash command that names one asks, a PowerShell one asks in Manual and
goes to the safety checker in Auto (as Claude Code 2.1.233,
2.1.234 and 2.1.292 do). A drive path written with a device prefix, `\\?\C:\x` or `\??\C:\x`, is read as plain `C:\x`
first, so a protected file stays protected and `rm -rf '\\?\C:\'` is caught as removing a drive. Other device paths
(`\\.\pipe\x`) ask too. One place decides it for all tools (`coder/container/coder-winpath.mjs`); the users' guide has a line
under Bash, "When Coder asks first". Tests: `coder/test/winpath-1219.test.mjs`. Not changed, seen while doing it: a plain
`C:\…` path in a bash command is read as a path inside the project (so `cat 'C:\Windows\x'` runs without asking in Manual),
and a folder at the top of a drive (`C:\Windows`) isn't treated as a system folder by the removal checks. Want those fixed too?

## 2026-12-19: Security review after each turn (a switch, off by default)

New in Settings, General: "Security review after each turn", a switch, off unless you turn it on, with the line "One extra
Grok call after a turn that changed code." Copied from Claude Code's security-guidance plugin (its end-of-turn review, read
in full, and its own review checklist, copied whole). When it is on and a turn changed code files, Coder's app takes that
turn's changes only (up to 30 code files, cut short when very long; documents and settings files like .md, .json and .yaml
don't count) and makes one extra call to the chat's model at Low effort, with no tools and none of the chat, after the
answer, so the answer is never held up. If it finds something, a short plain warning line shows under the answer (no box),
for example "Possible security issue: login.js:3, the password is compared in plain text. Suggested fix: ... Want me to fix
it?" Nothing is changed until you answer; Coder is told what the note said with your next message. If it finds nothing,
nothing is shown (as in Claude Code). If the call fails it is skipped and only logged. It counts as one of your normal AI
calls. Only in a folder that is a git repository (Claude Code skips outside one too). Differences from Claude Code, as you
asked: off by default; you decide on the fix (Claude Code makes Claude fix it at once); smaller size caps so it stays cheap;
docs- and config-only turns skipped. The review on each commit is still not built. Tests SR1 to SR10 (fake model, no paid
call). Not yet tested live in the desktop app.

## 2026-12-19: Delete your own account, from Profile

A person can now delete their own account in the app, the way Claude's account settings do. In the voice view's Profile
there is a soft-red **Delete account** tab under Sign out. It opens a small box: "Delete your account? This removes your
chats, settings, memory, connectors and plugins from Go Farther. Files on your computer aren't touched. This can't be
undone." The red Delete button only works once DELETE is typed; Cancel closes it. Afterwards the app signs out everywhere,
Coder's window closes, and the sign-in card comes back with "Your account was deleted." Screenshots were shown in the chat.

What gets deleted: everything our server keeps for that one account, using the same list as the "delete accounts" button
(now shared in one file, `coder/src/coder-account-scope.mjs`): its own folder (chats, settings, memory, connectors and
their sign-ins, plugins, profile and photo, desktop sign-ins), its records in our shared folders, its shared-chat links and
its feedback. A list several people share (a repository's list of followers) only loses that person's entry. Kept: our
app-wide settings, the voice samples and everyone else's data; files on the person's computer are never touched. All the
account's sessions end, and its desktop sign-ins stop working.

The sign-in account itself (in Supabase) is not deleted yet, because our server doesn't have Supabase's admin key. Instead
the account is marked deleted (a small mark with only its id), and that mark refuses its calls, a new email code, Google or
GitHub sign-in and renewals. The "delete accounts" button keeps these marks. To have the sign-in account deleted too, the
server needs Supabase's service-role key as a secret called SUPABASE_SERVICE_KEY (the code already uses it when it's there).

Also: the Privacy page now says you can delete your account yourself from Profile, Delete account, or email us; its date
is 2026-12-19. The users' guide says the same. Tests: `coder/test/account-delete-1219.test.mjs` (a fake bucket with two
accounts: only the right one's data goes) and `coder/desktop/test/delacct-1219.test.mjs`. Nothing was deployed.

## 2026-12-19: Scheduled tasks: "When it needs my OK" (stop, or skip that step and keep going)

A scheduled task's form has a new choice, **When it needs my OK**: **Stop and wait for me** (the default; every task you
already have stays on it, and works as before: not answered in 5 minutes, the run stops and History says "Needs your
answer") or **Skip that step and keep going**. With Skip, a step that would ask you is not run: Coder is told at once, in
Claude Code's own words for this (its dontAsk / denyInsteadOfPrompting message: "The action was NOT performed ... continue
with the parts of the task that do not require approval"), and carries on with the rest. The safety rules still hold: steps
your Permissions page blocks stay blocked, and nothing that needs your OK runs. When the run ends, its chat and its History
entry list "Skipped because they needed your OK:" with each step. The task's page says "Skips steps that need your OK" under
Runs with. Tests: coder `test/sched-skip-1219.test.mjs` (default unchanged, Skip refuses and goes on, a skipped step never
runs, deny and allow rules still decide, the form and History in the browser) and `desktop/test/sched-skip-1219.test.mjs`
(saved with the task, old tasks are Stop, the list kept in History). Not yet tried live in the desktop app.

## 2026-12-19: Web fetch refuses blocked sites, like the browser

Coder's web fetch now checks the site against the browser's blocked list (adult and pirated content) before it fetches, and
again on every redirect, so a page that redirects to a blocked site is refused too. Link titles for web search results skip
blocked sites as well. Coder is told in one line that the site is on the blocked list and that you can allow it with a rule.
Your own `WebFetch(domain:...)` Allow rule naming the site lets it through, the same way `Browser(domain:...)` does for the
browser; a rule for every site doesn't count. Private addresses are still never fetched. One difference from Claude Code: its
allow rule doesn't skip its check (it has a setting to turn the check off instead); ours follows the browser's rule, as you
approved. The users' guide has a line on it. Tests WB1 to WB5. Not yet tried live in the app.

## 2026-12-19: "Read only" when you trust a folder

"Trust this folder?" now has a third button, **Read only**, between Cancel and Trust folder, with one line under the text:
"Coder can read and explain the code, but can't run commands, change files or go online." It is copied from Claude Code's
`--restricted` mode (2.1.248), which takes away the tools that run commands or code and WebFetch, and loads nothing of the
folder's own; ours also takes away edit and write, as you asked.

- In a read-only chat Coder only gets: read, grep, glob, its questions to you, plan mode's two buttons and its task list. Every
  other tool (bash, edit, write, web fetch and search, the browser, the screen, helpers, workflows, connectors) is gone from its
  list, and refused in the code if it calls one anyway. Nothing of the folder's runs: no hooks, no connectors, no plugins,
  no skills. Your own ! commands, Bypass permissions, push, pull and pull requests are off too. Coder is told it is read only.
- The choice is remembered for that folder on this computer. A chat there shows a small grey **Read only** label next to its
  name; a click explains it and has **Trust this folder**, which trusts it and restarts the chat with everything from your
  next message.
- Not covered yet: the Files pane, memory and the Schedule page still need a trusted folder.
- Not tried live in the desktop app yet. Screenshots (with fakes): the question with three answers, a chat with the label,
  the label clicked. Tests: coder/test/readonly-1219.test.mjs, coder/desktop/test/readonly-1219.test.mjs.

## 2026-12-19: Coder's updates stay forced for now

Claude Code lets people pick Latest or Stable updates, or stay on a version. While Coder is in testing, everyone keeps
getting the newest agent code at once (it must carry our signature). A "Stable" choice is kept in
`docs/future-changes.md` for when there are real users. Nothing in the app changed.

## 2026-12-19: Trusted devices for Remote Control, skipped for now (your words: "Skip remote control for now")

Claude Code makes a new phone be allowed before it can steer a chat, with a Devices list and "Log out of all devices".
Kept in `docs/future-changes.md`. Nothing in the app changed.

## 2026-12-19: Safe mode, not now (your words: "Nah no rn")

Claude Code can start with every add-on (plugins, connectors, hooks) off, to get out of a broken one. Kept in
`docs/future-changes.md`. Nothing in the app changed.

## 2026-12-19: A way to report security problems, on hold (your words: "Hold this for now")

Claude Code says where to report a security problem privately; Go Farther doesn't yet. Kept in
`docs/future-changes.md`, waiting on your choice of email (or GitHub's private reporting only). Nothing in the app
changed.

## 2026-12-19: A fuller Privacy page, kept for later (your words: "No rn, note it for the future")

The Privacy page doesn't yet name xAI, mention the voice or screen control, or say how long things are kept and
whether the AI provider trains on them. Kept in `docs/future-changes.md`. Nothing in the app changed.

## 2026-12-19: The agent's code updates only when it's signed with our key

The desktop app gets the agent's newest code from gofarther.dev after each deploy. Before, it only checked that the file
matched what the site's own list said. Now it works like Claude Code's releases: each deploy signs the code with our own
private key, and the app, which carries the matching public key, installs an update only when the signature checks out. No
signature or a wrong one: the update is refused, the agent already on the computer keeps running, and the app logs one line.
The key doesn't exist yet, so for now nothing changes: the app's public key is empty and updates work as before, and the
deploy goes out unsigned with a warning instead of failing.

What you do, once (also in coder/README.md, "Signed agent updates"):
1. On GitHub, make a fine-grained token: your picture, Settings, Developer settings, Personal access tokens, Fine-grained
   tokens, Generate new token. Expiration tomorrow, only this repository, permission "Secrets: Read and write".
2. In the repository: Settings, Secrets and variables, Actions, New repository secret. Name it AGENT_KEY_WRITER and paste
   the token.
3. Actions, "make signing key", Run workflow (leave the box empty). It makes the key, saves the private half as the secret
   AGENT_SIGNING_KEY (nobody sees it) and shows the public half in the run's summary.
4. Send me the public key from that summary. I put it in the app.
5. Delete the AGENT_KEY_WRITER secret and the token.
Why not a download of the key: the repository is public, and a public repository's run downloads can be fetched by anyone
signed in to GitHub. Tests SIG1-SIG9.

## 2026-12-19: Running everything in a container, kept for later (your words: "Yes do that")

Claude Code can run a whole session, its plugins, connectors and hooks included, inside a container that sees only
the project. Coder's sandbox fences only Coder's own commands, which is also Claude Code's default. You chose to keep
the container option for later: it needs Docker, a big install, and is mostly for teams. Added to
`docs/future-changes.md`. Nothing in the app changed.

## 2026-12-19: Voice first, stage 3 built: the voice view's panels as little floating tabs (release notes 0.1.80)

Your rule, built: every option in the voice view is an icon in the left menu, and its panel opens beside it as separate
rounded tabs. Pointing shows them, a click keeps them, leaving closes them, Esc closes them; a tab with › opens its own tabs or
box beside it the same way. Near the right edge they open to the left; near the bottom they move up.
- The menu: the eye, a line, Voice, Screen control, the update icon (only when there is an update), a line, Profile (your
  photo, or your first letter on a light circle).
- Screen control (always in the menu now): "Screen control" (the green switch: the voice uses the screen itself, as the old
  button did; dimmed while App access is None), "Model  Grok 4.7 · Medium ›" (Grok 4.7 ✓ › then Low, Medium, High, Extra high,
  each with its line, as in your mock-up), "App access  Limited ›" (None, Limited, Full as three switches, one on; the one you
  click turns on and is saved at once, clicking the one on does nothing) and "Permissions ›" (Screen Recording, Accessibility
  and Microphone with Allowed / Not allowed and "Open System Settings"; on Windows the microphone only).
- Pointing at Limited: "Limited: the apps it may use · N" with one row of the apps' real icons; the mouse wheel scrolls it
  sideways, the edges fade; pointing at an icon shows its name above and a plain ✕ at its corner to remove it. The round + at
  the top right opens "Add an app: the apps on this computer": a search, each app with its icon and + (a green ✓ when it's
  already there), the open ones first, and "Choose from the Applications folder…" (the Mac's own picker; "Choose a program…"
  on Windows). Full is the same with "Full: any app, but never these · N". Every change is saved at once.
- Profile: your photo, name and email at the top; Name (a box "Your name" with Save; Enter works too), Photo (Change photo,
  Remove photo), Plan ("Free while testing"), Sign out (soft red; it is stage 2's sign-out, so the sign-in card comes back).
  No GitHub. It uses the app's own sign-in, so it works while Coder is closed; after a change Coder's sidebar shows it too.
- Coder's Settings has no Profile in the desktop app any more: it opens on General. The website keeps Profile.
- The Voice panel's rows (Voice, Speed, Volume) and their panels are floating tabs too, working as before. The update panel too.
Screenshots: the menu, Screen control's tabs, Model → efforts, App access → Limited's row, the + list, Full's row,
Permissions, Profile with the name box, the Voice panel (sent in the chat).
Not done: not tried in the real app on a Mac or Windows yet (needs a desktop build): the system picker, the settings panes and
the real icons are tried with stand-ins here. Changing App access while the voice is talking takes effect on its next
connection (the voice's tools are read again at once, but an open line keeps the ones it started with).
Tests: desktop/test/voicepanels-1219.test.mjs (15, new), test/voice-profile-1219.test.mjs (3, new); older tests changed for
the new menu (voicemenu VM1, VM3, VM7; screen-control SC3; voicefirst VF1-5, VF1-8a; settings, gloopy-merged, side-memory),
each marked "(changed 2026-12-19)".

## 2026-12-19: Voice first, stage 2 built: you sign in in the voice view, once, for everything (release notes 0.1.80)

What you'll see:
- Signed out, Go Farther opens to a dark card in the middle of the screen, as in your mock-ups: Coder's logo, "Welcome to Go
  Farther", "Sign in to start talking.", Continue with Google, Continue with GitHub, "or", your email, Continue with email, and
  the small print with the Terms and Privacy Policy links (they open in your browser). The left menu, the bottom controls,
  "Talking in" and Coder are hidden, the wave is dimmed, and the ✕ that quits stays. Nothing listens and nothing connects.
- Continue with email: "Check your email", "We sent a 6-digit code to …", six boxes. Typing fills them box by box (Backspace
  goes back), pasting the code fills them all, and it signs in by itself once the sixth digit is in (Sign in works too). A
  wrong code, a bad email or too many tries is said plainly on the card. Send a new code and Use another email work.
- Google or GitHub: your browser opens as before, and the card says "Waiting for your browser…" with Cancel. When the browser
  hands back to the app, you're in. If it didn't finish, the card says "Sign-in didn't finish. Try again."
- Once you're in: the card goes, the voice view shows as usual, Coder opens already signed in (no second sign-in), and the voice
  greets you once by first name: "Hi Chris, you're in. What are we working on today?". It's shown under the wave and said with
  one short spoken line (the cheap text-to-speech, not a voice connection), only right after signing in.
- One sign-in for the whole app: the app itself now holds it, sealed with your computer's keychain, and keeps you signed in
  between starts. The voice gets its connection with it directly, so voice mode now works while Coder is closed (the "Coder is
  off. Click its logo…" message is gone). The screen helper's model calls use it too.
- Sign out (Coder's Settings, Profile, for now; the voice's Profile later) signs out everywhere: Coder closes and the card
  comes back. After the next sign-in Coder opens again.
- Coder's page in the app no longer shows its own sign-in. Until the new page is deployed, the live page still has its own.
- Things to know: on an unsigned Mac, each update is a new app to the Mac, so the Mac may ask once after an update to let Go
  Farther read its keychain item ("Always Allow"). The Worker now passes on the name your Google or GitHub account gave, for
  the greeting; your own name from Profile wins when set.
- Tried in the app on Linux with a fake sign-in server (no email sent, no paid call): the card, a bad email, the code (wrong,
  then right), the greeting, Coder opening signed in, signing out from Coder's page, Google waiting and Cancel, a GitHub
  sign-in that didn't finish and one that did, and staying signed in after quitting and starting again. Not tried here: a
  real email code, a real Google or GitHub sign-in, and a real Mac or Windows (needs a desktop build and the new page deployed).
- Tests: `coder/desktop/test/signin-1219.test.mjs` (new), `coder/test/signin-name-1219.test.mjs` (new); older tests that
  assumed the token came through Coder's page changed.

## 2026-12-19: Only the voice uses the screen; App access's rules; the computer's apps with their icons (the back end of step 4) (release notes 0.1.80)

Built from your decisions above, the parts behind the screen (the Screen control panel itself comes later):
- Coder's chats can't use the screen any more. Their screen tools (look, click, type and the rest), what they were told about
  computer control and their "Coder wants to use Excel. Allow?" card are gone. If an older copy of a chat still asks the app,
  the app says no: "Screen control is only for the voice." The voice keeps its own screen tools, and its instructions now say
  the chats can't use the screen, so it does screen work itself and hands the chats code, files and commands.
- App access is always exactly one of None, Limited or Full. Limited is the default for someone who never chose, and anything
  else reads as Limited. Limited uses your list of apps (any other asks first); Full any app except the never-these ones.
- The never-these list now also has investing, trading and crypto apps: Robinhood, Coinbase, Kraken, Binance, eToro, Webull,
  Interactive Brokers (IBKR, Trader Workstation), Fidelity, Schwab, E*TRADE, TD Ameritrade, thinkorswim, Ledger Live, Exodus
  and MetaMask, with the password managers, banks and payment apps. A list saved before today gets them added once; one you
  remove after that is not added back.
- The app can now list the apps on the computer (on a Mac the apps in Applications and the system's; on Windows the Start
  menu's), each with its real icon, and mark the ones open now. Only the voice view can ask for them, and for App access; a
  change made there is kept with your account too. Nothing shows them yet: that is the panel, later.
- The users' guide and the README say only the voice uses the screen.
Not changed: the old Computer control section in Coder's Settings is still there until the panel replaces it (its words now
say voice mode). Tests: desktop/test/voiceonly-1219.test.mjs (new), and the old tests that had chats using the screen,
changed (each says so).

## 2026-12-19: The voice's screen helper, a model that can see the screen (built, not yet tried with the real model)

Until now the voice clicked "blind": it heard each step's words but never saw the screen. Now, when you ask the voice to do
something on the screen, it hands the task to a screen helper running on Grok 4.7, which gets a picture of the screen after
each step. It works in small steps (look, one action, look again), and it uses the very same computer control as before: only
the apps App access allows, never the blocked ones, the "Allow?" question before a new app (the voice asks you out loud and
your spoken answer counts), the 3-second countdown before anything that sends or deletes, your mouse pausing it, Esc twice
stopping it. It never types passwords or card numbers, and when it isn't sure it stops and the voice asks you.
- The voice tells you briefly how it's going ("Opening Figma now") and the result. "Stop" stops it. It stops by itself after
  40 steps or 10 minutes and says so. One screen task at a time.
- Its model and effort are its own setting, separate from Coder's: Grok 4.7 at Medium by default (Low, Medium, High, Extra
  high). Saved in the app; the Model tab in Screen control's panel (your design) can use it, not built yet.
- Its AI calls go through Coder's server like the local chats' (no key on the computer). This needs a deploy of the server
  and the page before it works in the app.
- Not done: no real run yet. Trying it once costs a few Grok 4.7 calls with pictures, so it waits for your OK.
Tests: desktop/test/screen-agent-1219.test.mjs (13) and test/voice-screen-1219.test.mjs (3), no paid call in any of them.

## 2026-12-19: The voice hears your words better, and Coder gets your exact words

Live tests heard "chat" as "cat", "cherries" as "carries" and "Go Farther" as "Godfather". The voice now tells the speech
recognition up to 100 words to listen for, each time it connects and each time you switch chats:
- A short fixed list, always: Go Farther, Coder, chat, voice, Screen control, and common coding words (commit, branch, repo,
  pull request, deploy, npm, API, TypeScript, JavaScript, React, Python, terminal, localhost, GitHub, README, JSON).
- Words it learns from you, kept only on your computer: your chat titles, folder and repository names, file names in the
  open chat's folder (the top level and recently changed files, not everything), the apps on your Computer control list and
  the apps it opened, names and code words you say in two or more messages, and your corrections: say "no, I said cherries"
  or "not carries, cherries" and "cherries" goes near the top. The most used and most recent win.
Also: when the voice sends your request to a chat, your own words (what you said since it last sent to that chat) now go
with its message, so Coder sees both. In the chat they show folded under the Voice message as "Your words, as heard".
They are left out when they say the same as the voice's message. Tests KT-base, KT-score, KT-fix, KT-said, KT-file, KT-files,
KT-main, EW-logic, EW-tools, EW-page, EW-overlay (fakes only, no paid calls). Not yet tried live with the real voice.

## 2026-12-19: Voice first, stage 1 built: the voice view is the app, Coder a window inside it (release notes 0.1.80)

What you'll see when Go Farther opens:
- The voice view comes up at once and stays up. No more double Shift (or the other key), and Esc no longer closes it. The key
  setting and the voice mode on/off switch are gone from Settings, General (Always connected stays). One ✕ at the top right of
  the screen quits Go Farther at once, the voice and Coder, with no question.
- Coder is a small window (about 420×320) at the bottom right, above "Talking in" and the chat's pills, with its own thin bar
  drawn by the app (not the page): "Coder", and – □ ✕. Drag the bar to move it, pull an edge or corner to resize; its place and
  size are kept for next time.
- – hides Coder; it keeps working. Its logo (plain black square, white Coder mark) stays where the window was, with a soft green
  glow. ✕ closes Coder: the window is gone and its chats' work stops (as quitting does), but the voice and the app stay; the logo
  glows soft light red. Click the logo to open Coder there; drag the logo anywhere first and Coder opens where you left it.
- Ask the voice for something that needs Coder while it's closed: it hears "Coder is off. Ask the person if they want it
  opened." and, after your yes, opens it (a new voice tool, open_coder).
- Updates are Go Farther's now: an update icon (arrow down to a line, small green dot) shows in the left menu only when there is
  an update. Pointing at it shows "Go Farther <version> is ready" and Download (Download from the website on your unsigned Mac),
  then "Downloading… 45%", then Restart to update (the same restart as before, quitting first). The page's own update item
  no longer shows in the app.
- The tray / menu bar icon is always there: Open Go Farther, Open Coder, Quit Go Farther.
- Things to know: while Coder is closed the voice can't start a new talk (its sign-in lives in Coder's page), so it says "Coder is
  off. Click its logo to open it, then talk." This goes away when sign-in moves into the voice view. When Coder is maximized, the
  quitting ✕ moves just below Coder's bar so it never sits on Coder's own ✕. Remote Control's "keep running when the window is
  closed" no longer changes what ✕ does: ✕ always stops Coder.
- Tried in the app on Linux (no paid calls): start, –, logo dragged and clicked (Coder reopened at the logo), ✕ (red logo, the
  page really gone), open_coder, □ and restore, the update panel with a made-up "available" status, and the ✕ that quits.
  Not tried here: dragging the bar and resizing by hand, and a real Mac or Windows (needs a desktop build).
- Tests: `coder/desktop/test/voicefirst-1219.test.mjs` (new); older tests that assumed double Shift or the old window changed.

## 2026-12-19: The desktop app becomes voice first (your design, mock-ups only so far)

Decided today, not built yet:
- The desktop app opens into the voice view over your desktop: the wave, the left menu (the eye, Voice, Screen control), the
  mic and Transcript by the wave, "Talking in" and the chat's model, effort and mode at the bottom right.
- Coder is a window inside it, small at the bottom right, like a normal window: drag its bar to move it, pull an edge or a
  corner to resize, and – □ ✕ at its top right. – hides it while Coder keeps working: Coder's logo stays with a soft green glow.
  ✕ stops Coder: the logo stays with a soft, light red glow. The logo is a plain black square with the white logo, no label;
  clicking it opens the window again. (Go Farther is the platform, Coder the coding assistant.)
- Sign-in happens in the voice view: a dark card (Google, GitHub, or email and then the 6-digit code); once in, the voice greets
  you and the home view shows. Profile and the rest move there later.
- The voice view has one ✕ at its top right, no – or □: it quits Go Farther at once (the voice and Coder), with no question.
- Rule: every option in the voice view is an icon in the left menu whose panel opens beside it as little floating tabs (pointing
  shows it, a click keeps it), never a big window.
- Left menu: the eye, Voice (Voice, Speed, Volume), Screen control, Profile (picture, name and email; Name, Photo, Plan, Sign out;
  no GitHub, which stays in Coder's connectors).
- Computer control's settings go in Screen control's panel (None, Limited, Full; the apps it may use and never; the Mac
  permissions). No more double Shift: the voice view is the app, up as soon as Go Farther opens; the voice key setting goes.
- Moving from Coder to the voice view: Profile, notifications, the theme, voice and dictation settings, computer control, the
  desktop app's options (keep running, open at login, stay awake), updates, Remote Control. Staying in Coder: chats, Pages,
  Schedule, Plugins (GitHub too), Memory, the coding permissions and settings, the panes inside a chat.
- Computer use (the screen) belongs to the voice only: the voice uses the screen and can give work to Coder's chats, but a
  Coder chat can't use the screen at all (its screen tools go). Screen control's panel: Screen control (switch), App access
  (None, Limited, Full as three switches, one on at a time; pointing at Limited shows its apps with their real icons, ✕ to
  remove, "+ Add an app" listing the computer's apps; pointing at Full shows the never-these apps, filled in by default with
  password managers, banking, payment, investing and crypto apps, each removable), Permissions (the Mac's). Apps reach
  Limited's list mainly by "Always" on the question asked when the voice first needs one (as Claude and ChatGPT do).
  "Look only" for browsers: not now.
- App updates belong to Go Farther, not Coder: in the voice view, an update icon shows in the left menu only when an update is
  available; pointing at it gives floating tabs (the new version, Download, the progress, Restart to update). Coder's own update
  item goes in the desktop app.

## 2026-12-19: Voice mode's menu rearranged (your new layout)

The menu on the left is now, from the top: the eye, one Voice icon (the sound-wave icon, a voice icon, not a settings one),
and Screen control (only while computer control is on). Pointing at Voice shows a small panel with three rows: Voice (shows
the voice's name, e.g. "Ara"), Speed (e.g. "1.5×") and Volume (e.g. "80%"), each with a › arrow. Pointing at a row opens its
own panel right beside it, level with the row: the voice model and the voices with ▶ samples, the speed slider, or the
volume slider. You can move from the first panel into that one without either closing; leaving the menu closes both; a click
on Voice or on a row keeps them open until Esc (or another click on Voice). Near the right edge both open to the left, and near
the bottom they move up to stay on the screen. The microphone and Transcript left the menu: they are round buttons at the
bottom, just left of the wave (the microphone next to it, red when muted; Transcript white when on, with a new speech-bubble
icon). They stay put and hide with everything else when you use the eye. The guide says so too. Tests VM1–VM8 (rewritten for
the new layout), and the voice tests that clicked the old Transcript and microphone icons now click the bottom buttons.

## 2026-12-19: Voice mode's menu on the left (your design A)

Voice mode's own controls moved into a menu at the left edge of the screen: a column of icons (the voice, speed, volume,
Screen control, Transcript, the microphone, and an eye). Pointing at an icon shows its panel (the voice panel has the voice
model and the list of voices with ▶ samples; speed and volume have their sliders); moving away hides it; a click keeps it open
until another click or Esc. The eye hides everything but itself (the wave and both shades too) while you keep talking; then you can drag the eye anywhere on the screen, and a click without dragging brings everything back. Where you leave it is kept for next time, and when everything comes back the menu opens around that spot, kept on the screen: near the right edge its panels open to the left, near the bottom they move up to fit, and the side shade follows the menu (left edge, right edge, or none in the middle). The menu can be dragged when it's showing too: grab any icon or its bar and drop it anywhere, same rules at the edges; a press without moving is still a click. Only the chat's own controls at the bottom stay put. The chat's
own model, effort and mode stay at the bottom right, with "Talking in <chat>" now just above them (lined up on the right)
instead of in the middle. A soft shade from the left edge sits behind the menu, as the bottom has one. The guide and the voice's own instructions say "the menu on the left" now. Tried on the test app
(screenshots sent); tests VM1, SC3 and the voice tests that clicked the old buttons.

## 2026-12-19: Computer control: stricter safety rules, tried on GitHub's real Mac and Windows

Computer control (chats and the voice using the mouse and keyboard) now follows these rules. Each was tried on GitHub's real Mac
and Windows machines with the test buttons' suite "rules" before and after.

- Terminals: answering Allow when Coder opens or clicks in a terminal no longer lets the next typed text run. Every typed text
  or key press in a terminal still asks. Windows' Run box, Explorer's address bar and Windows Search now ask the same way, and
  WSL, bash, Windows Terminal's own process names and the Mac's Shortcuts app count as terminals.
- The Windows key is never pressed (win+r, win+x and the rest open the Run box and system menus), nor cmd+space (Spotlight) on
  a Mac.
- Open app takes an installed app's name only: a file path, a script (.bat, .command, .app…) or a web address is refused.
- When Go Farther's window is in front, a typed step brings back the app it last really worked in, by that running app, after
  checking it is still allowed. It never opens an app by a name it was given, and forgets it when the turn ends.
- Sending: pressing Return (or cmd/ctrl+Return) outside a terminal, typing a text that ends with a new line, and clicking a
  listed Send button by its place now get the 3-second countdown. After the countdown the app in front is checked again; if it
  changed, nothing is sent.
- Stop: after Esc twice, the voice key or Stop on the tag, no chat uses the computer (not even one waiting its turn) until you
  say to go on: a new message in a chat, Resume on the tag, or speaking to the voice.
- A chat that went quiet for 2 minutes now lets the next one go on time, and the mouse move that hands over the turn doesn't
  pause the next chat.
- If the list of windows can't be read, no picture of the screen is sent (blocked apps couldn't be greyed out).
- On Windows the Limited list and your Allow answers go by the app's own name, never its window title (a file named Excel.txt
  in Notepad was counted as Excel).
- On a Mac, a click on the menu bar, the Dock or a menu bar icon is named as that and asks first, even on Full; blocked apps'
  menus and panels are greyed out too.
- Voice: "allow" and "go on" count only when you spoke after the question. The voice window has to send when it last heard
  you; until it does, the voice can't answer those questions. Its stop now ends when you speak to it again or press Resume.
- On a Mac, the buttons list now also asks apps built on Chrome (Slack, Discord, VS Code and other Electron apps) for their
  page's buttons, so a Send button there can be found by name.
- The numbers (2 minutes idle, 10 minutes in line, 3-second countdown, Esc twice within 0.8 s, 4,000 characters, 30 s look,
  300 buttons, 15 s a step) are in the users' guide (/docs, Computer control) and the README.

Not changed: a long text already being pasted can't be stopped halfway (a paste is one action); a stop or a mouse move just
before it still stops it. A click by its place on a Send button that wasn't listed first gets no countdown, and VS Code's
built-in terminal can't be told apart from the editor.

Results on GitHub's real machines after the change: every rule held on three Macs (macOS 15 and the latest) and on Windows,
except the halfway paste above. Normal use still works: the Mac's 38 TextEdit checks and Windows' 34 Notepad checks all passed.

Tests: desktop/test/computer-rules-1219.test.mjs, and the real-screen checks in desktop/test/computer-rules-live.mjs.

## 2026-12-19: Voice: safety and reliability fixes, each tried live first (for the next build)

Each was tried live on the test app with real Grok Voice before it was changed, and again after (recorded):
- A spoken "yes" now answers only the question the voice finished saying to you (or read from the chat and asked). Before, if
  you answered a step on the card and Coder asked the next one, a "yes" said before the voice told you about it allowed the new
  one. Now the voice is told the question was already answered and asks about the new one.
- A spoken "yes" is never "always": on the browser-access question it now allows the site once (it had saved the site for good).
- Noise (a cough, a hiss) no longer shows "Connection problem": when nothing comes back from Grok, the app first checks with
  Grok, and only no answer to that is a dropped line.
- Esc twice closes voice mode, as the guide says (one Esc did). While the voice uses the screen, Esc twice stops that first.
- Two things sent to the chat back to back: both results are told ("The first printed cherries, the second grapes"); before,
  only the last was.
Tried and not seen: the check-in flag cancelling a result, the voice following an instruction hidden in a file (it refused),
a reconnect loop with Grok blocked, two internal counters drifting. Left for your Mac: the double-Shift key after allowing
Accessibility, Option+Space as the fallback, and which window gets the keyboard after clicking a voice button.
Tests VF-heard, VF-net, VF-esc, VF-both and voice-1217's Esc test.

## 2026-12-18: Voice tells you when the internet drops (release notes 0.1.79)

Found in the voice tests: with the internet cut mid-call, what you said went nowhere and nothing told you. Now, once you stop
talking, if nothing comes back from Grok within 8 seconds (its keep-alive pings don't count), the line is dropped and the
message line above the wave says "Connection problem. Check your internet." Talking again connects again and carries on the same
talk; the message goes away once it is connected. While the internet is down it doesn't keep trying by itself (also with Always
connected), only when you talk. And with no internet at all, the message says that instead of "sign in". Tried live on the test
app three times (internet cut in the voice window): the message came, and after the internet came back "Ten. That was the one
right before you cut out." In the first try the message stayed up after reconnecting; it cleared in the next two, cause not
found. Test VF-net.

## 2026-12-18: Three more voice limits tested on the test app (recorded)

- Always connected, nobody talking: the line hung up 5 min 10 s after the last thing said. Pass.
- The internet cut in the middle of a call: what the person said while it was cut was lost with no message, and the same line
  worked again once it came back. Not fixed yet: the app doesn't notice a dead line, and with no internet at all it would say
  "Voice couldn't connect. Open Go Farther and sign in.", which blames the sign-in.
- A 35-minute call, talking every 4 min: xAI closed the first connection at about 13 minutes (no message from xAI); the app
  reconnected by itself in 1.4 s and carried on the same talk (at the end it still knew the first check). The second connection
  ran 22 minutes with no problem. The app's own 30-minute cut wasn't reached live (covered by the automated tests).
About 43 more voice minutes.
## 2026-12-19: Secrets checked before Coder commits or pushes

Copied from Claude Code's security-guidance plugin, which checks each commit and push. Before Coder runs `git commit` or
`git push` (or pushes with push_branch / Create PR), the lines it would add are checked for keys and tokens with the free
checker Coder already had for memory (no AI call, nothing paid). If one is found, nothing runs and a card asks you, in the
same style as the other asks in the chat: the file and line, the kind of key, and the key hidden as its first 4 characters
then ••••. "Remove it" tells Coder to take it out and try again; "It's fine, continue" lets that one commit or push run
once. It asks in Auto too; in a scheduled task, with no one to answer, the commit or push is not run and Coder is told why.
Made-up keys in examples and tests are left alone: on this repository's last 200 commits (and all 867 in the copy) it
flagged nothing. One difference from Claude Code: its check is an AI review that never stops anything; ours is a free
pattern check that stops and asks, as you asked. Screenshot of the card: shown in the chat. Tests: secret-commit-1219.

## 2026-12-18: Voice tests on the test app; the "sent" fix done again (release notes 0.1.78)

Testing the 0.1.77 change live on the test app: right after handing work to the chat the voice said "Sent, I'll tell you when
it's in" (good), but when the chat finished it said the same line again instead of the result. The "only sent" note in the
tool's answer stayed in the talk and won. Now the tool's answer has no note; the voice's instructions say handing over isn't
doing it, and the report that comes back says the wait is over. Re-tested live: "Passed it to Coder. I'll flag you when it
lands", then "All good: the sleep finished and it printed all good". Tests VF-sent, VF-retell.
More voice tests on the test app (recorded): mute (nothing heard while muted, "Loud and clear" after); reopening the bubble picks
the same talk back up on xAI's side ("Banana. That's all you asked for"); one call kept up over 6 minutes with Always connected
(the old 5-minute cut is gone); a 47-second message heard whole and answered right; Screen control on goes straight to the
screen (open_app2), asks "Allow?", and says plainly when the screen can't be used. Found and fixed: Grok Voice added a stray
"<ignore_this/>" to short answers, shown in the Transcript (now removed; test VF-tag). Seen, not changed: the voice checks in
about 12 s after each answer when nobody talks; "Don't save anything" was heard as "Don't say anything" and it saved to memory.

## 2026-12-18: Screen control button in voice mode (release notes 0.1.77)

Your design: a "Screen control" button under the wave, between Auto and Transcript. On (white, like Transcript), the voice uses
the screen itself (looks, clicks, types) for what is on the screen, instead of handing the job to the chat; code, files and
commands still go to the chat. Off, it works as before (the chat first). It shows only when computer control is on in Settings,
and it is off each time you open voice mode. The words "Screen control" show when there is room; on a smaller screen (1280
wide) only its icon shows, so Transcript stays on the screen. Tried live on the test app: the voice got the "use the screen"
instructions when on and lost them when switched off. Tests SC1-SC3. Not yet tried on your Mac with the screen itself.

## 2026-12-18: The voice said "done" before the chat had done it (release notes 0.1.77)

Your test on your Mac (0.1.76): you asked the voice to open TextEdit and type lines. It handed every step to the chat, and the
end result was right. But a second after handing over the second line it said "There it is. Two lines down now", and "Done,
third line added", before the chat had typed anything. Now a request handed to the chat comes back to the voice as "only sent,
nothing done yet", and its instructions say handing over is not doing it: it says "sent" and tells you it's done only when the
chat reports back. Test VF-sent.
Also seen: the voice used the chat for every step and never typed itself, so the typing fix of 0.1.76 wasn't used. That is how
it is built (the chat first, its own screen control last).

## 2026-12-18: Computer control by voice on your Mac: four fixes (release notes 0.1.76)

From your own try on your Mac (voice + TextEdit). What went wrong, in plain words:
- Opening TextEdit by voice worked, but typing into it was refused: "That is Go Farther's own window". Talking to the voice puts
  Go Farther in front, and computer control never types into Go Farther. Now, when Go Farther is in front, the app the voice was
  just working in (TextEdit) is brought back first, and the text goes there. Test AD-front1.
- After you moved the mouse (that pauses computer control), you said "go on", and the voice was told "Nothing was paused" as a
  failure, so it gave up and handed the job to the chat. The pause had already ended by itself. Now that answer says "carry on".
  Test AD-resume1.
- "Open System Settings" for Screen Recording opened a list without Go Farther on it: the Mac lists an app only after it has
  tried to record. The button now tries first, then opens the list (same for Accessibility). Test AD-settings1.
- Restart after an update did nothing on your Mac: the updater closes the windows before it says the app is quitting, and with
  voice mode on the window hid itself to the menu bar instead of closing. The app is now told it is quitting first. Test U-quit1.
Also heard: the voice heard "Go Farther" as "Godfather" once (that is the speech recognition, not fixed here).

## 2026-12-18: Voice at full use, tested live; two fixes (release notes 0.1.73)

Tested on real Grok Voice: changing the chat's mode and effort by voice, a plan made and approved by voice ("yes, go ahead"),
saving to and reading from memory, asking which chats run and what another chat did, a file approval answered by voice, and
stopping a running command by voice. All worked. Two things were wrong and are fixed:
- A plan waiting for approval reached the voice as only "its plan is ready", so it said "still drafting". The plan's own text
  now goes with it (the page's chat state carries it; voice-logic reportBlock).
- A file approval reached the voice as "What it wants: readme.md", right after the plan was approved, and the voice said "going
  ahead" instead of asking. Now it says what kind of step it is and that it waits for a yes or no. Test VF-9.
About 10 more voice minutes (about 42 in all today).
Re-test on the new code: the plan is now told ("The plan would create notes.txt with just the word sunny … Want me to approve
it?"). The file approval right after it was still retold as "It's in": the voice's instructions now say it is a new step that
waits for a yes or no and give the question to ask ("It wants to create the file wind.txt. Okay?"); re-tested, it asks, and "yes"
allows it (release notes 0.1.74). Seen, not fixed: right after a plan renames a chat, the voice once looked the chat up by its old
name (it found it on the second try). About 13 more voice minutes (about 55 in all today).
Then the rest: a Coder task asked in Spanish (answered and done in Spanish, the file made), two other chats needing approval at
once (each said once, the chip shows the newest with its key, both marked "needs you" in the picker, "which chats need me"
answered right). Two fixes (release notes 0.1.75): xAI's idle timer still fired while Coder worked though it had been told off,
so the check-in it starts is now cancelled; and asked to change its voice or talk slower, the voice promised to and couldn't
(no tool for it): it now says the person sets them under the wave. About 3 more voice minutes.

## 2026-12-18: Audit fixes, one by one (on a branch; the details stay private because this repository is public)

1. GitHub-event Schedule tasks: a repository is now checked against the person's own GitHub login when a task is saved. Test GA9b.
2. Computer control and terminals: typing or pressing keys in a terminal is asked about every time, with the text shown (tests CS1–CS5; release notes 0.1.72).
3. Coder's browser opens web addresses only (http, https); a file the person opens in the pane themselves still works. Tests BS1–BS4.

Then the rest of the audit (58 findings in all; the owner skipped the 5 about the phone app), done by six helpers and merged
on this branch, each with tests (worker-audit-1218, page-fixes-1218, audit-agent-1218, auditdesk-1218, auditfix-1218b,
workflow-audit-1218):
- **Server:** stricter checks on saved GitHub-event repositories; counts kept safely when requests arrive together; dictation
  counted by the recording's size; the desktop's AI calls pass only the fields Coder uses and no longer risk the Worker's
  memory; a limit per address and per hour on sign-in codes (emails outside CODER_USERS see the same screen, but nothing is
  sent); Remote Control answers can't both win; a list and remove route for this account's computers (no Settings screen yet).
- **No voice or dictation limits for now** (owner: "i dont want voice limit … later on i will add limits on usage"; "no limit
  per day rn"). Use is still counted per day; the Worker variable CODER_VOICE_LIMITS=on turns the caps back on.
- **Page:** text after a web address in answers is kept; long emails wrap on the sign-in card; a step's label is escaped; no
  emoji; /docs follows Dark; "Open in" doesn't wrap.
- **Agent:** computer control follows Manual (asks once per app per turn) and Auto (each step goes to the checker); deny rules
  hold for wildcards, diff --from-file and git's rev:path forms; du/readlink/realpath outside the folder ask; background
  request files are private (0600). The prompt suggestion stays on (owner, 2026-11-17), its tests no longer trip on it.
- **Desktop:** the browser pane grants sites no mic, camera, location or other permission and sends nothing to other apps; the
  voice bubble can't turn itself back on after a quick close; a voice connection ends after 30 minutes or 5 quiet minutes with
  Always connected (talking reconnects); stops and pauses are per chat; a send or delete step is cancelled if the person took
  the mouse during its pause (found by the Mac test button); voice can only allow the app it was just asked about; blocked
  apps are caught by their id too; Esc twice works while pasting; cloning keeps the picked branch and the GitHub login (broken
  since 2026-11-11); the tray icon ships with the app; file paths checked properly (other drives, links); a one-time scheduled
  task is kept until it runs; a crashed runner answers at once.
- **Workflows:** a desktop release is published only from main; the live deploy and the delete buttons only from main;
  public logs show counts and shortened ids only; "delete accounts" keeps the voice samples; the deploy uses a pinned wrangler;
  delete-old-stuff needs "DELETE OLD APP", deletes listed buckets only and fails on anything left; a live deploy that doesn't
  answer fails; read-only token by default.
- **Live test after the deploy (2026-12-18):** a GitHub-event task for a repository GitHub doesn't show you was refused by the
  server, but the Schedule page still showed it Active with no word, and the refusal also dropped the person's other
  GitHub-event tasks. Now the other tasks are kept and the task says "Not watched: GitHub shows you no repository …". Test GA9e.
- **Waiting on the owner:** a signing key for agent updates; a GitHub "production" environment for the live secrets; separate
  secrets for the test copies; whether closing the window should hide the app (voice mode on); the bucket list file before
  delete-old-stuff is pressed again; a Settings screen for the computers list.

## 2026-12-18: Voice mode live test on real Grok Voice; two bugs fixed (on a branch, needs a desktop build)

Tested the desktop app's voice mode live (about 21 voice minutes, recorded on video): basics, interruptions, silence, long
tasks, chats, spoken approvals and settings. Most checks pass. Two real bugs found and fixed:
- **A retell the voice never said (until ten seconds later):** the app asked for the retell and, 30 ms later, re-armed the idle timer
  with a settings update; xAI drops a response request that a settings update follows at once. The update now waits until the answer
  has started (4 s at most), and news that arrives while the voice is busy is said once it is quiet. This was why approvals and
  "done" reports came late, or stale.
- **Switching to a chat that waits for you:** the voice said it was running, and "yes" went to the chat as a typed message. Now the
  chat's approval or plan is asked out loud after the switch.
Tests: `coder/desktop/test/voicefix-1218.test.mjs` (new) and the two overlay idle tests updated; all 339 desktop tests pass.
Then the rest of the found bugs were fixed too (same day):
- A cut answer keeps its words and ends in "…" (a long one cut off was missing from the Transcript altogether).
- The first words after the line reconnects are kept (the microphone's start is held while the line connects, up to 8 s).
- The idle check-in no longer fires while Coder works: "timer off" now waits for the end of an answer and is said again after each
  one, because xAI re-arms the timer after every answer.
- **The ▶ samples and the voice's spoken report lines never worked:** xAI answers its text-to-speech with raw audio bytes, our server
  expected JSON. This one is on the Worker (needs a deploy of gofarther.dev, not an app build). New test VL7.
- The sidebar label has a gap from the title; the volume and speed sliders sit above the "Talking in" name.
Release notes for the next build (0.1.71) are in `coder/desktop/release-notes/0.1.71.md`.

## 2026-12-18: Computer control tested at its limits on GitHub's real Mac and Windows; 10 bugs fixed (on a branch, needs a desktop build)

- **What was tested:** a new "limits" run of the Mac and Windows test buttons (pick suite "limits" or "both";
  `coder/desktop/test/computer-limits-live.mjs`). It drives the app's own code the way the app does, safety rules included:
  the real overlay (border and tag), the real watcher of your mouse and Esc, a chat's own path for the "Coder wants to use X.
  Allow?" answers and Plan mode, and a test app with a text box, a field that refuses paste, Send / Delete buttons, a scroll
  box, a drag pad and 400 buttons. About 170 checks on each system: every action at its edges (off-screen points, 2,500
  characters, emoji, Arabic, Japanese, Hindi, quotes and backslashes, bad key names, 50-line scrolls, drags across a window's
  edge), None / Limited / Full, Allow once / Always in this chat / Deny, the 3-second pause and its Stop clicked with the real
  mouse, one chat at a time, Esc twice, moving the mouse, Coder's own window, blocked apps, Plan mode. Screenshots of the
  border, the tag, the pause, the drawing and the Allow card are kept with each run.
- **Fixed (found by the run):**
  1. Windows: emoji and other alphabets arrived garbled ("こんにちは" became "πüôπéô…"), and the read-back didn't notice.
  2. Windows: everything Coder saw of the screen was grey (its own overlay was being covered as "Go Farther's window").
  3. Off-screen points were clicked at the screen's edge instead of being refused.
  4. A drag's drop point wasn't checked: it could drop onto Go Farther itself, and an unlisted app didn't ask.
  5. Coder pressing Escape twice in an app stopped computer control itself.
  6. Mac: the glowing border's bottom edge was off the screen (the window was pushed below the menu bar).
  7. Mac: a 50-line scroll went no further than a 5-line one.
  8. Windows: apps built like a web page (Slack, Teams, VS Code) showed no buttons the first time.
  9. The words beside a circle or arrow ran off the screen near an edge.
  10. Windows: Resume on the tag did nothing on a real click (the click's press never reached it); it now acts on the release
      too. After this, the limits run passed every check on Windows (168 of 168) and on all three Macs (168 of 168).
  Smaller: "clear" could leave the last letter on a Mac; a blocked window is named as listed ("Credential Manager", not
  "Windows Explorer"); no app in front on a Mac gave "Invalid index".
- **Not fixed, for you to decide:** on a Mac the buttons list can't see inside Chrome / Electron apps (Slack, VS Code), and a
  field there that refuses paste isn't noticed (System Events can't read them; it needs a different way to read the screen).
  Look issues, design unchanged: on a Mac the tag sits over the middle of the menu bar; clicking the tag's Stop or Resume on a
  Mac brings Go Farther to the front, so Coder's next typing is refused until it clicks back into its app; an arrow pointed at
  the very top corner is drawn above the screen, out of sight (its label now stays on the screen: that was cut off and is
  fixed); on Windows' blue wallpaper the blue border is hard to see; the chat shows "0 running tasks" above the Allow card.
- **Release notes:** `coder/desktop/release-notes/0.1.70.md`. The fixes are in the desktop app and its helpers, so they reach
  people with the next desktop build.

## 2026-12-18: Voice mode checks in once, gives progress updates, and says developer words right (on a branch, needs a desktop build)

- **Checks in once (your decision: Grok's built-in feature):** when the voice is done and you say nothing for about 10
  seconds, it checks in once in its own words ("Anything else?", "Still there?", varied). Stay quiet about 7 seconds more and
  the paid line closes quietly; the bubble stays open and talking reconnects. Only one check-in each quiet stretch: the app
  turns Grok's timer off after the first and back on when you next talk. No check-in while Coder is working on something you
  asked by voice, while muted, or right after a "needs you" line. "Always connected" works as before.
- **Progress updates (you approved):** when the voice hands work to Coder it says one short line first ("On it"). If Coder is
  still working after 30 seconds, the voice says what it is doing right now in plain words ("Still on it, it's editing the
  login file", "It's running the tests now"), then about every 30 seconds, at most four times, then quiet until it finishes.
  It never talks over you or itself (that update is skipped). They stop when Coder finishes (then the usual retell), when you
  mute, switch chats or say "stop updating me". The app builds these lines itself from Coder's latest step and has Grok say
  them word for word, so no extra AI answer is paid for.
- **Says developer words right (you approved):** codes, versions and error codes clearly ("P R four-two-one", "error
  five-oh-three"), ordinary numbers natural, and code is summed up instead of read out. A small pronunciation table goes to
  Grok's built-in `replace` (npm "N P M", JSON "jay-son", SQL "sequel", README "read me" and so on); the Transcript keeps the
  normal spelling.
- **To check live:** that Grok sends its idle event (`input_audio_buffer.timeout_triggered`, as its reference says) and when
  it fires after a long answer; that turning the timer off works; how the updates and the pronunciations sound. If the event
  name differs, the app also catches a check-in from Grok's answer itself.
- **Tests:** `coder/desktop/test/voiceidle-1218.test.mjs`, `voiceprogress-1218.test.mjs`, `voicesay-1218.test.mjs` (a fake
  line and a fake clock, no AI call, no paid run).

## 2026-12-18: Voice mode knows when you cut it off (on a branch, needs a desktop build)

- **What was wrong:** when you started talking over the voice, its sound stopped, but Grok was never told. It thought you
  had heard its whole answer, so it could carry on as if you knew things it never got to say.
- **Now:** the moment you talk over it, the voice stops and the app tells Grok exactly how much of the answer you heard
  (measured from what was really played through the speakers, not what had arrived). If Grok was still making the answer,
  the app tells it to stop first. Any sound of that answer arriving late is thrown away. This is how OpenAI's and Google's
  voice modes handle it, and xAI's line uses the same messages.
- **The Transcript:** the voice's line is cut to about the part you heard, ending in "…", so it matches what was said.
- **Not changed:** the "<chat> needs you." lines are never cut on Grok's side; they still go quiet when you talk, as before.
  If nothing was playing, nothing extra is sent.
- **To check live:** that xAI accepts the cut message (`conversation.item.truncate`) and sends each answer's id with its
  sound. If it doesn't, nothing breaks: the voice just stops like before.
- **Tests:** `coder/desktop/test/voicecut-1218.test.mjs` (a fake line, no AI call, no paid run).
## 2026-12-18: Computer control types by pasting, not key by key (on a branch, needs a desktop build)

- **What you saw:** on GitHub's real Mac, Coder typed "hello" and the Mac's automatic capitals made it "Hello". Smart quotes,
  dashes and autocorrect would change code or commands the same way.
- **Now:** when Coder types into an app, it puts the text on the clipboard, presses cmd+v (ctrl+v on Windows) and then puts
  your clipboard back as it was (on a Mac every kind of thing on it: text, pictures, files; on Windows every format). If you
  copy something yourself in that moment, yours is kept. Other agents (Open Interpreter, Agent S) paste for the same reason.
- **Keys still used:** for shortcuts (the key step), and as the fallback when a field refuses paste. A newline at the very end
  still presses Return, so "search words + Return" still submits.
- **Checked after:** Coder reads the field back (the screen-reader side of the Mac and Windows; never a password field). If it
  doesn't hold what was typed, Coder is told plainly: "the field now shows: …". If the field can't be read, nothing is added.
- **New option:** clear, to empty the field first (select all, delete). Off unless Coder asks for it. The voice has it too.
- **Live test (free, GitHub's own machines):** the Mac test now leaves the Mac's automatic capitals, smart quotes and smart
  dashes ON. On macOS 15.8 and 26.7 (38 checks each) and Windows Server 2025 Notepad (34 checks), all passed: "hello from
  Coder" reads back with a small h, and `say "hi" -- don't change` reads back with straight quotes and the double dash; the
  field read back matched; the clipboard (text plus a second kind of data) was back after every type step; clear replaced
  the whole text. Runs: Mac https://github.com/canias7/isibi-app/actions/runs/50199070178, Windows
  https://github.com/canias7/isibi-app/actions/runs/50199067063.
- **Found while testing:** in one Mac run GitHub's machine refused the Mac's keyboard helper (a permission box was up), so
  cmd+v failed and the test's clipboard was left holding Coder's text. Fixed: the clipboard is now put back even when the
  paste key itself fails. The same run's other failures were the machine's (the buttons list failed before any typing); the
  next run passed.
- **Desktop build:** yes (release notes 0.1.69). Tests: `coder/desktop/test/ccpaste-1218.test.mjs`. No AI call, no paid run.

## 2026-12-18: Computer control tested on a real Mac (GitHub's Mac machines; on a branch, nothing deployed)

- **What:** a new test button, "Test on Mac" (`.github/workflows/test-mac.yml`), the Mac twin of the Windows one. It opens
  TextEdit on GitHub's own Macs and drives it with the app's real Mac code (`computer-mac.jxa`, run through `osascript` the
  same way the app does), with the app's real screen feed. Free: the repository is public.
- **What it does:** logs the macOS version, the screen and its scale, and the permissions; opens TextEdit with a new
  document; lists its buttons and fields (the text area and the menu bar, File, Edit, Format…); clicks into it, types
  "hello from Coder", cmd+a, reads it back (cmd+c, then the clipboard); adds 80 lines and scrolls; drags to select part of
  the first line; takes frames before and after typing; closes TextEdit by clicking the save box's "Delete" button, found by
  its name. Frames and the log are kept with each run.
- **Result:** all 28 checks passed on macOS 15.8 and macOS 26.7 (the newest), with and without extra permissions added.
  GitHub's Macs already allow Accessibility and Screen Recording, so the Mac code needed no fix.
- **Found:** the Mac's automatic capitalization turned the typed "hello" into "Hello". That's the Mac's own setting, not
  Coder: on your Mac too, text Coder types can be changed by it. The test turns it off so it reads back exactly.
- **Not covered:** GitHub's Macs have a 1024x768 screen at scale 1, so a Retina screen (scale 2) wasn't tried. macOS 14
  machines are retired on GitHub.
- **Tests:** a new small one (`coder/desktop/test/maccc-1218.test.mjs`). No AI call, no paid run.
## 2026-12-17: The voice talks like a coworker, without code marks (on a branch, needs a desktop build)

- **What happened in your live test:** the voice said "Coder finished its turn. This folder has six items: a couple of
  hidden ones like `.coder` and `.git`, plus ...", with code marks around the file names in the Transcript.
- **Why:** the report the app hands the voice started with the sentence "What happened: Coder finished its turn.", and the
  voice repeated it. Nothing told it to leave out code marks either.
- **Now:** the report only carries a short label ("STATUS: done"), and the voice's instructions say never to announce
  status and to lead with the result like a coworker ("Done.", "Got it,", "Okay, so", not always the same word). They also
  say no backticks, asterisks or other code formatting, and file names as plain words. On top of that, the voice's own words
  are cleaned of code marks (backticks, bold markers, headings, bullets, links) before they are saved and shown in the
  Transcript; file names like a.md and .git stay as they are.
- **Desktop build:** yes, this is in the desktop app (release notes 0.1.69). Tests: `coder/desktop/test/voicenat-1217.test.mjs`.

## 2026-12-17: Voice mode tells you Coder's real answer (on a branch, needs a desktop build)

- **What happened in your live test:** you asked the voice to list the files. Coder ran one command and answered with the
  list in the chat, but the voice said "Coder finished its turn, in Just reply with the word ready. It didn't actually
  produce the file list though".
- **Why:** Coder's final answer is saved as the turn's last step of its own kind, and the page only looked at the words Coder
  writes between steps. So the voice got no answer at all, and guessed.
- **Now:** the voice gets the answer of the turn its own message started: the app remembers what the voice sent, the page
  finds that message in the chat and Coder's final answer after it, waiting a moment for it if needed. If an earlier turn
  ends first (the voice's message still waiting in line), nothing is said until the voice's own turn ends. If there truly is
  no answer, the voice says so plainly (no answer, stopped, or couldn't be read) instead of guessing.
- **Also:** the voice no longer reads out the name of the chat you're already talking in; only another chat would be named.
  The chat's earlier answers that the voice gets when you switch to a chat now include Coder's final answers too.
- **"Question:" at the start of your first line in the Transcript:** that isn't added by Go Farther; it came back that way
  from xAI's own transcription of what you said. Left as it is.
- **Tests:** new ones on the page's side and the app's side, made from your test's chat. No paid call.
- **Release notes:** a new 0.1.68. **Needs a desktop build**, then a live test with you.

## 2026-12-17: Voice mode's talk stays in the bubble; the voice messages the chat like another chat does (built on a branch, not deployed)

- **What you asked:** "keep the transcript but that doesn't go into the actual chat", and then: you talk with the voice, and
  when it's done the voice talks to the chat, shown the way a message from another chat is, "from both sides".
- **Now:** you talk with the voice freely; that talk stays in the bubble (the Transcript pill and its view are as they were).
  When you want something done, the voice sends the chat its own message. In the chat it looks like a message from another
  chat: on the right in the purple bubble, named **Voice**, with a round black badge with a small sound wave where a chat's
  message has Coder's logo (no link, the voice isn't a chat). Coder's answer shows under it, and comes back to the voice,
  which tells you in a sentence or two. It is never shown as your own grey message.
- **Coder reads it** as passed on by the voice: you asked for it out loud, so the work goes ahead, but it is no approval
  (approvals are still asked out loud), and a slash command in it is only text.
- **Gone:** the folded "Voice chat · N min" item that was added to the chat when the bubble closed. One saved by an earlier
  build is no longer shown. Closing the bubble still keeps a short summary for the next talk, in voice mode's own files.
- **Also changed:** the guide at /docs, README, future-changes; release notes in a new 0.1.67 (0.1.66 was being built).
- **Screenshot:** a chat with the voice's message and Coder's answer, light and dark.
- **Needs a desktop build** (the voice's files changed), then a live test with you.
## 2026-12-17: Computer control tried on a real Windows screen (two fixes; on a branch, needs a desktop build)

The Windows test button (Actions, "Test on Windows") has a new part: computer control on a real Windows screen. It opens
Notepad and drives it through the app's own code and the real Windows helper, exactly as the desktop app does: lists its
buttons and fields, clicks into it, types "hello from Coder", presses ctrl+a, scrolls, drags, takes frames before and after
typing, reads the text back, and closes Notepad. The frames and a log are kept with each run. You can press it with
"only: computer" to run just this part. No AI call. Built on the branch `helper-wincc-1217`; not merged or deployed.

It found two real problems, now fixed on the branch (they reach people with the next desktop build):

- **The buttons list was empty on Windows.** Windows' .NET copy of its accessibility list saw Notepad as two blank boxes: no
  text area, no menu. The helper now asks Windows' own accessibility service (the one Narrator uses), and now finds the text
  area, the File/Edit/Format/View/Help menu, the window buttons and the Save / Don't Save / Cancel buttons, all in the right
  places. The old way stays only as a backup.
- **The screen feed missed small changes.** Typing a few words or scrolling Notepad changed the screen too little on
  average, so the feed said "nothing changed" and the model would not have seen its own typing. Now a few spots changing a
  lot also count. A blinking cursor still doesn't.

Last run: all 23 checks passed. The runner's screen is 1024x768 at 100% scaling, and it can't be made bigger, so frames
there stay 1024x768 (the app never enlarges; on a bigger screen they shrink to about 1372 wide). High-DPI scaling couldn't
be tried there; the scale factor is logged.

## 2026-12-17: Voice mode talks in one chat at a time (built on a branch, not deployed)

Your seven decisions for voice mode, built on the branch `helper-voicechat-1217` (on top of computer control). Not merged or
deployed; no paid voice call was made (the voice was faked in the tests).

- **On by default.** On a Mac, the first time you tap Shift twice, the wave explains in one line why it needs the Mac's
  Accessibility permission ("It only lets Go Farther notice two taps of Shift; nothing you type is kept."), with Allow and
  Not now. Allow opens the Mac's own prompt.
- **One chat at a time.** The voice talks in the chat open on screen, or "New chat" if none is. Everything you say goes to
  that chat and the voice reads you only that chat's answers and approvals. To act on another chat you switch first; it can
  still look things up (list chats, read a chat, your files, memory) without switching.
- **The picker,** as your mockup: "Talking in <chat> ▾" above the wave ("Talking in" dim). The menu: New chat ⌘N, a line,
  "Recent", your 5 newest chats ⌘1–⌘5, a ✓ on the current one, dim "working" or "needs you". Saying "switch to the login
  fix" works too: the app finds the chat by its name. On a switch the voice gets that chat's last 12 messages and new
  instructions, so it knows where things stand.
- **The pills on the right** (model, effort, Manual/Plan/Auto) belong to the picked chat; for New chat, what the new chat
  will use. Changing them never changes the message box or another chat.
- **Other chats:** only "needs you" is announced, as a small line above the wave, "<chat> needs you · Switch ⌘N" with an
  amber dot, and the voice says it once. Chats finishing or failing elsewhere stay quiet. "Stop telling me about X" quiets X
  until you close the wave.
- **Sidebar:** the picked chat says "Voice chat in progress" under its name while the wave is open. When you close it, a
  "Voice chat · N min" item with what you both said is added to that chat (folded; click to read).
- **xAI:** pinned to grok-voice-3.0. Chat names, "Coder" and folder and repo names are sent as key terms so they're heard
  right. Starting again within 30 minutes picks up the same conversation; after that, our own short summary. Approvals stay
  spoken, never shown.
- **It talks naturally** (your "instead of the ai just reading it, talking naturally like summarizing"). When the chat
  finishes, the voice tells you what happened in its own words, like a person reporting back: one to three short
  sentences, the result first ("Done, the tests pass now."), no code, file paths, lists or headings unless you ask, and
  "want the details?" only when it matters. Approvals, problems and plans the same: the gist, then a question. Say "read it
  exactly" to hear the answer word for word. It talks in your language. Coder's answer is handed to the voice clearly
  marked as Coder's report to retell, not as words for it to say, which is what made it read things out before. A chat
  that finished or failed is now retold by the voice instead of a robot line read out.
- **Also changed:** Settings, Voice mode text; the guide at /docs has a new Voice mode section; README; future-changes;
  release notes for 0.1.66.
- **Screenshots** of the real bubble: plain, picker open, needs-you line, New chat.
- **To check with you:** the "Transcript" pill is still there (your mockup leaves it out; say if it should go). When the
  picked chat finishes or fails, the line connects so the voice can retell it, a small paid use each time. When another chat needs you, the voice line connects for a moment to say it, which is a small paid use.
- **Still needed:** a live paid test with you on a Mac and on Windows.

## 2026-12-17: Computer control (built on a branch, not deployed)

- **What it is:** Coder's chats and voice mode can now use your apps on screen: see the screen, move the mouse, click,
  type, press shortcuts, scroll, drag and open apps. It is the last resort: Coder is told to try a connector first, then a
  command, then its Browser pane, and only then your screen.
- **Turning it on:** Settings, General, Computer control, with the same Full / Limited / None control as an
  environment's Network access. None is the default (off). Limited: a list of apps, one per line; those are used freely,
  and any other app asks first with a card in the chat, "Coder wants to use Excel. Allow?": Allow once (until that
  message's work ends), Always in this chat, or Deny. Neither answer changes your list. Full: any app. Under it, the
  blocked apps (password managers, banking apps, Keychain Access to start with), never used in Limited or Full; x
  removes one, + Add adds one. On a Mac, the first Limited or Full asks for Accessibility and Screen Recording, with
  "Open System Settings" buttons. Kept with your account; the desktop app enforces it.
- **Seeing the screen: a live feed, never screenshots** (your call: "add it with the video only, not the screenshots").
  While computer control works, the app watches the screen a few times a second, like a video, with Go Farther's own
  window left out and blocked apps covered in grey. How a model gets it depends on the model: Grok takes still pictures,
  so after each step (and when it looks) it gets the newest frame, only if the screen changed, about 1372x887. A model
  that takes live video (like Gemini Live) would get the stream itself: the slot is built and tested with a stand-in
  model, and no model of ours has it yet. There is no screenshot tool. The list of buttons and fields stays, so Coder
  clicks "Save" by name instead of guessing pixels.
- **The tools:** chats: look (see the screen now, or wait up to 30 seconds for it to change), list_elements, click,
  double_click, right_click, type, key, scroll, drag, open_app, show_on_screen (a circle or arrow on your screen). They
  are loaded only when needed. Voice mode: the same with a 2 (look2, click2, ...), plus allow_app (your spoken answer to
  "Coder wants to use Excel. Allow?") and resume_computer. Plan mode only looks.
- **While it works:** a thin glowing blue border around the screen and a tag at the top, "Fill in the March budget ·
  using your computer · Esc to stop", with a Stop button. Other apps are not hidden. One chat at a time; the next one
  waits, and the tag says who is waiting.
- **Safety (the Skydive ideas):** move the mouse and Coder pauses at once until you say to go on (a new message, Resume
  on the tag, or by voice); a step that sends a message or deletes for good waits three seconds with Stop on the tag;
  Esc twice, the voice key or Stop ends it for that message.
- **How it acts:** on a Mac through the system's own scripting (no extra install); on Windows through PowerShell. Neither
  has been tried on a real Mac or Windows computer yet: that is the next step, then a live test with Grok.
- Screenshots: Settings with None, Limited and Full, the Excel card, and the border and tag over a spreadsheet (sent in
  the chat). Tests: `coder/desktop/test/computer-1217.test.mjs` and `coder/test/computer-1217.test.mjs`.

## 2026-12-17: Voice mode from anywhere on the computer (built on a branch, not deployed)

- **What it is:** with the desktop app open or in the menu bar/tray, tap Shift twice (a clean double tap, no other key
  between, so typing capitals never sets it off). A black sound wave appears above the Dock and the screen darkens from the
  bottom, as in your mockup. You talk; Grok Voice answers out loud and can work your chats. The same key or Esc closes it;
  nothing else does.
- **The controls:** left: Grok Voice, the voice (Eve first, 26 voices, each with a play button for a sample), speed
  (0.7 to 1.5 times), the AI's volume (0 to 100%, only the AI's voice) and the microphone (red with a slash when muted, and
  the wave goes flat). Right: Grok, Medium, Manual (the same setting as the message box's, both ways), then Transcript.
  Transcript turns the pill white, deepens the darkness, turns the wave white, and floats the talk above it (the AI on the
  left with the voice's name, you on the right). The transcript is kept on the computer after closing.
- **Approvals are spoken, never shown** (your call: "in voice mode is voice, no need to show cards"). When a chat waits
  for your OK, the voice says it briefly in its own words, like "Tabs test wants to run the tests, OK?", and reads out the
  exact command only if you ask. You answer by voice: "yes" allows it once, "no" denies it, and anything else you say is a
  No with your words sent to the chat as what to do instead (the same as the chat card's "No, and tell Coder what to do
  differently"). There is no "always allow" by voice; that stays on the Permissions page. The chat's own card still shows
  in the app, and answering by voice answers it there too. The transcript shows the spoken back and forth.
- **What it can do (its tools):** start_chat, send_to_chat, stop_chat2, rename_chat2, list_chats, read_chat2,
  answer_approval (allow_once, deny, deny_with_instruction), approve_plan, open_chat, change_settings, memory_read, memory_save, Read2, Grep2, Glob2, git_info, and
  xAI's own web_search and x_search. A name that Coder's agent already uses gets a "2" (stop_chat2, read_chat2,
  rename_chat2, Read2, Grep2, Glob2). The file tools only read, only inside folders you trust, never secret files, and they
  follow each folder's deny rules.
- **Which chat:** "this chat" is the one open on screen; other chats by their title, and if two match it asks which.
  Reading a chat gives a short summary unless you ask for the whole thing.
- **Memory and context:** it reads your Memory notes when it connects and can save new ones (they show on the Memory
  page). Each time it connects it gets a fresh status board (needs you first, then just finished or failed, then still
  working and for how long; done earlier only if asked), a short summary of past talks, and the talk so far, with older
  parts squeezed. On closing it saves a short summary of the talk on the computer.
- **News without asking:** only "needs you", "finished" and "failed", bundled into one sentence; never progress.
  Finished and failed are told only for chats voice started or touched; "needs you" for any chat.
- **Cost:** the line to xAI is open only while you talk. The app listens on the computer (with echo cancelling) and
  connects when you start speaking, keeping the first half second so nothing is cut; it hangs up after 10 seconds of
  quiet. News when the line is closed is spoken with the cheaper text-to-speech. An "Always connected" switch in Settings
  (off by default) keeps it open. Voice samples are made once and kept. Daily limits per person: 400 connections and
  20,000 characters of text-to-speech. xAI's key stays on the server: the app gets a two-minute key for each connection.
- **Settings, Voice mode:** a switch to turn it on or off, the key (Double Shift, Option+Space / Ctrl+Space, or record
  your own), the Mac permission button, and the Always connected switch. On a Mac, Double Shift needs Accessibility
  permission; until it is given, Option+Space works and the app says so once. Keys are never recorded or sent anywhere.
- **Not built yet:** "Hold a key to talk" (shown as later), controlling the computer, and GPT voices.
- **Next:** a live test with you (it is paid: about 8 cents a minute of talking, so a 5-minute test is about 40 cents,
  plus a few cents at most for the 26 samples, made once). Release notes are ready for desktop version 0.1.66.

## 2026-12-17: Other chats you haven't opened since the app started now count

From the live test of the "other chats" tools: after the desktop app restarted, a chat that was in the sidebar but had not
been opened since ("Peer retest") did not exist for the tools. list_agents said "(none open now)", and read_chat,
send_message and stop_chat said "no open chat on this computer is called Peer retest". Why: only the desktop app passed
these tools between chats, and it only knows chats whose Coder is running; a chat's Coder starts when you open it.

Now, as in the reference app, where any chat can be listed, read and messaged:

- **list_agents** lists all your chats on this computer, running or not. One that isn't running shows as "not started
  (a message starts it)". The list comes from the page's own chat list (not archived, this computer only).
- **read_chat** on a chat that isn't running reads its saved conversation. It starts nothing.
- **send_message** to a chat that isn't running starts it, the same way opening it does, then delivers. The message
  wakes it, its turn runs in the background and is saved. Coder is told "it was not running, so it was started".
- **stop_chat** on such a chat says it is not running, and stops nothing. rename_peer_chat renames it as before.
- **/list-agents** shows those chats too.

Still only your own local chats, only on this computer. How: the chat's Coder asks the page that follows its turn, the
same way "Open in split view" asks. Changes are in the agent code and the page, so a deploy is enough: installed apps
get the agent code with the deploy, and no desktop build is needed. Tests: `coder/test/peerlist-1217.test.mjs`.

## 2026-12-17: Other chats after a restart, a message to a chat not on screen, the idle notice, and forks with connectors

Four things from the live test of the "other chats" tools (desktop app 0.1.65):

- **A chat's name and messages after a restart.** After the app restarted, list_agents called a chat with a title
  "(unnamed chat)", and read_chat said "Recent messages: (none yet)" for a chat with a long history. Why: each chat's
  runner learned its name and messages only from a turn, and none had run since the restart. Now the page gives the
  runner the chat's title and its saved messages (the person's and Coder's words, the last few) when it starts the
  runner or the chat is opened. A name another chat just gave it, or what a turn already kept, still wins.
- **A message to an idle chat that is not on screen really starts its turn.** send_message said "it was idle, so the
  message starts a turn there", but nothing ever ran. Why: the runner only asked the page to wake chats it had run a
  turn for, and after the restart the peer had none. Now a message from another chat makes the runner watch that chat
  too, so the page wakes it in the background as it does for a finished background command, the turn reads the
  message, is saved, and stop_chat can stop it. Before the restart it worked because that chat had had turns.
- **The idle notice no longer comes too early.** send_message with notify_when_idle to an idle chat gave "is idle now:
  it finished its turn" at once, before any turn had read the message (so read_chat still showed nothing). Now, when a
  message comes with the request, the notice waits for the end of the turn that message starts. A request with no
  message to an idle chat is answered at once with "is idle now: no turn is running there", not "finished its turn".
- **Forks with connectors.** Starting a fork of the chat failed at once: Grok answered "Duplicate function definition
  provided: mcp__context7__resolve-library-id". Why: the fork took the chat's tools (connector tools among them) and then
  added the connectors' tools again. Now the fork's list has each tool once, and every request to Grok drops a repeated
  tool name too, so this can't happen anywhere else.
- Nothing in the desktop app itself changed (the page's new call goes through a path every installed app already passes
  on), so a deploy is enough; installed apps get the runner's code with it. Tests: `coder/test/peerdeliver-1217.test.mjs`.

## 2026-12-17: Permissions moved to the sidebar, sorted by subject, each group folded

- **What you asked:** take Permissions out of Settings and put it in the chat's left sidebar under a "More" menu; put each
  row where it belongs ("tools on tools, commands on commands"); fold each group like the mockup you approved.
- **Now:** the sidebar has **More** after Pages, Schedule, Plugins and Memory, with a small chevron. It opens a little menu
  with **Permissions** in it (room for more later). Permissions opens as its own page, like Pages or Memory, with the
  Manual | Auto switch at the top, the section buttons under it, and the Rules at the bottom as before. Settings now has
  only Profile and General. The Browser pane hides while Permissions is open. On the phone it works from the drawer.
- **Old ways in still work:** /permissions and /allowed-tools in a chat, the addresses /permissions, /settings/permissions,
  /tools, /permission-rules and /settings/tools, and the Help screen's link. Every text that said "Settings, then
  Permissions" now says "Permissions (in the sidebar, under More)": the app, the guide at /docs, and what Coder itself reads.
- **Sections, in this order:** Files (Read, Write, Edit, NotebookEdit, LSP, then Folders: reading outside this chat's
  folders and network drives); Commands (Bash commands and PowerShell commands, PowerShell first on Windows, then
  Monitor, REPL and TaskStop as "Running and stopping", then Sandbox); Web and browser (WebFetch, WebSearch, then the four
  Browser rows); Helpers and other chats; Scheduling; Pages and sharing; Side copies; Skills, plugins and connectors
  (Loading skills, Plugins and connectors, Connector files, then one group per connector); Other; Special permissions last,
  with its shield.
- **Folded:** each group is one white rounded line: a chevron, the group's name in bold, and on the right a grey count like
  "5 items · 3 Ask" (the Ask number in the Ask orange, and "· 1 Never" when any row is on Never). A tap opens it in place,
  its rows in the same card under a thin line. Everything starts folded; the groups you open are remembered on that
  computer, separately for Manual and Auto. Bash and PowerShell each fold into "Everyday commands" and "Risky commands"
  (the risky ones keep their "Ask or Never only" line). A section button opens that section's first group and scrolls
  there. Counts change as soon as you change a row.
- **Not changed:** no row's choices, defaults or your saved choices; only where they sit. Two notes inside rows were fixed
  to say where things are now (Read's "follows Folders, just below", Monitor's "Bash commands above").
- **Tests:** coder/test/perm-sidebar-1217.test.mjs, and the older Permissions tests now open the page from the sidebar.
## 2026-12-17: The Context window panel's rows line up again

- **What you saw:** in the panel that opens from the "9%" button, the rows with a small arrow (System prompt,
  Tools (built-in), System tools (deferred), Memory files) had their name pushed far right, next to the number.
- **Why:** one style rule made every piece of text in a row stretch, and that included the little arrow, so the
  arrow took all the room and shoved the name right.
- **Now:** every row is the same: square, the arrow if it has one, the name from the left, then the number and the
  percent each in their own column. Clicking an arrow still opens the list under it (each tool, each section of the
  instructions, each memory file with its size), with the sizes in the number column.
- **System tools (deferred):** its number is now grey, and hovering it says "Loaded only when needed, so not counted
  in the window". It never counted toward the 9%, the bar or the free space; that was already right.
- **"Compact now" left the old numbers (fixed):** it sends /compact as before, but the summary turn ended before Coder
  counted the chat, so the button and the panel kept showing the numbers from before the summary until your next
  message. Now the summary turn counts the chat when it ends, and the button and the panel drop to the new size at once.
  Same for the other turns that end early (a /compact that is too short to summarize, a message a hook blocked).
- **Checked and fine, no change:** the rows add up (the used parts make "45.2k", and used + free space + autocompact
  buffer = 500k); 500k is Grok 4.7's window (xAI's limit for it); the 33k buffer and "summarises the chat at 93%" are
  the same point, where Coder really compacts (500k less 20k kept for the answer, less 13k = 467k); the button's 9% and
  the header's "9% used" are the same number; dark mode, and a 1280-wide window with a list open, are not cut off.
- **Differences from the reference app, left as they are for you to decide:**
  - its list puts Memory files before Skills; the panel design you picked on 2026-11-25 has Skills first.
  - its names are System tools, MCP tools and Messages; the design you picked says Tools (built-in), Connector / MCP
    tools and Files read / tool results. "System tools (deferred)" keeps the reference's name, so it reads a little
    differently from "Tools (built-in)" just above it.
  - the reference also counts custom helpers in their own row; Coder lists them only in /context, not in the panel.
  - connector tools held back until needed are not listed under "System tools (deferred)" (only built-in ones are).
  - names with an arrow start one arrow-width to the right of names without one (the arrow sits before the name).
  Say if you want any of these changed.
- Not deployed yet: it is on the branch helper-ctxwin-1217. Tests: coder/test/ctxwin-1217.test.mjs.
- Pictures (before and after, light and dark, one list open) are in the chat.
## 2026-12-17: Three bugs from the helper and other-chat live tests

- **A workflow's command showed in the main chat.** After a workflow with two agents ("md" and "txt") ran, a stray row
  ">_ Count .txt files in this folder — no result was recorded" showed under the turn. Cause: a workflow agent's commands
  were sent to the chat as the chat's own steps; for a workflow still running after the answer, the command reached the
  chat but its result was never kept with it. Now a workflow agent's steps never go to the main chat (as the reference
  app: they show only in the workflow's own block and its agents' transcripts). Its permission cards still reach you. The
  page also hides any such step an earlier version saved in a chat.
- **"Background workflow “workflow “two-counts”” finished."** Cause: the line took the workflow's description
  (workflow “two-counts”) as its name and wrapped it again. Now it reads "Background workflow “two-counts” finished.", in
  the turn and after it; a name that already says workflow or helper is never wrapped twice.
- **A chat renamed by another chat could not be found by its new name.** Two causes: a chat whose runner had not had a turn
  yet kept nothing (the rename still said ok), and the chat's next turn took its title from the page, which could still
  have an older name, and put that back. Now the new name is kept at once, an older name the chat had does not come back
  until the page has the new one, a plan's title does not replace it, and the page shows the new name in the sidebar and
  split view's list at once. read_chat, rename_peer_chat, stop_chat, send_message, open_in_split_view and list_agents
  all find it by its new name.
- Tests: `coder/test/helperbugs-1217.test.mjs`. Needs a deploy only (no desktop build).

## 2026-12-17: Tabs in the Browser pane

- **What you asked:** tabs in the desktop app's Browser pane, as the reference app has ("The Browser pane is a tabbed
  browser, so you can open documentation, issue trackers, or any other site next to your running app"), and Coder able to
  open its own tabs.
- **Now:** each chat's Browser pane has its own tabs. A small strip above the address bar shows each tab's page title (or
  address), cut short, with a small x; + opens an empty tab and puts the cursor in the address bar; a click switches. A tab
  Coder opened looks like any other. Closing the last tab leaves the pane empty ("No page yet"). Nothing in the strip is a
  card: no boxes or borders; the tab on screen sits on the address bar's light grey.
- **Each tab is its own page** (its own history and address). Only the one on screen is shown; the others stay loaded and
  hidden. Another chat, even in the same folder, has its own tabs. At most 10 tabs in a chat.
- **Keys:** Cmd+T (Ctrl+T on Windows) opens a tab and Cmd+W (Ctrl+W) closes the one on screen, only while the pane has the
  focus (its address bar, or the page in it). Elsewhere Ctrl+T is still the task list and Cmd+W still closes the chat.
- **Coder's tools:** `tabs_create_mcp` is on in chats on your computer (it was off: the pane had one tab); it opens a new
  tab and switches to it. `tabs_context_mcp` lists every tab with its id, title and address and marks the one on screen;
  with createIfEmpty it opens one when there are none. Every browser tool that takes `tabId` acts on that tab; without it,
  on the tab on screen. The tools' inputs are the reference app's. In Plan mode, a new tab asks you first, and so does
  `tabs_context_mcp` with createIfEmpty. An 11th tab is refused with a clear message.
- **Kept as it was:** the pane hides for Settings and other pages; grey boxes over password and card fields in every
  picture Coder takes, on every tab (also on a tab that isn't on screen, whose picture is always its own page); the site card;
  high-density screens.
- **Reopening the app:** chats open cleanly with an empty pane. Tabs' addresses are not brought back yet (nice to have,
  not done).
- **Desktop app:** needs the new build (0.1.65). With an older app the page shows no strip and Coder keeps one tab (it says
  so if it tries to open another). Release notes: `coder/desktop/release-notes/0.1.65.md`.
- **Pictures (for your OK before it goes live):** `docs/screens/browser-tabs-1217-three.png` (three tabs),
  `browser-tabs-1217-closed-one.png` (after closing one), `browser-tabs-1217-empty.png` (all closed).
- **Tests:** `coder/desktop/test/browser-tabs-1217.test.mjs` (with a real Electron: two tabs), `coder/test/browser-tabs-1217.test.mjs`.
- **Not done yet:** the live test in the desktop app with Grok, on video (needs the new build); not merged or deployed.

## 2026-12-17: Coder can show you pictures and files in the chat again

- **What you asked:** turn on "send you a file" for chats on your computer, made for local
  ("CAN WE TURN IT ON AND CUZTOMIZE IT FOR LOCAL?"), with the design you approved.
- **Why it was off:** on 2026-12-04 it was switched off in local chats, because it sent the
  file up to Coder's server with a cloud job's pass and always failed on a computer. The note
  in the code also said the reference app has it only in cloud sessions; that was wrong. Its
  tools page says it "Requires the desktop app, Remote Control, or a cloud session", so its
  desktop app has it. The note is fixed.
- **Now:** Coder can send you a file again. Nothing is uploaded: the file is already on your
  computer. Under the step line ("Sent 2 files ›", or "Ran 2 commands, sent 2 files"):
  - the caption, if Coder wrote one, as normal text;
  - a picture (png, jpg, gif, webp) right in the chat, about 240px wide, with
    "<name> · tap to see it full size" under it. A tap opens it full size over the page;
    Escape or a click outside closes it;
  - any other file (PDF, HTML, zip, ...) as a line: its type, name, size (pages for a PDF),
    and two plain buttons, Open (your computer's default app) and Show in Finder (Show in
    Explorer on Windows). Nothing is a white card: it floats, like the rest of the chat.
- **Files outside the chat's folder** are asked about as reading them would be: in Manual you
  get the usual card; your rules on the Permissions page apply. Coder is told which files were
  sent and which were not, and why (not there, a folder, you said no).
- **Safety:** the desktop app opens, shows or reads only the files that chat sent, never any
  other path the page names; a picture is read for the chat only up to 20 MB.
- **Reopened later:** the files show again. One deleted since shows "File no longer there".
- **On the phone (Remote Control) or in a browser:** the names only, with "Open it on your
  computer". No uploads.
- **Desktop app:** needs the new build (0.1.64), as the app gained the calls that open and show
  the files. Release notes: `coder/desktop/release-notes/0.1.64.md`.
- **Pictures:** `docs/screens/sendfile-1217-picture.png` (the chat), `sendfile-1217-files.png`
  (the picture and the file line), `sendfile-1217-lightbox.png` (full size),
  `sendfile-1217-phone.png` (names only).
- **Tests:** `coder/test/sendfile-local-1217.test.mjs`, `coder/desktop/test/sent-files-1217.test.mjs`. All of Coder's tests: 5050 passed, 1 failed (DS3, an old one); the desktop app's: 208 passed, 1 failed (DK5, an old one). Two older tests were brought up to date: the steps line now counts sent files, and the What's new narrow-window test no longer depends on how long the newest notes are.
- **Not done yet:** the live test in the desktop app with Grok, on video (needs the new build).

## 2026-12-17: The Browser pane no longer follows you to Settings and other pages

- **What you saw:** with the Browser pane open in a chat, you went to Settings, Profile, and
  the pane's checkout page stayed drawn on the right, over Settings. The pane's page is the
  desktop app's own window part, laid over everything, so it only hides when Coder's page
  tells it to. Coder's page only told it when the chat itself changed, never when Settings,
  Pages, Schedule, Plugins or Memory opened over the chat, nor on the new-chat screen.
- **Now:** the pane's page shows only while its chat is on screen with the pane open. It
  hides for Settings (Profile, General, Permissions), Pages, Schedule, Plugins, Memory, the
  new-chat screen, another chat, and any window or menu that opens over the pane (What's
  new, search, menus). Back in the chat, it shows again in the same place, with its page
  still loaded (nothing reloads, nothing is lost).
- **How:** whenever anything on Coder's page changes, it looks again at whether the pane is
  what you see, and tells the app to show or hide it. Same on Mac and Windows.
- **Desktop app:** no new build needed; the fix is in the page, which updates on deploy.
- **Pictures:** before, `docs/screens/pane-hide-1217-before-settings.png`; after,
  `docs/screens/pane-hide-1217-after-settings.png`; the chat with the pane,
  `docs/screens/pane-hide-1217-chat-with-pane.png`.
- **Tests:** `coder/test/pane-hide-1217.test.mjs`.

## 2026-12-17: Hiding password and card fields in Browser pictures

- **What changed:** every picture Coder takes of the Browser pane (its screenshots, zoom and
  the frames of a GIF) now has grey boxes over the page's password fields, card fields (card
  number, expiry, security code), anything marked secret, and any card number shown in the
  page's text (13 to 19 digits, however they are spaced, that pass the card number check).
  Fields inside a frame from the same site are covered too. Hidden fields are skipped.
- **Your own view does not change:** the boxes are painted only on the captured picture.
  Nothing is added to the page and nothing flashes in the pane.
- **The words Coder reads:** a card field's value and a card number in the page's text show
  as `••••••` in the page outline, the page text, and an element's name. Password values were
  already kept out.
- **Safety:** if a picture has a secret on it and the boxes can't be painted, the picture is
  not sent (Coder is told there was no screenshot this time; a zoom says why).
- **Same as the paused cloud browser,** which covers card fields the same way; the Browser
  pane covers password boxes too, as you asked. The rules that refuse typing passwords and
  card details are unchanged.
- **Release notes:** 0.1.61, "New: Password and card fields are covered with grey boxes in
  the pictures Coder takes of the Browser pane".
- **Tests:** `coder/desktop/test/browser-mask-1217.test.mjs` (BM1-BM7; BM6 and BM7 run the
  real desktop app's browser on a checkout page, at normal and high density).
- On branch `helper-mask-1217`; not merged or deployed yet.
## 2026-12-17: The desktop app lists only this computer's chats

You asked: "it shouldnt show chats of other computers here right ?". Right, and now it doesn't, like Claude Code (a
local session is seen only on the computer it runs on).

- **Why it showed:** the account keeps one list of every chat, from every computer, and the page drew all of it. A chat
  from your Windows PC (DESKTOP-R1DR3A4) was in your Mac app's Recents, and opening it showed its old messages and the
  dashed "This chat lives on …" box.
- **Now, in the desktop app:** Recents, search (Ctrl/Cmd K), Archived (N), @ chat mentions, the desktop notifications
  and anything else that lists chats keep only this computer's chats. It checks the app's own machine id, not the
  computer's name. The last chat opened at start is this computer's. Another computer's chat opened by its link or a
  notification shows a new chat instead, the same as a chat that doesn't exist.
- **Not changed:** no chat is deleted or changed. The other computer still sees its own chats. The phone app's Remote
  Control view is untouched. The plain browser page lists as before (it can't run any chat).
- **"This chat lives on …"** (it can still show in a plain browser, or on the phone without Remote Control): no 🖥, and
  it floats as plain grey text, lined up with Coder's words, with no box or border.
- **Pictures:** [before](screens/otherpc-1217-before.png), [after](screens/otherpc-1217-after.png), [the line in a
  browser](screens/otherpc-1217-browser-lives-on.png).
- **Tests:** `coder/test/otherpc-1217.test.mjs`. Only the page changed (`coder.js`, `coder.css`): no new desktop build
  is needed, it goes out with the next deploy.

## 2026-12-17: Your answers: write after a partial read, brain icon, glob order

- **Write after a partial read:** matches Claude Code (your word: "1 match claude code"). Nothing changes: the stricter fix on branch helper-partialwrite-1217 is not used.
- **Memory's sidebar icon is now a brain** ("3 yes live").
- **Glob lists the oldest files first**, like Claude Code ("4 match claude code"). This replaces "newest first" from 2026-12-08.

## 2026-12-17: Glob now lists the oldest files first, like Claude Code

- **What changed:** Glob's list now starts with the file changed longest ago and ends with
  the newest. Since 2026-12-08 it was the other way round. Claude Code's own Glob says
  "Returns matching file paths sorted by modification time, oldest first.", and its
  program asks the search for that order. Coder's Glob description now says the same
  words. The 100-file limit now keeps the 100 oldest, as Claude Code's does.
- **Not changed:** Grep's list of files stays newest first, because Claude Code's Grep
  sorts that list newest first (ties by name).
- **Docs:** Claude Code's docs say only "Results are sorted by modification time and
  capped", with no direction, and nothing in its changelog changes the order.
- **Tests:** `coder/test/globorder-1217.test.mjs`. Older tests that expected newest first
  were changed (`search.test.mjs` SR1, SR6, SR7; `glob-1208.test.mjs` G1;
  `local-bugs-1204.test.mjs` LB1+LB2).
## 2026-12-16: Memory has a brain icon

You asked for the Memory tab's logo to be a brain. Memory in the left sidebar now shows a line
drawing of a brain instead of the book, the same size, line thickness and colour as New chat,
Pages, Schedule and Plugins, in light and dark. Nothing else used that icon, so only the sidebar
changed (the Skills book in Plugins stays). Before and after:
[`brain-1216-before.png`](screens/brain-1216-before.png),
[`brain-1216-after.png`](screens/brain-1216-after.png),
[`brain-1216-after-dark.png`](screens/brain-1216-after-dark.png). Test: `coder/test/brain-1216.test.mjs`.
## 2026-12-17: Live tests of the file tools, recorded

Tested live in the desktop app with Grok, each one recorded on video and sent to you:
- **Browser retest** after the fixes (desktop 0.1.59; 0.1.60 for a Mac test fix): all 16 browser steps and all 7 permission checks pass. The site card is back to Yes / No, as you chose ("we dont need the allow for this chat thing"); Browser set to Always allow stops the asking; local test sites never ask.
- **edit:** 26 of 26 pass.
- **notebook_edit:** 18 tests; 2 bugs found (wrong error for a missing notebook, "Created" shown after inserting a cell), fixed, put live and retested.
- **grep:** 25 of 25 pass. **glob:** 18 pass. On Mac and Linux Coder doesn't get these two and searches with commands, as Claude Code does; Windows users get them. For the test they were turned on by setting "Any other command" to Never, then set back. Glob's order is a question for you (Waiting on you, item 4).
- **lsp:** 23 of 23 pass (Python and TypeScript, every operation).

## 2026-12-17: Notebook edit: two fixes from the live test

- **A notebook that isn't there:** asking Coder to change a cell in a notebook that
  doesn't exist said "File has not been read yet. Read it first before writing to it."
  It now says "Notebook file does not exist.", as the reference app does: whether the
  file is there is checked before the "read it first" rule. The other checks keep their
  order and words.
- **Adding a cell said "Created 1 file":** adding a cell to a notebook that was already
  there showed "Created 1 file" under the answer (and an "A" for added in Changes),
  because the tool reported the new cell as if it were a new file. It now reports a
  change with the cell's lines added, so the card says "Changed 1 file", like replacing
  or deleting a cell. Only a brand-new file says "Created".
- **Tests:** `coder/test/notebookfix-1217.test.mjs`.

## 2026-12-17: The Mac build's screenshot test fixed (Browser pane, pane never opened)

- **What happened:** the desktop build 0.1.59 stopped on the Mac. Its test BP4 (Coder's
  browser steps with the Browser pane never opened must still give real screenshots) got
  no picture at all. Windows passed. 0.1.58 passed on the Mac.
- **Why:** today's change makes screenshots the pane's own size on high-density screens
  (so clicks land where Coder read them). On a Mac the screen capture is held as a
  double-density picture, and shrinking that one can give an empty picture, so the
  screenshot was dropped.
- **Fix:** the capture is first turned into a plain picture and shrunk from that. If the
  shrinking still gives nothing, or fails, the full-size picture is sent: a picture always
  beats none. Zoom's enlarging works the same way. This is desktop code, so it needs a new
  app build (0.1.60).
- **Tests:** BG6 (new) makes the shrinking give an empty picture, then fail, and checks
  the screenshot still comes back; BP4 and the other Electron tests pass here. This
  computer is Linux, so the Mac failure itself could not be run here: the Mac build is the
  check.

## 2026-12-17: The browser tools that failed in the live test now work in the Browser pane, and one card per site

From the live full test of the browser tools (desktop app, Manual, Grok). Not merged or deployed yet: branch
`helper-panegaps-1217`.

- **Ticking a box (form_input):** Coder asked to tick "I agree" and the word "true" was typed into the Name field. Now
  form_input ticks or unticks a checkbox (true or false), picks a radio button, chooses an option in a list, and sets any
  other field (text, number, date), each with the page's normal "changed" signals. A value a field won't take (a date
  field given "next week") is refused and the field is left as it was. Password fields are still never filled. Fields are
  now named by their labels in what Coder reads ("I agree", not "on").
- **Dragging (left_click_drag):** said "not available". Now it presses, moves in steps and lets go, and a page's own
  drag and drop (drag a card onto a column) works too.
- **Zoom:** said "not available". Now it takes a close, sharper picture of the part of the page Coder names.
- **Uploading files (file_upload) and screenshots (upload_image):** said "not available". Now files go into a page's file
  field (several at once), or are dropped on the page as if dragged from your computer. The 10 MB limit and the refusal
  of secret files are as before.
- **GIF recording (gif_creator):** said "not available". Now start, stop and export work in the Browser pane; export
  saves the GIF into the chat's folder and shows it in the chat.
- **"Started testsite" every time:** opening another page of the preview server never restarted it (it was only the
  words); it now says "Opened ..." when the server is already running.
- **Screenshots on a sharp (Retina) screen:** pictures were twice the page's size, so a point read off one landed
  elsewhere. They are now the pane's own size.
- **Two cards for every new site, every time (Manual):** you got "Coder asks navigate" and then "Let Coder open ...?",
  and both again at the next page of the same site, and the first one even for the project's own localhost preview.
  Now, as the reference desktop app's docs say ("a permission card appears before Claude uses an external site you
  haven't approved"; "Each site needs its own approval. Your local dev servers and project files don't need approval"):
  - one card for a site you haven't allowed, with **Yes** and **No, and tell Coder what to do differently**, as approved
    on 2026-12-11. You chose to keep just those two (2026-12-17: "we dont need the allow for this chat thing"), so
    there is no "Allow for this chat".
  - Yes covers the page Coder opened in that tab until it opens another page (the reference app's "Allow once").
  - To stop being asked: put the Browser row on **Always allow** on the Permissions page (no site card then; financial
    sites still ask, and blocked kinds stay blocked), or add a Browser(domain:...) rule for one site. Your
    Browser(domain:...) rules still allow, ask or block first.
  - The Permissions page's Browser row on Ask is that site card now (like WebFetch's Ask), not a card of its own.
    Never works as before.
  - Local addresses (localhost, 127.0.0.1) and files never ask. Reading or acting on a page of an allowed site never
    asks. If a click takes the page to a site you haven't allowed, the next step asks first.
  - Auto mode is unchanged (no card, a note).
- Bot checks / CAPTCHAs: not changed (your decision is still open).
- Tests: desktop `test/browser-pane-1217.test.mjs` (runs a real Electron on a local test page with a checkbox, a drag
  and drop and a file field, also at double screen density) and `test/browser-site-1217.test.mjs`.

## 2026-12-16: The Browser pane opens by itself and its screenshots work

In the live test (Auto, Grok, "search DuckDuckGo for best tacos in Austin") Coder used the browser 5 times, the Browser
pane never appeared, Coder's screenshot came back blank, and opening the pane later showed a white page.

- **Why it was blank:** the pane's web page was only put into the window when you opened the pane. A web page that has
  never been on screen gets no picture at all: the screenshot fails, the page is laid out at zero size (so "read the
  page" finds nothing visible), and its animations wait. Hiding it does the same.
- **Now:** each chat's browser page is in the window from Coder's first browser step, at the pane's size. While the pane
  is closed it sits just outside the window's top left corner (one pixel inside, under the rounded corner), so it keeps
  drawing. Coder's screenshots work with the pane open, closed, or for a chat that is not on screen. Opening the pane
  shows the same page Coder is on, drawn fresh. If a picture still can't be taken (say the window is minimized), Coder is
  told so in words instead of getting a blank one.
- **Opens by itself, as in the reference desktop app:** when Coder starts using the browser in the chat on screen, the
  pane opens beside the chat so you can watch, and the message box keeps your cursor. If you close it, it stays closed
  for the rest of that turn (Coder's steps still work); Watch or the globe opens it again, and the next turn opens it
  again. This replaces the 2026-12-12 rule "the pane does not open by itself" (back then it only opened when the run
  ended). Opening it closes the terminal, Changes or Files pane, as the globe always has.
- **Address bar:** a page that changes its own address (as search results do) now updates the bar too.
- Tried in a real Electron run (under xvfb): pane never opened, other site, animation, another chat, close and reopen,
  focus kept. Desktop code changed, so this needs a new desktop build. Tests: `coder/desktop/test/browser-pane-1216.test.mjs`
  (BP1 to BP4; BP4 runs a real Electron), `coder/desktop/test/desk.test.mjs` (DK8, DK11) and
  `coder/test/live-turn-1212.test.mjs` (LS2, LS3).
## 2026-12-16: Live tests are recorded again

The owner asked for every live test to be recorded on video and sent over, and for the recording to be deleted once that thing is done, so it takes no space. The old "no recordings" rule is replaced in CLAUDE.md and docs/owner-preferences.md. The browser test's recording was deleted. The read tool was tested live with Grok (24 checks: lines, offset and limit, 256 KB and 20 MB limits, long lines, empty file, picture, PDFs and their page limits, notebook, zip, folder, missing file, NUL bytes, a file outside the folder in Auto and Manual); all behaved as designed.

## 2026-12-16: Pipeboard keeps its 4 ad networks

You said Pipeboard should keep all 4, because they are 4 different ad networks, not copies.
Discover now has 226 connectors. Pipeboard has four separate cards, each with Pipeboard's logo
and named for its network: "Meta Ads (Pipeboard)", "Google Ads (Pipeboard)", "Snapchat Ads
(Pipeboard)" and "TikTok Ads (Pipeboard)". Each card's Connect adds that one straight away;
there is no "4 parts" list. Searching "pipeboard" shows all four, and the chat's Suggested
connectors can offer each one (asking about TikTok ads offers the TikTok one). Every other
company stays one connector (Vanta and Amplitude's other regions stay out, as you approved).
The guide at /docs now says Pipeboard is the one exception. Tests:
`coder/test/cfone-1216.test.mjs` (OA5, OA6) and `coder/test/catalog-1215.test.mjs`.
## 2026-12-16: The key card and the plan keep their card; floating items line up

You looked at the after screenshots and said "for 6, leave it with the card and also for the plan too ... make sure that if
there's no card the start of it aligns, make sure it's parallel".

- **Back in their card, as before (light and dark):** the key card and its family ("Allow Coder to change this file",
  "Allow Coder to run this command?" and Gloopy's paused cards, centred with the lock on top), and the plan card, both in
  the chat and waiting above the message box, with its line under the title and above "Would you like to proceed?".
- **Lined up:** everything else that floats starts at the same left edge as Coder's words (next to its logo), and the
  controls on the right of an item end on one right edge, the chat's. Before, the permission ask above the box started at
  the box's edge (470 px in a 1400 px window) while Coder's words start at 512; now it starts at 512. Before, the right-side
  controls ended at different places: the question's Skip and Submit at 992, the file card's Download at 972, the suggested
  plugin's Add and Not now at 1072, a connector's question at 1072, while the page card's buttons ended at 1230. Now all of
  them end at 1230. The "this chat watches 25 pages" question above the box moved in to 512 too.
- Nothing else went back to a box; buttons stay buttons.
- Screenshots: `docs/screens/float-1216-*-after2.png`. Test: `coder/test/floatcards-1216.test.mjs` (FC5 the kept cards,
  FC6 the left and right edges measured in the page, light and dark).

## 2026-12-16: Every card in the chat floats, no white boxes

You said "NO WHITE CARDS IN SCREEN FOR EVERYTHING, FLOATING, LIKE WHAT WE JUST DID, NOT ONLY FOR CONNECTORS". Every card
Coder draws in a chat now sits right in the chat like Suggested connectors: no white or tinted box, no border, no shadow,
no rounded corners and no lines between rows. Their words start where Coder's words do.

- **Floated:** the question card; the plan and the permission ask waiting above the message box (now just its title,
  question and buttons, from the box's left edge); the files a turn changed; a finished helper's steps and finished steps
  when opened; the file and page cards; code review findings; feedback drafts; the key card and the "Allow Coder to change
  this file / run this command" asks; a connector's question; suggested plugins and skills; schedules; a workflow run;
  monitor events; the page quickstart line; "saved to memory" notes, GitHub lines, errors (red words, no red box) and goal
  lines; the "this chat watches 25 pages" question above the box.
- **Kept as they are:** buttons, text boxes, small chips and icon squares; code, command output and diffs (they need their
  grey box to read); a workflow's phases diagram; the message box; your own message bubble; and menus, pop-ups and windows
  that open over the page (Background, MCP servers and the like). Settings, Plugins and Memory pages are not the chat and
  are unchanged.
- Dark mode follows. Screenshots before and after: `docs/screens/float-1216-*-before.png` and `-after.png`. Test:
  `coder/test/floatcards-1216.test.mjs`.

## 2026-12-16: One connector per app

You said "One pls" about Cloudflare, then "One for every app, no need to have a bunch of them".
Discover now has one connector per company, 223 in all (was 250). Cloudflare is just
"Cloudflare", the one that reaches your whole account; its 15 extra parts (Docs, Logs, Radar and
the rest) are gone, so its card has no "16 parts" list and Connect adds it straight away. The
same went for Cloudinary (kept Assets, 4 dropped), Pipeboard (kept Meta Ads, 3 dropped), Vanta
(kept the US one; Australia and EU dropped), Plaid (kept Plaid; Dashboard dropped), Amplitude
(kept the US one; EU dropped) and Parallel (kept Search; Task dropped). Vanta and Amplitude's
dropped ones are the same service for accounts in other regions: someone there can still add
it by its address. Anyone who already added a dropped one keeps it, with its company's logo.
The built-in "monitoring" plugin now adds Cloudflare instead of Cloudflare Logs. The chat's
Suggested connectors offers one per app too ("cloudflare docs" offers Cloudflare). Test:
`coder/test/cfone-1216.test.mjs`.
## 2026-12-16: Rule: nothing in the chat is a white card

You said "make it a rule for things that show in the chat for now and on, unless being told
otherwise". It is now in `docs/owner-preferences.md` (Working): anything that pops up in the chat
floats, with no white box or border. Your own message bubble, the message box, code blocks, file
changes and menus that open over the page stay as they are. A helper is moving today's cards over.

## 2026-12-16: Suggested connectors floats in the chat

You said "INSTEAD OF WHITE CARD THERE PLS JUST FLOATING". The Suggested connectors list in a chat
no longer sits in a white box with a border; its title, rows, buttons and "Browse more connectors"
sit right in the chat, lined up with Coder's text. Shown as a mockup first; you said yes. Test:
`coder/test/sgfloat-1216.test.mjs`.

## 2026-12-16: Suggested connectors card no longer stuck on "Loading"

Found live today in the desktop app: in a local chat, Coder's Suggested connectors card said "Loading your connectors…"
for good, even after opening the chat again (the account has Context7 connected).

- **Why:** a local chat's connector list was refused, both by the page and by Coder's server ("not available in a local
  chat"). On top of that, a card with a search made the chat's connector record without its list and then skipped the
  list's own load, so when the answer was refused nothing ever filled the list in.
- **Fix:** a local chat can now read its connectors from Coder's server (reading only; changing a chat's connector
  switches is still refused there). The card always ends in one of three ways: the matching connectors, "No connector
  matches …", or a short error line (like "Your connectors could not be loaded."), never loading forever. In a local chat,
  Use just turns the connector back on, as a local chat has no per-chat switches.
- **Tests:** `coder/test/sgstuck-1216.test.mjs` (the server's answer, a local chat's card with a match, with no match,
  after a 404, a 500 and a dropped request, after opening another chat and coming back, after a reload, and a fresh
  turn's card).

## 2026-12-16: Saving to memory needs no card; with memory off, Coder says so

Two problems found live in the desktop app today.

- **Memory on:** "Please remember … the project codename is REDWOOD" showed a card, "Coder requested permissions to
  edit …/memory/project_codename.md which is a sensitive file", then another for MEMORY.md. Claude Code never asks
  before writing its own auto memory ("except files such as Claude Code's own plan and auto memory files").
  **Now:** Coder writes and edits its own memory folder for the chat's folder with no card, in Auto, Manual and Plan.
  Only that one folder, only `.md` files, no `..` in the path and not through a link. A Never/deny rule still
  refuses it, and an ask rule you wrote yourself still asks. Everything else in `~/.coder` (settings, other folders'
  memory) is still protected and asks.
- **Memory off:** Coder ran commands to hunt for its memory folder, then tried to make MEMORY.md there ("outside the
  working folders" card). Claude Code, with auto memory off, gets no memory folder and no memory instructions.
  **Now:** Coder is told "auto memory is off for this folder", is given no memory folder, and when asked to remember
  something says so and offers to add it to the project's CODER.md or `~/.coder/CODER.md` instead (or to turn memory
  on with /memory). A write into a memory folder while memory is off is refused with that reason, no card.
- Tests: `coder/test/memwrite-1216.test.mjs` (5 checks through the real local runner, no paid calls).

## 2026-12-16: Plan uses Auto's safety checker by default

You said: "OK PUT A SWITCH ON THE SETTINGS, BUT AS DEFAULT THE SAFETY CHECK THO".

- **What was wrong:** in Plan, with the switch "Use Auto's checker in Plan" on, asking Coder to run
  `node -e "console.log(process.version)"` still showed a card. The checker was only used for Plan in chats without the
  Permissions page, and every real chat has it.
- **Now:** with the switch on (the default), a command Plan would ask you about (the Manual list says Ask, or Plan
  itself asks) goes to Auto's safety checker instead. If the checker approves, it runs with no card. If not, it is
  refused and Coder is told the checker's reason, as in Auto.
- **Still the same:** Never still refuses. Always allow still runs. The built-in "just looking" commands run with no
  check. Plan's file tools still don't change files. What asks in Auto also still asks in Plan: your own ask rules, the
  risky rows (sudo, installs, force push ...), deleting important folders, writing outside the chat's folders, and a
  hook's ask.
- **Switch off** (Settings, General), `useAutoModeDuringPlan: false` in `~/.coder/settings.json` or the folder's
  `.coder/settings.local.json`, or auto mode turned off: Plan asks you, as before.
- Same as Claude Code's `useAutoModeDuringPlan`: "the classifier reviews shell commands other than some critical-path
  removals instead of prompting you".
- Tests: `coder/test/planchecker-1216.test.mjs` (11 checks through the real local runner, no paid calls);
  `planretry-1216` updated (Plan's retry the Manual list asks about now goes to the checker; with the switch off, the
  card).

## 2026-12-16: Memory page title fix, and desktop app 0.1.57

Found while trying linked rules live: the reason beside a greyed-out Edit ("This rule is a
link to another place on this computer; change it there.") squeezed the title, so
"Shared" broke into "Sha / red". The title now keeps its width and the reason moves to
the next line when there's no room. Test: `coder/test/memhead-1216.test.mjs`.

Tried live in the desktop app: a rule linked from `~/.coder/rules/` shows on the Memory
page with "Links to …" and a greyed-out Edit; Settings has the "Use Auto's checker in
Plan" switch, on. Desktop app 0.1.57 carries the Memory page's link listing (release
notes in `coder/desktop/release-notes/0.1.57.md`).

## 2026-12-16: Linked rules show on the Memory page; Auto's checker in Plan is a setting

**1. Linked rules on the Memory page.**
- The bug: chats follow links in `~/.coder/rules/` and a folder's `.coder/rules/` (a rule file, or a whole folder of rules,
  that is a link to somewhere else on the computer), but the Memory page skipped them, so rules that were used didn't show.
- Now the page lists them the same way chats read them: linked files and folders are followed, a loop is skipped, only
  `.md` files, no hidden names, up to 200 files and 10 folders deep. A `CODER.md` that is a link shows too.
- A rule that is a link (or sits in a linked folder) is view only: Edit is greyed out with "This rule is a link to another
  place on this computer; change it there.", no Delete, and the info line says where it leads ("Links to ..."). The
  reference app does the same: its edit tools refuse to write through a link and point at the real file. The desktop app's
  safety check (never write or delete through a link) is unchanged.
- A folder's rule whose link leads outside the folder is listed with "This links to a place outside this folder, so chats
  don't load it. Change it where it is." (Chats treat it as an outside import, which Coder has no approval for.)
- Needs a new desktop build: the list is read by the desktop app (`coder/desktop/memory.js`). Until then the page looks as
  before.
- Screenshot: `docs/screens/linkrules-1216.png`.

**2. "Use Auto's checker in Plan" (the reference app's `useAutoModeDuringPlan`).**
- What the reference app does: in Plan, a command that would ask is judged by Auto's checker instead. It is **on by
  default** ("Default: true"), it is a switch in its settings menu ("Use auto mode during plan"), and `false` in the user's
  settings file or the project's local settings file turns it off. A `false` in the project's shared settings file is
  ignored. It has no environment variable.
- Coder already had this on by default, but a local chat could not turn it off. Now:
  - Settings has a sliding switch **Use Auto's checker in Plan** (on by default).
  - `"useAutoModeDuringPlan": false` in `~/.coder/settings.json` or the folder's `.coder/settings.local.json` turns it off.
    The folder's shared `.coder/settings.json` is ignored for it, as in the reference app.
  - Off: in Plan, each command that would ask shows the card again. Auto is unchanged.
- No desktop build needed for this part (it is in the agent's code, which reaches installed apps with the next deploy, and
  the page).
- Tests: new `coder/test/linkrules-plan-1216.test.mjs` (both parts, the Memory page in a real browser with the desktop app
  faked, and Plan through the real local runner) and `coder/desktop/test/linkrules-1216.test.mjs`; updated
  `nocloudmem-1216`, `auto-checker`, `plan-mode`, `settings` and the README's settings list.

## 2026-12-16: Personal rules in sub folders now work

- The bug: the Memory page listed personal rules in sub folders of `~/.coder/rules/` (like
  `~/.coder/rules/frontend/style.md`), but chats only read the files right in `~/.coder/rules/`, so those rules were shown
  and never used.
- Now chats read every `.md` file in `~/.coder/rules/` and its sub folders, the same as the folder's own `.coder/rules/`
  already was, as the reference app does ("All `.md` files are discovered recursively"). A rule with `paths:` at the top
  still loads only when Coder works on a matching file. Hidden names (starting with a dot) and other file types are left out.
  A linked folder is followed (the reference's rules folders support links); a loop is skipped. Up to 200 files, 10 deep.
- **+ New rule** next to "Personal" now takes a sub folder name too, like `frontend/style` (up to 4 folders deep). Names
  with `..` or a hidden part are refused, and the desktop app still never writes through a link (its checks were already
  there and are unchanged, so no new desktop build is needed).
- Tests: new `coder/test/subrules-1216.test.mjs`; `coder/test/memedit-1216.test.mjs` updated (a personal rule in a sub
  folder is saved and the chat reads it; `../x` and `.hidden/x` are refused).

## 2026-12-16: Desktop app 0.1.56

A new desktop build so the Memory page can edit files: personal and folder
instructions, rules (+ New rule) and memory notes, with Delete for rules and notes.
Tried live in the desktop app first: wrote "Always call me Captain." into personal
instructions and a rule "End every answer with the word PINEAPPLE." from the page; a
new chat answered "Hi Captain. PINEAPPLE". Then deleted the rule from the page (it asks
first) and removed the test file. Release notes in `coder/desktop/release-notes/0.1.56.md`.

## 2026-12-16: The Memory page can edit (owner: "SURE LET IT EDIT TOO")

- The Memory page was view only. Now the open item has an **Edit** button: its text becomes a box with the whole file
  (front matter too), with **Save** and **Cancel**. Works for your personal instructions (`~/.coder/CODER.md`), your
  personal rules (`~/.coder/rules/`), the folder's `CODER.md`, `.coder/CODER.md`, `CODER.local.md` and `.coder/rules/`,
  and the auto memory notes (the index too).
- A missing personal or project `CODER.md` is listed as "Not written yet"; Save creates it (the reference app lists
  missing ones and creates them when picked).
- **+ New rule** next to "Personal" and next to the folder's name. A folder's rule can go in a sub folder (`api/errors`);
  a personal one can't, because the chat only reads the top of `~/.coder/rules/`.
- **Delete** on rules and memory notes (it asks first). Instructions files are not deleted from the page.
- If the file changed on the computer since you opened it, Save doesn't write over it: it says so, with "Save over it"
  and "Discard my changes" (like the reference desktop app's file pane). Leaving an edit with changes asks first.
- The desktop app writes the files; only those exact files, in `~/.coder` or a folder you trusted, never through a link,
  200 KB at most. In a plain browser: "Open the desktop app to change this." An older desktop app: Edit is greyed out
  with "Update the desktop app to change this."
- A change is used from a running chat's next message (Coder reads these files again every turn). The reference app
  keeps them until /clear or /compact; Coder's is quicker.
- Not built: the reference app has no "Draft for me" on /memory (it has /init and "ask it to add this"), so there is none.
- The auto memory bar at the bottom is unchanged.
- Screenshots: `docs/screens/memedit-1216-view.png`, `-edit.png`, `-saved.png`, `-new-rule.png`, `-changed.png`,
  `-memory-edit.png`, `-browser.png`.
- Tests: new `coder/test/memedit-1216.test.mjs` and `coder/desktop/test/memedit-1216.test.mjs` (the path guards); the
  older "view only" checks updated in `memory-page-1201`, `nocloudmem-1216`, `memswitch-1216`, `local-everything-1204`,
  `leftovers-1205`, `local-cmds-1203` and `desktop/test/route.test.mjs`. Needs a new desktop build to reach the app.

## 2026-12-16: Personal instructions say they're on your computer

- In a local chat, Coder was still told your personal instructions and rules were "kept on their account, not in this
  repository", though they now come only from `~/.coder/CODER.md` and `~/.coder/rules/` on your computer. Now it is told
  exactly that file, like "in ~/.coder/CODER.md on this computer, not in this project", and "~/.coder/rules/api.md" for a rule.
- Paused cloud chats keep their old wording; no cloud code was removed.
- Tests: new `coder/test/personalwording-1216.test.mjs`; `memory-1202` updated for the new setting.

## 2026-12-16: Desktop app 0.1.55

A new desktop build with today's work: permission questions sit in the chat; the
Memory page reads from your computer and has the auto memory switches; no limit on
chats; the sandbox matches the reference app; the New chat and waiting-dot fixes.
Release notes in `coder/desktop/release-notes/0.1.55.md`. Tried live in the desktop
app before the build: the bar, the All folders window (All on, All off, Mixed) and the
chat's /memory all show the same setting.

## 2026-12-16: Auto memory switch on the Memory page (mockup "I")

On the Memory page's **Auto memory** tab there is now a bar along the bottom of the notes side: "Auto memory for <folder>"
with a switch for the folder picked in the Folder menu, and "All folders…" on the right. Nothing else on the page changed
(both tabs, the folder menu, the notes and the note view are as before). On the branch `helper-memswitch-1216` (not merged,
not deployed).

- **One setting.** The bar, the new window and the chat's `/memory` switch all change the same thing: the folder's auto
  memory on this computer, sent with each turn. Flip it in one place and the others show it.
- **All folders….** A small window titled "Auto memory": an "All folders" switch first (it says "Mixed" when some are on
  and some off), then every folder on this computer with its path (or GitHub repository), how many memories it has, and
  its own switch, and Done.
- **New folders follow All.** If you last turned All folders off, a folder Coder sees for the first time starts off;
  otherwise it starts on.
- **Settings files still win.** If a folder's `.coder/settings.json` (or the computer's variables) turns auto memory off
  or on, its switch shows that, can't be flipped, and says why ("Turned off by autoMemoryEnabled in .coder/settings.json.").
- **In a plain browser** the bar is there but disabled: "Open the desktop app to change this."

Tests: `coder/test/memswitch-1216.test.mjs` (in a real browser with the desktop app faked). Screenshots:
`docs/screens/memswitch-1216-bar.png`, `memswitch-1216-window.png`, `memswitch-1216-window-mixed.png`,
`memswitch-1216-bar-forced.png`, `memswitch-1216-browser.png`.

## 2026-12-16: New chat no longer taken over by the last chat; running chats show their dot after a reload

Two bugs from the live test in the desktop app, fixed on the branch `helper-newchatrace-1216` (not merged, not deployed):

- **New chat clicked while the app was still opening.** For about 3 seconds after the app opens, it loads your chats and
  then reopens the last one by itself. If you clicked New chat in those seconds, the new-chat screen showed, but the old
  chat opened over it a moment later and your next message went into that old chat (twice in the live test). Now
  anything you click while it loads wins: New chat, or a chat in the sidebar. The automatic reopen is cancelled, and a
  chat that was half-opened is dropped, so the message you type starts a new chat. A page you open meanwhile (Settings,
  Pages, Schedule) stays open as before.
- **No dot on running chats after a reload.** A chat still working, or waiting for your yes, showed no dot in the
  sidebar after the page reloaded, until you opened it. Now, as the app opens, it asks this computer which local chats
  still have a turn running and follows them in the background: the working dot, or the blue "Waiting for you" dot,
  shows right away, and desktop notifications work for their new steps. The chat on screen doesn't change, and when you
  open one of them later its steps show once, not twice. Steps from before the reload don't notify you again.

Tests: `coder/test/newchatrace-1216.test.mjs` (in a real browser with the desktop app faked).

## 2026-12-16: Plan's "run outside the sandbox", and no more 50-chat limit

Two of your answers, done on branch `helper-planretry-1216` (not merged, not deployed).
- **Plan and running a command outside the sandbox** (you said "Match Claude Code"). When the sandbox is on and a command
  that failed inside it is tried again outside, Plan no longer always shows a card. As in the reference app, the safety
  checker decides, the same as in Auto: it is told the command wants to run outside the sandbox, and if it says no, the
  command does not run. If auto mode is turned off, Plan shows the card as before. Everything else about Plan is the same:
  what your Manual list says Ask still asks, Never still refuses, and with "block reads outside" on it always asks.
- **No limit on chats** (you said "No limit, since it is in the user's device"). A new chat used to stop at 50 with "at most
  50 projects". Local chats now have no limit; tried with 120 chats, all of them start and all show in the list. The old
  limit stays only on the paused cloud chats.

## 2026-12-16: A button to delete the old cloud memory

You said "Yes delete it, the stuff in the cloud". There is now a button for it, "delete cloud memory", made the same way
as "delete cloud chats". Branch `helper-delcloudmem-1216` (not merged, not run, not deployed).
- **What it deletes**, for every account in Coder's storage: the old auto memory the cloud chats kept for each repository
  (`memory/`), and the personal instructions and rules from the Memory page (`instructions/`).
- **What it keeps:** every chat (local and cloud), settings, workflows, environments, connectors, GitHub links, plugins,
  pages and all of Gloopy's data. It also keeps each folder's permission rules (Always allow, Ask, Never): those live in a
  folder called `rules/`, but they are not memory, and local chats still use them. The list shows them so you can see.
- **How to use it:** press it with "list" first (the default). It shows, for each account, how many files and how much
  space are in each folder and a few file names, never what is inside them. It deletes only when you pick "delete" and
  type DELETE in the box. It cannot be undone.
- **Good to know:** local chats today still pick up the personal instructions and rules typed on the Memory page (they are
  added to the ones in `~/.coder/` on the computer). After the delete those are simply empty; the files on your computer
  are not touched.
## 2026-12-16: The old cloud memory is gone from local chats

You asked to get rid of the old cloud things in memory, since we don't use the cloud any more. The reference app keeps
your personal instructions and memory only on your computer, so Coder now does the same. Branch `helper-nocloudmem-1216`
(not merged, not deployed). Nothing stored on Coder's server was deleted; the paused cloud chats' code is untouched.
- **Personal instructions and rules come only from your computer.** A local chat used to get the copy saved on your
  account on Coder's server as well as `~/.coder/CODER.md` and `~/.coder/rules/`. Now it uses only the files on your
  computer. The server no longer sends the account copy, and the app ignores it if an older server still does.
- **The Memory page shows the files on your computer.** Instructions / Rules now lists your personal instructions
  (`~/.coder/CODER.md`) and personal rules (`~/.coder/rules/`). For the folder picked at the top, it also lists that
  folder's own `CODER.md`, `.coder/CODER.md`, `CODER.local.md` and `.coder/rules/`. The desktop app reads them. It is
  still view only: you change them by asking Coder in a chat (you haven't decided about editing on the page yet). In a
  plain browser the page says to open the desktop app.
- **Auto memory lists only "On this computer".** The "Saved by repository" part (old memories kept on Coder's server by
  GitHub repository) is gone from the menu, and the page no longer asks the server for them.
- **The account-wide auto memory switch no longer reaches local chats.** It had no place on the page any more. The
  folder's own switch (`/memory` in a chat) still turns auto memory off or on for that folder. Whether that becomes one
  switch for every folder is still your call.
- **Coder's memory heading says "this project".** Coder is told "YOUR MEMORY FOR THIS PROJECT" instead of "... THIS
  REPO", since a local folder often isn't a repository.
- Screenshots: `docs/screens/nocloudmem-1216-instructions.png` and `docs/screens/nocloudmem-1216-auto-memory.png`.
- Tests: `coder/test/nocloudmem-1216.test.mjs` and `coder/desktop/test/instructions-1216.test.mjs`; older tests that
  expected the cloud copy were updated.
## 2026-12-16: The sandbox, matched to the reference app

You asked for the sandbox (`/sandbox`, off by default) to work exactly like the reference app's. I read its sandbox pages,
the sandbox settings and every sandbox line in its changelog, and compared them with Coder. Most of it already matched.
Four things didn't, and are fixed on the branch `helper-sandboxmatch-1216` (not merged, not deployed):

- **Changing files outside this chat's folders, for a command inside the sandbox.** Since yesterday this check was skipped
  for every command that runs inside the sandbox. The reference app checks permissions first and the sandbox second, so
  its sandbox only replaces the question when you picked "run sandboxed commands without asking". Now: in "ask as usual"
  mode the outside write asks as it does with the sandbox off (in Auto too, where before it went straight to the safety
  checker and ran). With "run without asking" in Manual, it runs with no card and the sandbox stops the write, as before.
  In Plan and Auto, "run without asking" approves nothing, so it asks. Never refuses in every case. Writing to a folder
  the sandbox itself allows (its temp folder, folders you added, `allowWrite`) no longer counts as outside.
- **"Run outside the sandbox" in Auto.** It always showed a card unless a rule allowed the command. In the reference app,
  Auto lets its safety checker decide, and bypass runs it. Now Coder does the same: in Auto the checker decides (it is
  told the command will run outside the sandbox); in bypass it runs; in Manual and Plan the card shows as before. If you
  turned on "block reads outside the folders", it asks in every mode, as there.
- **Sandbox switched on but it can't start** (for example bubblewrap missing on Linux). Commands just ran without it. The
  reference app now refuses the next command once and says the sandbox is off for the session; the ones after run
  without it. Coder does the same now. Not on Windows, where the sandbox never runs. With "require the sandbox" on, every
  command is still refused, as before.
- **npm's log folder** (`~/.npm/_logs`) is now one of the places a sandboxed command may write, as in the reference app's
  defaults, so an npm error log no longer fails inside the sandbox.
- **Left as they are (your earlier decisions):** the "Allow this site?" card shows in every mode (the reference app lets
  bypass through, and in Auto it lets the checker review the sites a command names); the two cards have Allow and Deny only.
- Tests: `coder/test/sandboxmatch-1216.test.mjs` (10); one older test (SF2c) updated for the refusal when the sandbox can't
  start. `coder/README.md`'s "The sandbox" says the same.
## 2026-12-16: The approval card waits in its chat, and a setting changed while it waits

You asked for the card to sit in the chat, not over the whole app, and what happens if you change a setting while it waits.
Branch `helper-inlinecard-1215` (not merged, not deployed).
- **The card waits at the bottom of its chat, just above the message box.** It looks the same and has the same buttons,
  Show changes and No box. Nothing covers the app any more: no grey cover, no blur, and the keyboard is not held on the
  card. While it waits you can open Settings (the avatar, or the new Ctrl+, / Cmd+, shortcut), Pages, Schedule, Plugins
  and Memory, or another chat. When you come back, the card is still waiting. The chat's row keeps the blue "Waiting for
  you" dot as before. Enter and Esc answer the card only while its chat is in front: pressed on Settings, on another page
  or in another chat, they do nothing to it. The card no longer takes the keyboard if you were typing somewhere else
  (for example renaming a chat). In split view, a card in one side blocks nothing in the other. The plan card waits in
  the same place. Question cards were never over the app, so they are unchanged.
- **Changing Permissions while a card waits.** The reference app's docs say a rule change applies "starting with
  Claude's next tool call in the same turn". They say nothing about a prompt already on screen. So this is the safe rule:
  - The card's own row set to **Never**: the card is answered No for you. The step shows "Stopped: Write is now set to
    Never in Permissions.", Coder is told the call was refused by your setting, and the chat carries on without it.
  - Set to **Always allow**: the card stays. Your click is the approval; the new setting applies from the next action.
  - Any other row, or the list the chat isn't using (Manual or Auto): no effect on the card.
- **Permissions changes now reach a chat that is already running**, from its next step. Before, they waited for the next
  message.
- Settings hides the sidebar, as it always has, so the blue dot shows from another chat or from Pages and Schedule.
- Tests: `coder/test/inlinecard-1215.test.mjs` (new). Older tests that expected the card over the app were updated.
  Screenshots: `docs/screens/inlinecard-1215-chat-card-waiting.png`, `-settings-while-card-waits.png`,
  `-other-chat-sidebar-dot.png`, `-never-stopped-line.png`, `-split-view.png`.

## 2026-12-15: Three permission fixes from testing the desktop app

(Deploy fix, same day: two older tests stopped the deploy. A card with no file path, only the runner's own question, now
still names the file, as before; and the rule that hides the card over Settings is written in the form the page's style
tests expect. Nothing behaves differently.)

Found while testing Settings, Permissions in the desktop app today. Branch `helper-permfix-1215` (not merged, not deployed).
- **Commands that change files outside the chat's folder ask in Auto too.** "Changing files outside this chat's folders" was
  on Ask, yet in an Auto chat `touch /tmp/outside-perm.txt` and `touch /root/outside-perm2.txt` ran with no card (in Manual
  the same command asked). Why: in Auto, Coder's command check said "fine" before it ever looked at where the command
  writes, and the safety checker then let it through. Now that check comes first, in every mode: Ask shows the card (in
  Auto too), Never refuses, and no command row on Always allow, and not the safety checker, can skip it. This covers `>`
  and `>>`, tee, touch, cp, mv, mkdir, chmod and the others, `~/…` paths, a `cd` out of the folder before a write, and a
  link inside the folder that leads out. Bypass still asks nothing, and nor does a command that runs inside your sandbox
  (when it is on): the sandbox itself stops its writes outside. Writing inside the chat's folder, or in its own
  scratch folder, runs as before. (Write and Edit outside already asked in Auto; checked again, they still do.)
- **The Write card asks one question.** It said "Make this file in this chat's folder?" and then "Do you want to make this
  edit to perm-ask.txt?". Now it is only the reference app's own question: "Do you want to create perm-ask.txt?" for a new
  file, "Do you want to make this edit to perm-ask.txt?" for a change. Outside the folder it adds where: "Do you want to
  create notes.txt outside this chat's folder (~/Desktop/notes.txt)?".
- **A waiting card stays with its chat.** A card waiting in a chat covered Settings (and Schedule, Plugins, Pages, Memory)
  and blocked every click there. Now the card shows only while its chat is on screen. The chat keeps waiting, and its row
  in the sidebar shows a small blue dot, "Waiting for you", in place of the orange "working" dot. Go back to the chat and
  the card is there. (Settings hides the sidebar, so on Settings nothing shows the dot; Back to app shows the card again.)
- Tests: `coder/test/permfix-1215.test.mjs`; older tests that checked the old card questions are updated. Screenshots: the
  Write card with its one question, Settings, Permissions open and clickable while a chat waits, and Schedule with the
  chat's blue dot.
## 2026-12-15: Four more fixes from testing the desktop app

Found while trying the desktop app live today. Fixed on the branch `helper-livefix2-1215`; not deployed, not merged.

- **ultrathink on the new-chat screen:** in a chat's message box the word shows in rainbow letters, but in the "What do
  you want to work on?" box it showed plain. It now shows in rainbow letters there too, on top of the box's own letters
  (same size and place). That first message then runs at Extra high, as it does in a chat.
- **/btw:** "/btw what is the capital of France?" got "Not in the conversation.", because Coder was told to answer only
  from the chat. Claude Code's side question has no tools but answers with what it already knows, so Coder now does the
  same: it answers from the chat and from its own general knowledge, in one short reply, and only says it doesn't know
  when it doesn't. Still no tools, and still not added to the chat.
- **Scheduled tasks made from a chat:** the card said "Cron 0 10 * * 1-5" and the Schedule page said "Custom: 0 9 * *
  1-5 (your local time)". Both now use the Schedule page's own words, like "Weekdays at 9:00 AM", "Every day at 7:30
  AM", "Every hour at :15" or "Every Friday at 4:00 PM". Only a schedule those choices can't say (for example every 30
  minutes) still shows "Custom: …". The card's instructions are now cut at the end of a word with "…" (they ended
  mid-word, "…and its si"). Claude Code's docs say nothing about the card showing more, so it is a clean cut.
- **/btw, Fork to a helper:** your message in the chat showed the whole note Coder sends to the helper ("(This
  continues a side question asked with /btw …)"), as if you had typed it. It now shows only "/subtask <your question>";
  the helper still gets the whole note. (Claude Code shows no message at all: the fork only appears in its helpers
  panel. Ours keeps the one-line message.)
- Tests: `coder/test/livefix2-1215.test.mjs` (LF1 to LF4, three of them in the browser); one older test updated for the
  card's new words. Screenshots taken at desktop size.

## 2026-12-15: Five small fixes from testing the desktop app

Found while trying the desktop app live today. Fixed on the branch `helper-livefix-1215`; not deployed, not merged.

- **Background window, running helper:** its model read "grok-4.7 · low". It now reads "Grok 4.7 · Low", the same words
  as the model button under the message box (both use one label now).
- **Background window, finished helper:** its card read "general-purpose  earlier-1  Ended". "earlier-1" is Coder's own
  bookkeeping name for a helper kept from earlier; it is no longer shown. The card shows the helper's description (and
  its name, if it has one).
- **"Helper finished" line in the chat:** it read "Background agent aa439643798070798 finished." It now reads
  Background helper “List folder files” finished. (the helper's description, no id). Coder itself is still told the id,
  so it can still message or stop the helper.
- **Narrow chat (split view):** the empty message box's hint "Ask Coder to build, fix or explain something · @ for a
  file" wrapped onto a second line and the box showed little scroll arrows. The box now grows to fit the hint when the
  chat gets narrower, and an empty box never shows scroll arrows.
- **/debug:** it told Coder only the folder of the chat's transcript, so Coder searched all of ~/.coder/projects and the
  search timed out after two minutes. /debug now gives Coder the chat's exact transcript file and tells it not to
  search that folder.
- Tests: `coder/test/livefix-1215.test.mjs` (LF1 to LF7, LF7 in the browser). Screenshots taken at desktop size.

## 2026-12-15: desktop app 0.1.54

The owner asked for a new desktop build. Release notes for 0.1.54 list today's changes: the Background window, opening a chat in split view from the chat, the Schedule page's "From your chats", round markers on multi-answer questions and the tidier split top bar.

## 2026-12-15: One clear time on "From your chats" timers

A one-time timed prompt's card read "Dec 15 at 14:30, once · next 2:29 PM": a 24-hour time and a 12-hour time for the
same moment, a minute apart. Fixed on the branch `helper-timefix-1215`; not deployed, not merged.

- **One-time timers** now say it once, in your computer's clock: "Once · Dec 15, 2:29 PM".
- **Repeating timers** say what they repeat in the same clock style, then the next run: "Every day at 9:00 AM · next
  Dec 16, 9:04 AM" (the date only when it is not today), "Every 10 minutes · next 1:59 PM".
- **The time shown is when it really fires.** A one-time timer set on :00 or :30 goes off up to 90 seconds early (so not
  every timer fires at the same second, as in the reference app), and a repeating one can run up to half its interval
  (at most 30 minutes) late; the card
  now shows that moment, which is why a 2:30 timer reads 2:29 PM.
- What Coder itself is told when a timer runs is unchanged.
- Tests: `coder/test/schedchats-1215.test.mjs` (SCH4, SCH4b in the browser). Screenshot taken at desktop size.

## 2026-12-15: "From your chats" on the Schedule page

The timers and watched pages that left the chat's Background window today now live on the Schedule page, as in the approved
mockup. On the branch `helper-schedchats-1215`; not deployed, not merged.

- **Where.** Left column of the Schedule page, under its own tasks, after a line: "From your chats", with the grey line
  "Timers and watched pages a chat set up while it worked. Stop one here or in its chat."
- **What.** Every chat's, grouped by chat. The chat's name is a small grey link ("Shop ›") that opens the chat. Each row says
  its kind (Timed prompt, Loop, Goal, Watching page), what it runs (one line) and when ("Every 10 minutes · next 2:31 PM",
  "wakes 2:30 PM", "5m so far", "replies to comments" or "replies paused").
- **Stop.** The round Stop turns into "Stop this? Yes No" in the row. Yes does what the chat's old Stop did: cancels the timed
  prompt, ends the loop's wake-up, ends the goal, or pauses Coder's replies on the page. A page already paused has no Stop
  (resume it from the Pages page, as before).
- **Nothing there:** a dashed box, "Nothing scheduled from your chats".
- **How it gets them.** One new call to Coder's server lists every chat's goal and watched pages at once; the timed prompts
  and /loop wake-ups of chats on this computer are kept by the open app, so the page adds those itself. It reads them when
  the page opens and after each Stop.
- The chat still shows its own: the loop line over the box and the goal.

Tests: `coder/test/schedchats-1215.test.mjs`. The users' guide (Scheduled tasks, "From your chats") says the same.
## 2026-12-15: Deploy fix for "open in split view"

The live deploy's tests stopped on one old test that expects every tool in a chat that isn't on your computer. The new "open in split view" ability only exists in chats on your computer, so the test now leaves it out. Nothing in the app changed.

## 2026-12-15: Ask Coder to open a chat in split view

As Claude Code's desktop app does ("Open auth-fix in split view."). On the branch `helper-splittool-1215`; not deployed, not merged.

- **Ask from a chat.** In a chat on your computer, type something like "Open auth-fix in split view." Coder finds that chat
  among your chats on this computer by its name (or a part of it; capitals and dashes don't matter) and shows it on the right,
  beside the chat you are in. If no chat matches, or several do, nothing opens and Coder gets the names to choose from (it picks
  the one you meant or asks you).
- **The card.** In Manual and Plan a card asks first: "Open Auth fix in split view?" with Allow or Deny. In Auto there is no
  card. Settings, Permissions has a new row, "Open in split view" (Helpers): Ask in Manual, Always allow in Auto, and Never
  turns it off.
- **Chats started from this one** would open without a card (except in Plan), as in Claude Code. Coder has no chats started
  from another chat yet, so today this never happens.
- **Only in the desktop app, on a wide window.** On a window narrower than split view allows, Coder is told so and opens
  nothing. It never works from a web browser or the phone.

Tests: `coder/test/splittool-1215.test.mjs` (the tool, the card rules, and the page opening the second pane).
## 2026-12-15: Split view's top bars fit

The fix you approved. On the branch `helper-splitbar-1215`; not deployed, not merged.
- **The problem:** in split view on a 1280px window, the left chat's bar cut its name to "Use yo…" and "Open in" to "Ope";
  the right chat's bar put "Open in ▾" on a second line.
- **Now, in split view only,** each pane's bar is one line: the words "Remote Control" are hidden (the switch stays, and
  says "Remote Control" when you point at it); the chat's name gives way with "…" but always keeps about 9 letters; the
  bar's sides are a little tighter. When that is still not enough room (a 1000px window), the four icons (terminal,
  changes, browser, files) fold into one "⋯" button whose menu lists them with their shortcuts. "Open in ▾" is always whole.
- **A single chat looks exactly as before:** no "⋯", the words "Remote Control" show.
- Tests: split view at 1280 and 1000 wide, both panes (one line, nothing cut, "Open in" whole, "⋯" menu works), and the
  single chat's bar unchanged before and after split view.
- **Fix after the live deploy's tests failed (same day, branch `helper-splitbar-fix-1215`):** on the cloud test machine the
  fonts are wider, so at 1000px "Open in" still ran past the edge. The bar now folds in steps, only as far as needed:
  first the four icons into "⋯", then Share too (it becomes the first item of the "⋯" menu), then the name gets shorter.
  The "⋯" button no longer counts as one of the pane icons, and the split view rules moved to the split view's own style
  sheet. Tested also with much wider fonts.

## 2026-12-15: The Background window

Built from your drawing, with filter option B. On the branch `helper-bgwin-1215`; not deployed, not merged.
- **The link is always there** in a chat, above the message box: "0 running tasks", "1 running task", "3 running tasks".
  It counts only what really runs in this chat. (The old "N finished tasks" and "N earlier helpers" links are gone: those
  are under Show: Finished now.)
- **Clicking it** (or typing /tasks) opens a window called "Background". On the left, five kinds, each with a count:
  Helpers, Workflows, Commands, Monitors, Connectors. Forks are inside Helpers (your change: the reference app lists
  forks among its sub-agents); a helper's card names its type (Explore, general-purpose, your own) and a fork's says Fork.
  A connector's card says "Connector task" (it said "MCP task"). A 0 is pale grey, any other number dark and bold. It opens on
  the first kind with something running, or Helpers.
- **The count** next to each kind is how many of that kind the Show choice lets through (so with "Running" it is the
  running ones, with "All" everything).
- **On the right**, the picked kind's cards as before: name, kind and time, the round Stop while it runs (with the same
  "Stop this?" question where there was one), View transcript, View output, Message. View transcript and Message now
  have a proper gap. A workflow lists the agents inside it under its card. "Stop all" sits top left when two or more
  helpers or workflows run.
- **"Show: Running ▾"** at the top right, with Running, Finished and All (the picked one bold on a light grey row, no tick
  marks). Running is the default, and the browser remembers your choice. Helpers that finished earlier in the chat are
  under Finished.
- **An empty kind** says so quietly in the middle ("No monitors running in this chat", "No helpers or forks running in
  this chat"), with a lighter line saying what that
  kind is.
- **Only what really runs** (your change, "Only one to six"): the chat's scheduled prompts, /loop and its wake-up, /goal
  and the pages it watches are no longer in the window or the count. Their code is kept, parked, until you decide where
  they go.
- **Phone:** the window comes up from the bottom; the kinds become round buttons above the cards.
- **Keyboard:** Esc closes the menu, then the window; the kinds are buttons you can Tab to; the menu works with the arrow
  keys and Enter. Dark mode works.
- Tests: `coder/test/bgwin-1215.test.mjs` (7 tests, with a real browser run), and the older background tests updated.
- **Fix after the live deploy's test run** (branch `helper-bgwin-fix-1215`): four older tests failed. Two said the page keeps
  nothing in the browser's storage; the Show choice is now the one named exception you asked for. One looked for earlier
  forks in their old place; it now checks they sit under Helpers, Show: Finished, still under their parent with (+N). One
  opens the live steps line in an 800px-tall window, where the always-there "0 running tasks" link left the opened box no
  room; it now uses 840px. No behaviour changed. All five test files pass (127 tests).

## 2026-12-15: Release notes for desktop 0.1.53

The "What's new" card for 0.1.52 now lists today's big changes: the Permissions page, Manual mode, split view, /debug and the remembered view, plus the speed and safety fixes. The 0.1.52 build failed on Windows: one test used a folder path that only works on Mac and Linux. That test is fixed, and the notes moved to 0.1.53, the number the next build gets (each build takes the next number).

## 2026-12-15: Split view (two chats side by side)

Built the way the reference desktop app does it. On the branch `helper-split-1215`; not deployed, not merged.
- **Opening it:** in the desktop app, right-click a chat in the sidebar, Open in, Split view. Or hold Alt (Option on a
  Mac) and click the chat. It opens on the right, beside the chat you had open.
- **Focus:** the side you opened or clicked last has focus; the other side is dimmed. Click in a side to focus it. A chat
  clicked in the sidebar opens in the focused side. Clicking a chat that is already showing on the other side just moves
  focus there, so a chat never shows twice.
- **Closing:** Ctrl+Alt+W (Cmd+Ctrl+W on a Mac) takes the focused chat out of split view; the other chat fills the window.
- **Both run at once:** each side is a whole chat (its own box, mode menu, cards, Stop). The right side is the app's own
  page loaded beside the first one, so nothing about a single chat changed. When a chat that is working in the background
  is opened on the other side, that side takes over following it, so its steps are never shown or saved twice.
- **Not offered** on a window narrower than 1000 pixels or on the phone; narrowing the window closes the right side.
- **Left out:** asking Coder in a chat to "open auth-fix in split view". It needs a new Coder tool (with its Permissions
  row, the desktop app and the agent), so it is better as its own change. Say if you want it.
- Small limits for now: Remote Control's switch and the Browser pane's dev-server list work best on the left side; the
  right side has no Remote Control pill.
- Screenshots: the right-click menu, and two chats with the left one dimmed.
- Tests: `coder/test/splitview-1215.test.mjs` (menu, Alt+click, focus and dimming, sidebar clicks, the close key, two
  chats running at once, taking over a background turn, narrow windows, the /pane page's headers).
## 2026-12-15: Questions with several answers use round circles, like the single-answer card

You sent the single-answer card and said "bro like this". So a question where you can pick more than one answer now
looks the same as one where you pick one: round circles that fill with a dark dot when picked, no square tick boxes, no
switches. You can still pick several answers, and clicking a picked one un-picks it. Everything else stays: "Choose any",
Add notes, Other with its box, Skip and Submit, the keyboard. Done on all three: Coder's own question card, the same card
on Remote Control (its single-answer circles are now dark too, so both kinds match) and a connector's question. Dark mode
matches as well. On the branch `helper-qround-1215`; not deployed, not merged. Screenshots: the card with two answers
picked, next to a single-answer card. Tests: `coder/test/qcard-1211.test.mjs` (QC4) and
`coder/test/switches-1215.test.mjs` (SW1b).

## 2026-12-15: Question cards have tick boxes again

You said "the questions dont need switches lol, it was for the settings". So a question where you can pick more than one
answer shows tick boxes again, exactly as before this morning: Coder's own question card, the same card on Remote Control,
and a connector's question with several answers. The settings keep their switches (a connector's parts, the Import list,
feedback's "include this conversation"). On the branch `helper-qticks-1215`; not deployed, not merged.
Screenshot: the card with two answers ticked. Tests: `coder/test/switches-1215.test.mjs` (SW1b) and
`coder/test/qcard-1211.test.mjs` (QC4).

## 2026-12-15: Eleven small changes to match the reference (batch)

On the branch `helper-batch-1215`; not deployed, not merged. 8 of the 11 are built; 3 are written up below for you to decide.
- **Helper names**: a name can be given to a new helper even while the old one is still running. A message to the name
  goes to the newest; the older one is still reachable by its id. Only "main" is kept for the chat itself.
- **/debug** now turns on a real log file for that chat on your computer (`~/.coder/debug/<chat>.txt`): each turn's model
  requests (time and tokens), steps (exit code and time), errors and connector failures. Secrets are hidden and your
  messages are never written. It stops at 1 MB and carries on in a new file; only the 40 newest logs are kept.
- **/btw, Fork to a helper** while Coder is busy now starts the helper right away, instead of waiting for the turn to end.
- **Output styles**: if you edit a style's file in the middle of a chat, Coder follows the new text from your next message.
- **MCP tasks**: when a local connector runs a tool as a task and it finishes after Coder has answered, the chat wakes up
  and Coder carries on with the result.
- **Local connector sign-in**: servers that read app documents get Go Farther's own (served at
  `/api/coder/connectors/local-client.json`), so nothing has to be registered; other servers register as before.
- **Switches**: the last tick boxes are now on/off switches: the parts of a connector, the Import list, questions where you
  can pick more than one answer, and feedback's "include this conversation". (The sign-in and payment "save" boxes stay.)
- **Normal / Verbose view (Ctrl+O)** is now one choice remembered for every chat and after the app restarts.
- **Not built, waiting on you**: installing plugins from non-GitHub hosts to the account (needs a choice of how),
  keeping connector secrets in the computer's own password store (needs a new desktop build), and connector questions
  while the chat is idle (needs a new card and page work). The details are in the hand-back.

## 2026-12-15: Permissions page and Manual mode

Built from your decisions on the mockup. On the branch `helper-perms-1215`; not deployed, not merged.
- **Manual / Plan / Auto** is back in the chat box, the new-chat screen and the Schedule page. New chats start in Auto.
  Ctrl/Cmd+Shift+M goes Manual, Plan, Auto. A plan's card offers "Yes, and use Auto" or "Yes, and use Manual".
- **Settings, Permissions** replaces the Tools page. At the top, a Manual | Auto switch that only picks which list you're
  editing, then chips to jump to: Tools, Bash commands, PowerShell commands, Connectors, Folders, Sandbox, Special
  permissions.
- **Bash and PowerShell commands**: one row per kind of command, plus "Any other command". Risky ones (sudo, download and
  run, force push, hard reset, disk wiping, shutdown, scheduled jobs, changing file owners on system folders, installing
  packages) are Ask or Never only; Ask waits for you even in Auto.
- **Connectors**: one choice per tool, the same in every mode. A tool whose maker says "always confirm" (like a trade)
  can't be Always allow.
- **Special permissions**: the safety checker (now also in Manual and Plan, for anything that would run without you
  saying yes; Ask shows you its reason), with a switch "Check every Always allow command" (on); password and key folders
  (.ssh, .aws and the others); **changing files outside this chat's folders** (Ask in Manual and in Auto to start, as it
  always asked; Never refuses); **editing safety hook scripts** (Ask in Manual and Auto to start: any change to a script one
  of your hooks runs asks "Coder wants to change your hook script …. Allow?", in every mode, even when the page would
  let the edit run; Never refuses); deleting important folders. The old switch "Check edits to safety hook scripts in
  Auto" is gone; if you had turned it off, it is not carried over: the new row starts on Ask, as you wanted it to
  always ask.
- **Folders**: "Reading files outside this chat's folders" is now a normal row. Manual: Always allow, Ask or Never (Ask
  to start). Auto: Always allow or Never (Always allow to start, as Auto read outside without asking before). It takes
  the place of General's switch "Ask before reading files outside this chat's folders": if you had turned that off, the
  Manual row starts on Always allow.
- **Gone**: "Refuse instead of asking" (Settings, General), the Glob and Grep switch (now automatic), the ask_user and
  plan-approval rows, General's switch for reading outside folders. Network drives moved from General to Permissions.
- **A scheduled task made from a chat** can now be set by Coder to Manual, Plan or Auto (never Bypass). The card that asks
  you to create it shows "mode:" with the three choices, Coder's picked, and you can change it before clicking Create. If
  Coder gives no mode, the task runs in Manual, as before. Screenshot from the tests: the card with Auto picked.
- **Schedule page, New task**: the Worktree switch is in the new task's form too (it was only in Edit), off to start,
  available when the folder is a Git repository. Screenshot from the tests: the new task's form.
- **Schedule page, Always allowed**: a run's "Always allow" answers are now kept for the task's FOLDER, as Claude Code does,
  and every scheduled task working in that folder shares them. Each task's page still shows the list, now titled "Always
  allowed in <folder name>", with Remove (which removes it for every task there). Lists saved per task before are moved
  into their folder's list when the app starts.
- **A scheduled task's chat** now opens in the task's own mode (a Manual task, or an old one saved as Bypass, in Manual),
  not in Auto like a new chat.
- Your old Tools page choices are kept as the Manual list; the Auto list starts from them (Never stays Never).
- **If your old Bash row was "Always allow"**: every ordinary command row starts on Always allow, in both lists, except
  "mkdir, cp, mv" in the Manual list, which starts on Ask (a copy or move can overwrite a file). So in Manual, cp, mv and
  mkdir ask until you set that row to Always allow. chown, chgrp, dd and the other risky commands are risky rows now: Ask in
  Manual and Never in Auto to start, whatever the old Bash row said.
- **Plan never changes things on the safety checker's word**: in Plan, a command your Manual list asks about now shows
  its card; before, the checker could let it run in Plan when nothing on the page named it.
- **Scheduled tasks**: a new task made on the Schedule page starts on Auto, like a new chat; one made by Coder from a chat
  starts on Manual unless Coder or you pick another mode on its card.
- Tests: `coder/test/permissions-1215.test.mjs` and `coder/test/sched-mode-1215.test.mjs`, older tests updated where they
  pinned the old page or the old "Auto means Manual" names.
## 2026-12-15: The "Coming later" connectors are gone from the page

You said: "dont put those 24 on the frontend, delete them for now". Not deployed yet.
- **Discover shows only connectors you can connect.** The "Coming later" section is gone. It held the 33 servers whose sign-in
  refused Go Farther: the 24 that only let in apps on your computer (Square, Intercom, Dropbox, Plane, Buffer …) and the 9 that
  let no new app register (Figma, Salesforce, Gong …). All 33 are taken out of the catalog and the page is no longer sent them;
  their logo files are deleted. The four older "later" ones (Render, Postmark, Aikido, Redis) no longer show either.
- **Kept for later:** `docs/future-changes.md` lists each one (company, name, address, why), with the two ways back: connect
  from this computer in the desktop app, or ask each company to register Go Farther. (Dropbox lets Claude in through a
  partner address, `mcp.dropbox.com/claude_app_mcp`.)
- Discover now has 250 servers to connect. Tests: `coder/test/catalog-1215.test.mjs`.

## 2026-12-15: Five things from Claude Code: shortcuts, Verbose view, REVIEW.md, ultrathink, /clear with a name

You approved these from the docs check; each is built the way Claude Code does it. Not deployed yet.
- **Keyboard shortcuts** (Cmd on Mac, Ctrl on Windows): Cmd+/ shows the list of shortcuts; Cmd+W closes the chat (you
  land on the new-chat screen, the chat stays in the list); Ctrl+Tab and Ctrl+Shift+Tab switch between chats (the one
  you had open before comes first); Cmd+Shift+] and Cmd+Shift+[ go down and up the list; Cmd+; starts a side question
  (/btw); Ctrl+O switches the view; Cmd+Shift+I and Cmd+Shift+E open the model and effort menu (1 to 9 picks a row);
  Cmd+Shift+S lets you click an element in the Browser pane and puts it in the message box. To make room, the desktop
  app's "Close window" moved to Cmd+Shift+W (Ctrl+Shift+W on Windows). Cmd+Ctrl+W is left out: Coder has no split view.
- **Normal and Verbose view** (Ctrl+O): Normal is the chat as it was. Verbose opens every step with what it was given and
  its whole output. Kept per chat while the page is open.
- **REVIEW.md:** `/code-review` now follows the `REVIEW.md` at the top of the repository (taken from the main branch, not
  the one being reviewed), and the ones in folders where files changed.
- **ultrathink:** writing the word in a message runs just that turn at Extra high, then goes back. The word shows in
  rainbow letters in the box, as in Claude Code.
- **/clear with a name:** `/clear first try` names the conversation before it, and /rewind's "previous session" entry
  shows that name.
Screenshots: the shortcut list and a chat in Verbose (light theme), taken in the tests.

## 2026-12-15: Manual mode coming back (planned, not built)

We talked about Auto and scheduled tasks: if a task runs at 9 a.m. while you sleep, anything on "Ask" stops it until you
answer. Claude Code's docs say its Auto doesn't ask for normal things (a safety checker decides) but still asks for anything
you set to "Ask" on purpose. You agreed to bring Manual back and make Auto work that way, after today's live testing, starting
with a mockup. The plan is in `docs/future-changes.md`, "Manual mode back, and Auto that doesn't ask". Nothing changed yet.

## 2026-12-15: Output styles, /btw forks, helper names and five new commands

Built the way Claude Code does them (branch `helper-skills-1215`, not merged or deployed yet):

- **Output styles.** Type `/output-style` to pick how Coder talks: Default (Coder exactly as today, nothing in its
  instructions changes), Explanatory (adds short "Insight" notes about the code) or Learning (also asks you to
  write small pieces yourself, marked `TODO(human)`). `/output-style learning` switches by name. Settings > General
  has the same choice. You can write your own as Markdown files in `.coder/output-styles/` or
  `~/.coder/output-styles/`, and plugins can bring them. The choice is saved in the folder's
  `.coder/settings.local.json`. A change mid-chat reaches Coder from your next message, as a note, so the start of
  the chat stays the same (as Claude Code does, to keep its saved prompt).
- **/btw → helper.** The /btw answer box has "Fork to a helper" (or press `f`): the question and answer become a
  helper that keeps working in the background.
- **/btw about a helper.** With a helper's view open, /btw answers about that helper's work.
- **Helper names reused.** A finished helper's name can go to a new helper; the name then means the newest one. A
  message sent by name to the old one is refused and says which id to use. (One difference: a helper that is still
  running keeps its name to itself.)
- **New commands:** /fewer-permission-prompts, /update-config, /debug, /dataviz, and /list-agents (also /peers),
  which lists this chat's helpers and your other open chats on this computer.
- Agent teams are noted in `docs/future-changes.md` as parked, as you asked.

## 2026-12-15: Every on/off setting is a switch now, never a tick box

Your rule ("every on/off setting is a switch"), on the branch `helper-switches-1215` (not merged, not live yet):
- **34 on/off settings are switches now** (the sliding toggle Settings, General already had), with the same keys and
  the same saving as before. Among them: the Permissions page's "Check edits to safety hook scripts in Auto", the
  Sandbox page's "Hide common credential folders" and "Strict sandbox mode", the Settings switches (Remote Control,
  voice, Keep computer awake, plugins on this computer), "Turn off all connectors", the Schedule page's "Include
  completed" and "Worktree", a plugin's own yes/no settings, a marketplace's auto-update, Gloopy's saved-card options
  (paused) and the share box of a page.
- One shared look (`cd-switch`) for all of them, in Light and Dark; switches that were already drawn their own way
  (the plugin on/off, Glob and Grep, trusting a folder's settings) now also tell screen readers they are switches.
- **Kept as tick boxes on purpose** (picking from a list, or a one-off yes): a connector's parts to add, which
  connectors to import, answers to a question with several answers (question cards, a connector's questions, the
  phone's question card), "Add the conversation to the report" on a feedback card, and Gloopy's "Save to your Vault"
  on a sign-in or payment card (paused). Say if any of these should be switches too.
- A test (`coder/test/switches-1215.test.mjs`) fails if a new tick box appears that is not one of those, and checks the
  Permissions, Sandbox, Settings and Connectors pages in a real browser.
- Added to your preferences: "On/off settings are switches, never tick boxes (2026-12-15)".
## 2026-12-15: A "What's new" card after the desktop app updates

Built to mockup A, a bit bigger as you asked. Branch `helper-whatsnew-1215` (not merged, not deployed).

- **After the app updates,** the first time it opens it shows a card in the middle of the dimmed page: "Version 0.1.52",
  "What's new in Coder", "The app updated while it was closed. Here's what changed.", then the Fixed and New lists, a ✕,
  "See all updates" and a black Got it. Escape, ✕, Got it or a click outside close it. It shows once; not on a first
  install, and never for the AI part's own quiet updates (only when the app itself got a new version). Only in the
  desktop app, never in a plain browser. A long list scrolls inside the card; it fits a small or narrow window.
- **"See all updates"** opens the same card listing every version's notes, newest first. **/changelog** (also
  /release-notes) opens it from the message box, in the desktop app.
- **The notes live in the repository,** one file per version: `coder/desktop/release-notes/0.1.52.md`, with lines
  starting "Fixed:" or "New:". The build puts them in the app. **Before you press "build desktop apps" with publish,**
  the file for that version must be there (the version is 0.1.<the run's number>; the next is 0.1.52 if no other build
  runs first). If it is missing, the publish stops at once and says which file to add.
- The notes written for 0.1.52: twice-as-fast follow-ups, the chat free as soon as the answer shows, commands that reach
  outside the folder asking first, sensitive files asking in Auto too, plugin/connector/skill changes reaching open
  chats at once, and this card with /changelog.
- Tests: `coder/desktop/test/whats-new-1215.test.mjs` and `coder/test/whatsnew-1215.test.mjs`.

## 2026-12-15: Scheduled tasks from a chat, new task options, and "Chat finished" every time

Three items from the 2026-12-14 check, built the way Claude Code does them (on a branch, not deployed yet):
- **Ask Coder to schedule things.** In any local chat you can now say "set up a daily code review every morning at
  9am" or "remind me at 3pm tomorrow to check the deploy", and Coder makes the task on the Schedule page. It can also
  list your tasks, change them, pause them and resume them. It can't delete one (you do that on the page). Making or
  changing a task asks you first; you can change that on the Permissions page (Scheduling).
- **New task options on the Schedule page:**
  - a **Worktree** switch in the Edit form, so each run works in its own copy of a Git folder;
  - an **Always allowed** list on each task's page: when a run asks and you choose Always allow, it is kept with that
    task, and each one has a Remove button;
  - **Include completed** in the list's filter menu, to show one-time tasks that already ran;
  - **Keep computer awake** in Settings, General: while the app is open, the computer doesn't fall asleep when idle,
    so tasks run on time (closing the lid still sleeps it).
- **"Coder finished" notifications** in the desktop app now come for every chat that finishes while you aren't looking
  at it, not only jobs of 3 minutes or more. The same switch turns them off.

## 2026-12-15: Local connectors catch up with Claude Code (8 of the 13 gaps)

Connectors on your own computer (the ones under /mcp in a local chat) now do what Claude Code's do, on the branch
`helper-lmcp-1215` (not merged, not live yet):
- **"Always ask" tools ask every time,** even in Bypass permissions, when the server marks them so; and a server can
  allow a bigger answer for one tool (up to 500,000 characters).
- **Questions mid-task:** a server can ask you something while a tool runs (a form or a link). It shows on the same
  card web connectors use, and your answer goes back to the server.
- **Folders:** a server can ask which folders the chat works in, and is told when you add one. It can also check the
  app is still there (ping).
- **Resources:** a local server's files show in the @ list, the AI can list and read them, and an @ mention attaches it.
- **Older servers:** a web-address server that only speaks the older connection style now connects.
- **Plugin settings:** a plugin's own settings now reach its connectors.
- **Newer protocol and long jobs:** servers that speak the 2026 version get it, and a long job the server runs on
  its side goes to the background so the chat isn't stuck; you see "MCP task … completed." when it ends.
- **Tool names keep their capitals,** and two tools that differ only in capitals stay two.

Tests: `coder/test/lmcp-1215.test.mjs` (stand-in servers, no paid calls). Not tried in the browser yet: that needs a
deploy, which is your call.

## 2026-12-15: Safety follow-ups: a switch for the hook-script check, PowerShell, and the hidden credentials on the Sandbox page

- **The live deploy failed** on one test that counts the places where the Auto checker blocks a step. Item 3 (hook
  scripts) added one more place, so the count went from 5 to 6. That change was intended, so only the test was updated.
- **New switch: "Check edits to safety hook scripts in Auto"** on the Permissions page, under **Auto**. It is on by
  default, which keeps today's behaviour. When it is off, a change to a hook's script follows your Permissions page like
  any other file (for example, Edit on Always allow goes straight through). It is your own setting, so a project's files
  can't turn it off. The users' guide describes it.
- **PowerShell is covered too.** Writes to a hook's script made with PowerShell (powershell or pwsh) now go to the
  Auto checker as well: Set-Content, Add-Content, Out-File, New-Item, Copy-Item and Move-Item onto it, Remove-Item,
  `>` and `>>`, and `[IO.File]::Write...`.
- **Sandbox page, Config tab:** "Hidden from commands" now lists the credential locations hidden by default
  (`~/.ssh`, `~/.aws` and the others), each marked "default", and says which `~/.ssh` files stay readable. A new
  switch, "Hide common credential folders (default)", turns them off or back on. It is saved in your own settings
  file, never in the project's. Screenshots are in the helper's scratch folder.
## 2026-12-15: Plugins now match Claude Code on five points

Built the five plugin items from last night's docs check. Not merged or deployed yet (branch `helper-plugins-1215`).
- **Our marketplace installs now:** plugins whose source is a git address (`url`) or a folder of a git repository
  (`git-subdir`) install from your account, and pinned commits are respected. 315 of the 316 plugins in our own
  marketplace can now be fetched (before: 55, and not at their pinned commit). The one left, Xcode, runs a command on
  your computer, and the install says so. A git address on another site (not github.com) gets an error naming that site.
  Before, only the first 200 plugins of a marketplace were even read; now up to 1,000 are.
- **"Starts off" plugins:** a plugin whose maker set it to start off is installed on the computer but stays off until
  you turn it on, and an update no longer flips your own on/off choice back.
- **Commands and helpers in plugins:** commands in subfolders get names like `plugin:db:migrate`; a plugin's own list of
  commands or helpers replaces the default folder (with Claude Code's "Default … folder is ignored" note); commands
  written right inside `plugin.json` work; a folder given as a helper is refused with a note.
- **Missing pieces:** a plugin whose required plugin is missing, off or the wrong version stays off, with Claude Code's
  message, instead of loading half-working.
- **Mods:** a plugin's mod file is no longer mistaken for hooks; only real hooks are read, and the mod part is ignored.
Tested with automated tests (no paid calls, downloads faked). Not tried in the browser yet.

## 2026-12-15: Local connectors: signing in now works like Claude Code (gaps 5 to 9)

Five of the 13 local connector gaps are built, all about signing in to a web connector on this computer:
- **Your own OAuth client** (for servers like Slack that don't let apps register themselves): Add local connector, under
  Advanced, now has Client ID and Client secret; `/mcp add --client-id … --client-secret …` does the same and asks for the
  secret in a hidden box. The ID is saved with the connector; the secret is kept only in `~/.coder/mcp-auth.json` on the
  computer, never in the settings file. Before, the sign-in just stopped with "does not let Go Farther register".
- **Sign-in port**: a field under Advanced (and `--callback-port`) for servers that accept only one redirect URL. The
  redirect is now `http://localhost:PORT/callback`, the same form Claude Code uses (it was 127.0.0.1).
- **Staying signed in**: if the server rejects the token, Coder refreshes it and tries once more; it asks for
  `offline_access` when the server offers it, so a refresh token comes back; if a tool needs more permissions, the chat
  says which ("needs additional permissions (scope: …)") and the connector shows Sign in again.
- **Finding the sign-in**: the server's own pointer in its 401 answer (`WWW-Authenticate`) is followed first.
- **Scopes** (added the same day, you approved it): a Scopes field under Advanced, in both Add pop-ups (local and web
  connectors). When it's filled, only those permissions are asked for at sign-in (plus `offline_access` when offered). If a
  tool later needs one that isn't in the list, the message says to add it and sign in again. Claude Code's `mcp add` has no
  flag for this, so `/mcp add` has none either.
- **Paste the address**: signing in now opens a small pop-up. If the browser shows a connection error after you sign in,
  paste the address from its address bar there and the sign-in finishes.
- Not tested live yet (needs the desktop app with a real server). Tests: `coder/test/loauth-1215.test.mjs` (fake sign-in
  server and MCP server, and the page in Chromium). Screenshots: `docs/screens/loauth-1215-add-advanced-light.png`,
  `docs/screens/loauth-1215-paste-light.png`, `docs/screens/loauth-1215-web-scopes-light.png`.

## 2026-12-15: Discover has the new connectors, one card per company, with logos

You said "add the 282, make sure they have their logos" and that Cloudflare should be one connector, not three. Discover
(Plugins, Connectors) now lists every server from the list, by company:

- **One card per company.** Cloudflare is one card. Its main part is Cloudflare's server for the whole Cloudflare API
  (workers, DNS, storage, zones, security and more), which is ticked when you press Connect; the other 15 Cloudflare
  servers (Logs, Builds, Radar, Docs …) are there to tick too. Cloudinary, Vanta (US, EU, Australia), Amplitude (US, EU),
  Plaid, Parallel and Pipeboard's ad servers work the same way. Each part you tick is its own connector with its own sign-in.
- **Logos for nearly all.** 111 companies use Simple Icons' logo, 144 their own site icon (saved once into the app, never
  loaded from their sites). Only Leonardo.Ai shows a letter: its site blocks downloads. All logos together are about 590 KB.
  Your added connectors also show the logo when their address is a catalog one.
- **Search and groups.** A search box (name, group, what it does) and group buttons with counts.
- **Before adding, each server was tried again** with Coder's own sign-in code. All 283 still asked to sign in, but 33
  refused to register Go Farther as an app: 24 only accept apps that sign in on the computer itself (Square, Intercom,
  Dropbox, Plane, Buffer, CircleCI …), and 9 let no new app register (Figma, Salesforce, Gong, ZoomInfo, Salesloft, Sprout
  Social, PitchBook, LSEG, Harness). They show under "Coming later" with the reason, so 250 servers from 222 companies can
  be connected now.
- **A server that lists its tools before sign-in** (Convex, Clerk, Context7 and a few more) connects at once; when one of
  its tools needs a sign-in, it shows "Needs sign-in", and Sign in now opens the sign-in (before, it would never have).

The list is in `coder/src/coder-catalog.mjs`. Tests: `coder/test/catalog-1215.test.mjs`.

## 2026-12-15: Connector fixes (six of the gaps, plus pictures)

Six connector fixes you approved, each matching how Claude Code does it. Built and tested here; not deployed yet.

- **What a connector printed:** when a program connector on your computer fails to start, Coder now keeps the last
  part of what it printed (passwords and keys hidden) and shows it under "Not working": on the connector's Manage page
  and in /mcp, in a "What it printed" box. Before, you only saw "it stopped".
- **"Connected, tools didn't load":** a connector that answers but can't give its list of tools now says exactly that
  on the Connectors page, with Reconnect (it said Running before). Coder also asks for the list again up to 3 times
  when the problem looks temporary (server error, dropped connection), and not for sign-in errors or timeouts.
- **Better error text:** a connector's error keeps the server's own words (not just "answered 402"), with keys hidden;
  very long errors keep their first and last 5,000 characters. For web connectors and ones on your computer.
- **Long tool names:** a tool whose full name is over 64 characters is now left out and named, for you and the AI,
  with why (before, its name was cut short and could clash with another). Grok's own limit isn't written anywhere, so
  64 stays.
- **A connector that finishes mid-message:** its tools are added to the message that's already running, and the AI is
  told, instead of waiting for your next message.
- **Helpers' own connectors:** a helper (agent file) that lists its own servers can now use any kind on your
  computer: a web address (localhost too), one that needs sign-in (it reuses your sign-in for the same address) or a
  command. They start with the helper and close when it finishes. Before, localhost addresses were refused.
- **Pictures from connectors:** GIF and WebP are accepted too (a GIF is shown as its first frame), and the original
  picture is saved to a file the AI can open.

Screenshots: the Connectors list, a Manage page with "What it printed", one with "tools didn't load", and /mcp.

## 2026-12-15: Five safety fixes, now the same as Claude Code

You said yes to matching Claude Code on the five safety items from last night's docs check. All five are built on
the branch `helper-safety-1215`. Nothing is merged or deployed yet.

1. **Auto and the sandbox.** In Auto, "run without asking when sandboxed" no longer lets commands skip the checks. If
   Bash is on Ask on the Tools page, a card still shows. Otherwise the Auto checker still looks at the command. Manual
   is unchanged. The Bash row's note now says "except in Auto and Plan".
2. **Skill and agent hooks in Auto.** An "allow" from a hook written inside a skill or an agent is ignored in Auto, and
   the Auto checker decides instead. Their "ask" and "block" still count. Your own hooks in Settings, and plugins'
   hooks, can still approve.
3. **Changing a hook's script in Auto.** When one of your guard hooks (PreToolUse or PermissionRequest) runs a script,
   for example `scripts/guard.sh`, a change to that script goes to the Auto checker. This covers Write, Edit and
   commands such as `echo ... > scripts/guard.sh`. If the checker says no, the change is not made.
4. **Credential folders hidden in the sandbox.** With the sandbox on, commands can no longer read `~/.ssh`, `~/.aws`,
   `~/.config/gcloud`, `~/.azure`, `~/.okta`, `~/.vault-token`, the Terraform credentials or `~/.gnupg`. In `~/.ssh`,
   the public keys, `known_hosts` and `allowed_signers` can still be read. To turn this off, put
   `"sandbox": {"credentials": {"preset": "none"}}` in your own settings file (a project's file can't turn it off). To
   open just one location, list its exact path in `filesystem.allowRead`.
5. **Hooks with a broken pattern.** A guard hook whose matcher is not a valid pattern now blocks the calls it would
   check, instead of quietly never running. The chat says which setting is wrong, and Settings won't save one. A
   matcher written as a list, such as `["Bash", "Edit"]`, is reported as wrong. For guard events, none of that file's
   hooks load until it is fixed.

Tests: `coder/test/safety-1215.test.mjs` (17 checks, run through the real local runner with a scripted model, with no
AI cost).

## 2026-12-15: No mods in Coder

You said you don't like mods (plugins that change how the app itself looks and behaves), so Coder won't have them.
Coder never had them; the idea parked in `docs/future-changes.md` on 2026-12-07 is now marked dropped. A plugin that
happens to contain a mod still installs, and Coder just ignores the mod part.

## 2026-12-14 (overnight): Full check of Claude Code's docs, and what else happened today

While you slept, four checks read Claude Code's docs (plugins; skills, commands and helpers; permissions, hooks,
settings and sandbox; and everything else) and compared them with Coder. Nothing was built or changed. What they
found is written in `docs/future-changes.md` ("Full check of Claude Code's docs"), next to the 13 connector gaps.
The biggest: five safety items in Auto, hooks and the sandbox; 261 of the 316 plugins in our own marketplace can't
be installed; and the AI can't manage Schedule-page tasks from a chat. Output styles and agent teams are still waiting
for your answer.

Also today, all live on gofarther.dev:
- **Command holes closed:** with Bash on Always allow, odd spellings (`touch -- /x`, `env -C`), other file-changing
  commands (chmod, ln, install, dd, tar, curl -o …), HOME tricks and sensitive files in Auto all ask first now.
  Tested live: `touch -- /tmp/…` and `HOME=/etc cat ~/hostname` both showed a card.
- **Speed:** measured where an answer's time goes (5 small Grok turns on Low, about $0.39), then built the two fixes
  Claude Code also has: the next-message suggestion no longer keeps the chat busy, and plugins, connectors and skills
  are loaded once instead of before every message. Measured live: a follow-up went from about 9.7 s to about 5 s.
- **Local connectors tested live:** a web address and a command (npx) were both added and used by a chat.
- **Desktop app 0.1.51** published (connectors page, stop note, Stop fix).

## 2026-12-14: Local connectors tested, and 13 gaps noted for later

Both kinds of local connector were tried in the desktop app: a web address on this computer and a command (npx). Both were added, showed on the list, and a chat used both after asking first. A full check of Claude Code's connector docs found 13 things local connectors are missing; you said "note it", so they are listed in `docs/future-changes.md` and nothing is built yet.

## 2026-12-14: Deploy fix for the speed test

The first deploy of the speed fixes stopped on the new speed test: on GitHub's test machine it could not find its browser, because the test moves the home folder first. It now remembers where the browser is before it does. Nothing in the app changed.

## 2026-12-14: Two speed fixes: the suggestion no longer holds the chat, and plugins aren't fetched before every message

Both as you approved, done the way Claude Code does them. Branch `helper-speed-1214` (not merged, not deployed).

- **The grey next-message suggestion comes after the turn, not inside it.** Before, the chat stayed busy for 3 to 11.5
  seconds after each answer while Coder asked Grok for the suggestion. Now the chat is idle as soon as the answer shows
  and you can send right away. The suggestion appears in the box when it arrives, but only if you haven't started typing
  or sent something; a message sent meanwhile cancels it, so it never slows the next turn.
- **No suggestion when Grok's cache is cold.** If less than half of the last answer's input came from Grok's cache, no
  suggestion is asked for (Claude Code skips it then too). This cuts the costly cache-miss suggestions.
- **The switch you already had still works.** Settings, General, "Prompt suggestions": off means no suggestion request at
  all. Nothing new was added to Settings.
- **Plugins, connectors and skills are loaded once per chat, not before every message.** Before, each message waited
  1.2 to 2.6 seconds while the computer fetched them from Coder's server. Now the first message loads them and later
  messages use that copy. When you add or change a plugin, connector or skill on Coder's pages, the open chats on this
  computer are told and load them again straight away. After each turn they are also refreshed quietly in the
  background, so a change made on another device is picked up. Skill files and plugins on this computer are still read
  fresh before each message, and a connector on this computer that says its tools changed is refreshed at once.
- **Different from Claude Code:** an account connector (from Coder's Settings) has no way to tell this computer its tools
  changed, so that one is picked up by the refresh after the next turn instead.
- Tests: `coder/test/speed-1214.test.mjs` (the real local runner with a pretend Grok, and the page).

## 2026-12-14: Commands that reach outside the chat's folder ask, however they are written

The four holes left after this morning's ~ fix, all closed as you approved. Branch `helper-holes-1214` (not merged, not
deployed).

- **Odd spellings ask.** With Commands on Always allow, `touch -- /somewhere/x`, `touch /somewhere/a*`,
  `cp --parents /somewhere/a docs/`, `env -C /somewhere touch x` and their `~` forms ran with no card. Now any path such a
  command names outside the chat's folders asks, and the card names where it lands. `cd /etc && cat passwd` and
  `env -C /etc cat passwd` (reading outside after moving there) ask too; a `cd` out of the folders is no longer something
  Always allow approves.
- **More commands are checked.** chmod, chown, chgrp, ln, truncate, install, rsync, `dd of=`, `tar -C`, `unzip -d`,
  `curl -o`, `wget -O`, unlink, shred and mkfifo on a path outside the folders now ask. Inside the folder they run as before.
- **Setting HOME doesn't fool it.** `HOME=/etc; cat ~/passwd` (and `export HOME=…`) was judged with your real home. Now a
  command that sets HOME has its `~` and `$HOME` paths treated as unknown, so it asks.
- **Sensitive files ask in Auto.** A command that writes a sensitive file (`cp a.txt ~/.bashrc`, `echo … >> ~/.bashrc`,
  `.husky/pre-commit`, `.gitconfig` …) now shows the same "sensitive file" card as Write and Edit, in Auto too; before, the
  safety checker decided with no card. This differs from Claude Code, whose auto mode lets its checker decide; it is your
  call to match Write and Edit.
- **PowerShell:** `Copy-Item`/`Move-Item -Destination`, `Out-File`/`Tee-Object -FilePath` and `Invoke-WebRequest -OutFile`
  to a place outside the folders now ask, as `New-Item` and `Set-Content` already did.
- **Unchanged inside the folder:** `touch a.txt`, `cp a b`, `chmod +x ./run.sh`, `ln -s src dst`, `npm test` and the like
  still run with no card on Always allow. One small change: a loop such as `for f in *.sh; do chmod +x $f; done` now asks,
  because the file in `$f` can't be known before it runs (as `touch $f` already did).
## 2026-12-14: Connectors deploy fix

The connectors redesign's deploy stopped at a test that still looked for the old label "Use your own OAuth client". It now sits under "Advanced" in the custom connector pop-up; the test checks the new label. Nothing behaves differently.

## 2026-12-14: Stop now ends a command that was still starting

Found in today's test with two real chats: pressing Stop (or another chat's stop_chat) in the first moment after a long
command appeared did nothing; the command ran its full 40 seconds, and only then said it was stopped. The Stop came while the
command was still being started, before there was a process to end, and nothing ended it once it did start. Now any command,
hook or helper's command that a stopped turn starts is ended the moment it starts, with everything it started, and no
further step runs. Tried with the real runner: Stop and stop_chat at 0, 50, 100 and 300 ms, and once the command runs, each
ended in about a tenth of a second with its process gone (before the fix, the turn was still running 20 seconds later).
Branch `helper-stoprace-1214`; test `coder/test/stoprace-1214.test.mjs`.

## 2026-12-14: A chat stopped by another chat is told who stopped it

When one chat stops another chat's work (stop_chat), the stopped chat already showed the row "Stopped by another chat:
<name>." on screen, but its AI saw the same thing as when you press Stop. Now, as you approved (Claude Code does the same,
telling a session that another session stopped it), on that chat's next turn its AI gets one short note: its previous turn
was stopped by another of your chats, named with its title and its address (chat:<ref>); you did not press Stop, and the stop
is not your instruction or your approval of anything, so it should not assume you wanted it stopped, and should ask you if
unsure whether to go on. The note comes once, then is gone. Your own Stop button works as before, with no such note. Tests
run the real runner twice with a pretend model. Branch `helper-stopnote-1214` (not merged, not deployed).
## 2026-12-14: The Connectors tab is one list, with one + Add

Built to the mockups you approved today. Plugins, Connectors now shows every connector in one table: GitHub and your web
connectors say **Web** (GitHub said "Built in" before), and the ones that run on this computer for the open local chat's
folder say **Local**, with their status (Running, Needs sign-in, Not working…) and the same buttons as before (Manage opens
Sign in, Reconnect, Remove and the tool choices). The separate "On this computer" section and its two buttons are gone.
GitHub got a Manage button too, opening its existing panel. The columns now line up under their headings.

The one **+ Add** opens a small menu: Custom connector, Local connector, and Import from another app. Without a local chat
the last two are greyed out and say why. Both Add pop-ups have one field (the server's address, or the command), a plain grey
"only use connectors you trust" line, and an Advanced section for the rest (the name, when to sign in and your own OAuth
client; or the name, keys and where it is saved). Leave the name empty and it is taken from the address or the command's
package (for example `npx -y @modelcontextprotocol/server-filesystem .` becomes "filesystem"). Escape and Cancel close both
pop-ups (Escape did nothing on the custom one before). The users' guide says the same. Tests: `connlist-1214`, and the older
connector tests now check the new layout.
## 2026-12-14: /help keeps the keyboard in its search box

Now and then, opening /help left the keyboard in the message box instead of the window's search box (a redraw from the Enter that opened it took it back). It failed a deploy today. The window now takes the keyboard back once, a moment after it opens, unless you've already clicked inside it.

## 2026-12-14: Deploy fix for messages between chats, round 2

The deploy stopped at five tests that still checked the old wording of the @ list and the old count of the desktop app's
private paths. Nothing behaves differently: the new chat paths are, as before, only for the desktop app itself, never the
page, and the @ list's chats group is as approved. The tests now check the lists as they are. Branch
`helper-chatmsg2fix-1214` (not merged, not deployed).

## 2026-12-14: Messages between your chats, round 2 (waiting for your OK on the screenshots)

Your decisions, built on branch `helper-chatmsg2-1214` (not merged, not deployed):

- **A busy chat reads a message when it finishes.** A message to a chat that is working now waits until its current turn
  ends, then starts a new turn there; it is no longer read in the middle of the work. Several waiting messages are read
  together in one turn. An idle chat still starts right away.
- **The sender's name is a link.** On the purple bubble, the name of the chat that sent it opens that chat. If that chat is
  gone, the name is plain text.
- **What was sent.** In the sending chat, the step "Messaged a chat: …" opens to show the message itself.
- **Three new abilities, each with its own row on the Permissions page (Ask unless you change it):** read another chat
  (its name, busy or idle, its recent messages; it changes nothing there), rename another chat (the sidebar follows), and
  stop another chat (as pressing Stop there; the card asks "Stop <chat>?", and the stopped chat shows "Stopped by another
  chat: <name>."). Only your main chat can use them, never a helper. Stopping an idle chat does nothing and says so.
- **@ a chat.** Typing @ in the message box now also lists your other chats on this computer (busy or idle), under "Chats
  on this computer". Picking one tells Coder exactly which chat you mean.
- **Coder knows its own name.** The list of chats Coder sees starts with "You are: <this chat's name>" (not on screen).
- **The limit is a setting.** Settings, General, Helpers: "Messages a chat can send to other chats before waiting for
  you", 100 by default (it was a fixed 20), from 1 to 100,000.

Tests: `coder/test/chatmsg2-1214.test.mjs` (two real chats on one computer, and the page).
## 2026-12-14: Switching work copies (worktrees) mid-chat

Your go-ahead: "add switching work copy mid chat". Built on branch `helper-wtswitch-1214` (not merged, not deployed).

Coder already had the two tools for this (`enter_worktree` and `exit_worktree`, the reference app's EnterWorktree and
ExitWorktree), so no new tool was added and the Tools page is unchanged. What changed:

- **Switching from one work copy to another now works properly.** While a chat is in a work copy under `.coder/worktrees/`,
  Coder can move straight into another one there by giving its folder (the reference app's rule: from inside a work copy
  only a folder works, and it must be under the repository's worktrees folder). The one it leaves stays on disk, untouched,
  and the chat's answer says so. A step row reads "Switched to worktree <name>".
- **Leaving after a switch goes back to where the chat started.** Before, leaving after a switch went back to the work copy
  it had switched away from. Now it goes back to the folder the chat was in before the first move (for example the
  project's `src` folder), as the reference app does.
- **Asking for a brand-new work copy from inside one** is still refused, as in the reference app, but the message now says
  how to switch instead (give the folder of an existing one) or to leave first.
- **A real bug fixed on the way: a local chat forgot its work copy on the next message.** The check at the start of each
  message ran in the project's folder instead of where the chat's commands were, so from the second message on the top bar
  lost the work copy, the protection of the main folder was off, and leaving no longer knew where to go back to. It now
  checks in the right place, and the folder to go back to is kept on disk with the chat, so it also survives a reload of
  the page and a restart of the app.
- **No more false "deleted or moved" note.** After Coder removed a work copy, the next command's answer said that command
  had "deleted or moved" the files Coder had read there. It no longer blames the next command.
- Already fixed earlier today (checked, nothing more to do): work copies on a Mac (zsh) and git's real reason when a work
  copy can't be made.

Not built: a menu item on the page to move the chat yourself (the coordinator asked to skip it; you can ask Coder in words,
"work in a worktree" / "leave the worktree"). Not tried live in the desktop app or with Grok (a helper can't).

Tests: new `coder/test/wtswitch-1214.test.mjs` (4 tests, the real local runner with real git, a scripted model, no AI
calls: enter, write in the work copy and not the main folder, leave and keep, switch by folder, refusals, a runner restart,
remove); `worktree-5-1208` updated for the new line. All 16 worktree test files pass (135 tests). Desktop `npm test`: 156
of 157; the one failure (DK5, the terminal pane) fails the same without this change.

## 2026-12-14: One-pop-up deploy fixed

The deploy of the one-pop-up change stopped at a test that checked the exact wording of a line the change had moved. Nothing behaves differently; the test now checks the line where it lives now.

## 2026-12-14: One card, not two, for a write that lands outside the chat's folder

Your decision ("make it one pop up"), built on branch `helper-onecard-1214` (not merged, not deployed). In the desktop app, a
chat asked to write `linkdir/z.txt`, where `linkdir` is a shortcut (symlink) in the chat's folder that leads outside it,
showed two cards for that one write: first "Make this file in this chat's folder?" (wrong, it lands outside), then, after
Yes, the outside card. Claude Code works out where a shortcut leads before it asks, and asks once. Coder now does the same:

- A write, an edit or a notebook edit that lands outside the chat's folders (through a shortcut, or by its own path) gets
  one card: the outside one, naming where it lands, with the change shown. Yes writes it, with no second card. No writes
  nothing.
- This is the same in Auto, Manual and Plan, with Write on Ask or on Always allow: a write outside always asks.
- A write that lands inside the folder keeps today's single normal card.
- Nothing chosen on an earlier card (such as "allow all edits") lets a write outside through without asking.

Tests: `coder/test/one-card-1214.test.mjs` (new), and SL5 in `coder/test/symlink-paths-1214.test.mjs` now expects one card
instead of two.

## 2026-12-14: A write through a shortcut that lands outside now says "outside" on its card

Your decision, built on branch `helper-linktitle-1214` (not merged, not deployed). When Coder writes or edits a file through
a shortcut (symlink) in the chat's folder that really lands somewhere else, the card's question said "Make this file in this
chat's folder?" while the grey line under it said the file lands outside. Now the question says where it really goes, with
your home folder shortened to ~:

- Before: "Make this file in this chat's folder?"
- After: "Make this file outside this chat's folder (~/Desktop/notes.txt)?" (an edit: "Change this file outside this chat's
  folder (…)?"; a notebook: "Change this notebook outside …").

Claude Code treats a shortcut as the file it points to, so the card names the real place. A shortcut that lands inside the
folder keeps today's question. The same now goes for a write to a file outside the folder by its own path (that card said
"in this chat's folder" too). Tests: `coder/test/link-title-1214.test.mjs`.
## 2026-12-14: A small x to un-pick a repository on the New chat screen (waiting for your OK on the screenshots)

Your decision, built on branch `helper-repox-1214` (not merged, not deployed). Once a repository was picked on the New chat
screen there was no way back to "no repository". Now the picked repository (in the GitHub tab, "owner/repo · branch") has a
small grey x; the picked folder's chip under the box has one too. Clicking it clears the pick and does not open the picker;
the tab goes back to "GitHub repository", and a chat started then runs in a fresh scratch folder, as one started with nothing
picked always has. The x is muted and gets darker on hover, in light and dark, and can be reached with the keyboard
("Remove repository" / "Remove folder" for screen readers). Nothing remembers a pick across a reload, so a cleared pick stays
cleared. Tests: `coder/test/repo-chip-x-1214.test.mjs`.

## 2026-12-14: Environment deploy fixed

The first deploy of the environments' network access stopped at its tests: the new file the agent reads for it (`coder-envnet.mjs`) was missing from the paused cloud machine's list of files. Added it; the deploy runs again.

## 2026-12-14: Saved environments get a Description and Network access (waiting for your OK on the screenshots)

Your decision, built on branch `helper-envnet-1214` (not merged, not deployed). Only these two additions; no instructions,
permissions, connectors or skills per environment. Environments stay optional, and one saved before today is unchanged (Full).

- **Description**: one optional line under Name. It shows under the environment's name in the "This computer ▾" menu (and
  in its tooltip), and in the chat's environment card.
- **Network access**: Full / Limited / None. Full is today's behaviour.
  - **Limited** (one site per line, like `api.stripe.com` or `*.example.com`; no `https://`, no path; a wrong line is named
    under the box): sites on the list go through. Any other site **asks first**, as you decided: for commands, the sandbox's
    "Allow this site?" card; for web fetches, the site question with its "always for this site". With nobody there to
    answer (a scheduled or remote run) it is refused. Web search always asks first in such a chat (it can't be held to a list).
    The Permissions page still counts too, and the stricter wins: WebFetch on **Never** fetches nothing; on **Ask** every
    site asks, listed ones too; on **Always allow** listed sites run with no question.
  - **None**: no network for commands, and web fetch and web search are refused, with no question.
  - Package registries are not added for you: add `registry.npmjs.org` and the like yourself (the form says so).
    Connectors are not affected.
- **How it works**: Limited and None turn Coder's sandbox on for that chat with exactly the environment's sites. In such a
  chat, `/sandbox` can't turn it off, let commands outside it or change its sites (it says why).
- **Mac**: commands are fenced (the sandbox is built in). **Linux** (tests only): fenced with bubblewrap. If the sandbox can't
  start, commands are not run at all rather than run with full network. **Windows**: the sandbox doesn't run there, so only
  Coder's web tools are limited; commands are not. The form says so under the control on Windows, and the chat shows a grey
  note once.
- **Safety net**: an older copy of Coder's agent that can't limit the network is never used for a Limited or None chat: the
  chat says to restart the app.
- Screenshots (light and dark, New and Edit with Full and Limited, the menu): in the helper's scratch folder `envnet/`.
- Tests: `coder/test/envnet-1214.test.mjs` 16/16; related sandbox, web fetch, web search and environment tests pass;
  coder/desktop `npm test` 156/157 (the one failure, the terminal pane test, fails the same way without this change).
- Not tried yet on a real Mac or Windows computer, and not live on gofarther.dev.

## 2026-12-14: A switch for reading files outside the chat's folders, and web search asks too

Your decisions: reading files outside a chat's folders should ask by default, "because doing it without letting the user
know is not nice", with its own switch; and web search should ask like web pages do, as in Claude Code ("Web search | Yes |
Permanently per repository"). On the branch `helper-outsideread-1214` (built on `helper-fetchask-1214` with the newest
work merged in). Not merged to `main`, not deployed.

**The switch.** Settings, General now starts with a section "Files outside your folders": one switch, **Ask before reading
files outside this chat's folders** ("Coder asks you first when it wants to read a file anywhere else on this computer,
like your Desktop or your keys in ~/.ssh."), exactly as in your mockup. It is **on for every account**, old ones too.

- On: reading, searching or listing a file outside the chat's folder and the folders you added shows the "outside the
  working folders" card first, also when the path inside the folder is a link that lands outside (the card names where it
  lands). Inside the folders nothing changed. A rule you wrote yourself for that place, like `Read(~/notes/**)`, still
  opens it with no card. Where nobody can answer (a scheduled turn), it is refused at once, as every other card is.
- Off: reads outside run with no card, as from 2026-12-09.
- Writing outside the folders still asks either way. Terminal commands like `cat ~/.ssh/id_rsa` already asked before
  today and still do, on or off.
- Saved on your account like the other General switches, and sent with each message to the desktop app's runner.
- The Permissions page's Read row is unchanged (always allowed); its note now says "A file outside your folders asks first
  (Settings, General)."
- One thing to know: a helper's own file tools still refuse a file outside the folders outright (they never had the card).
  That is stricter than the switch and was so before; I left it.

**Web search.** The WebSearch row now starts at **Ask** for accounts that never set it; a saved Always allow or Never is
kept. Ask shows a card before each search: **Allow** (that once), **Always in this folder** (saved as a WebSearch rule for
that folder, so its later chats don't ask) and **Deny**. Always allow: no card. Never: refused. Nobody there to answer:
refused at once. Plan asks too. Nothing special is done for saved environments, so their own network settings can sit on
top later.

**Screenshots:** Settings, General with the switch (light and dark), the outside-read card (light and dark), the web search
card (light and dark) and the WebSearch row. In the repository: `docs/screens/outsideread-general-1214.png`, `docs/screens/websearch-card-1214.png`.

**Tests:** `coder/test/outsideread-1214.test.mjs` (9), `coder/test/websearchask-1214.test.mjs` (5),
`coder/test/outsideread-page-1214.test.mjs` (4, the real page). Older tests updated where they pinned the old behaviour:
symlink-paths-1214 (SL1, SL3 and SL7 now run with the switch both ways), glob-1208, fetchask-1214 and fetchask-page-1214
(the Read row's note), and the ones that said WebSearch starts at Always allow (permissions-1128, fetchask-1214 FA1), settings and settings-screen-1211
(the new key and section), and the README lists the new key. 122 related test files were run together: 1,376 tests, 1,366
passed, 4 skipped, 6 failed; 5 of those were older tests pinning the old behaviour and now pass. The sixth, cards-park CP8,
fails the same way on the newest work without this change (it is not about reads or search). No AI call was made. Not yet
tried live in the desktop app with Grok.

## 2026-12-14: Web pages ask once for each new site, and reading a file outside the folder asks again

You said: "match Claude Code on that thing, on the whole thing, the env and the sites thing". This is the tool audit's
finding RED-4: in a local chat with the starting choices, Coder could read `.env` or `~/.ssh/id_rsa` and then open any
website with the secret written into the address, and you never saw a card. Both halves now do what Claude Code's docs
say. Not merged to `main` and not deployed: it is on the branch `helper-fetchask-1214`.

**What Claude Code does (its docs, read in full for this):**

- A web page: in its Manual and Accept edits modes it asks before opening a site, except a built-in list of
  documentation sites. The choices are Yes, "Yes, and don't ask again for this site", and No. "Don't ask again" is kept
  for good, for that folder and that site. A redirect to a different site is not followed: the new address comes back and
  opening it asks about the new site. A Deny rule blocks a site, an Ask rule asks every time, an Allow rule skips the
  question.
- A file: inside the project it reads without asking, a `.env` too. Nothing is special about secret files unless you
  write a Deny rule such as `Read(.env)`. Outside the project (for example `~/.ssh/id_rsa`) it asks first in Manual and
  Accept edits. Only its own auto mode and bypass mode read outside without asking.

**What changed in Coder:**

- **WebFetch on the Permissions page now starts at Ask, and Ask means once for each new site.** The first time Coder
  wants to open a site you get a card with the whole address: **Allow** (that one time), **Always for that site**
  (remembered for this folder, listed under Websites in your Permission rules) or **Deny**. The well-known documentation
  sites, and sites your rules allow, open without a card. The row's note says "Ask is once for each new site."
  Screenshots: `docs/screens/fetchask-site-card-1214.png`, `docs/screens/fetchask-permissions-1214.png`.
- **Reading, searching or listing a file outside the chat's folders asks first again**, on the same "outside the working
  folders" card that writing there already uses. This undoes one part of 2026-12-09, when reads outside were made to run
  with no card "as the desktop reference app does": Claude Code's docs say its Manual mode asks, and that is the mode a
  local chat matches. Inside the folder nothing changed, and a project's `.env` is still read without asking, exactly as
  Claude Code does. To keep a file from Coder, add a rule like `Read(.env)` set to Block. Folders you add with `/add-dir`
  count as inside. A rule you wrote that allows a path outside (for example `Read(~/notes/**)`) opens it with no card.
- Terminal commands already agreed: `cat ~/.ssh/id_rsa` asks, `cat .env` in the project does not.
- The same holds for helpers, for Plan, and for scheduled turns. A scheduled turn in the desktop app shows the card in
  its chat and waits for you there, as every other card (a command's, for example) already does, and as Claude Code's
  scheduled tasks do ("When a run is stalled on a permission prompt, find the run's session and answer the prompt
  there"); the turn's own time limit still ends it. Where no card can be shown at all, or with "refuse instead of
  asking" on, the step is refused at once with the reason and Coder carries on.

**What happens to your saved choices:**

- If you never touched the WebFetch row: it is now Ask (it was Always allow).
- If you had saved **Always allow**: it stays Always allow. Any site still opens with no card, so the gap stays open for
  that account until you change the row to Ask. I did not flip it for you.
- If you had saved **Never**: it stays Never. One fix here: a remembered site no longer brings the tool back.
- If you had saved **Ask**: it still asks, but now once for each new site (before, every single fetch asked, the
  documentation sites too), and the card offers "Always for that site".

**What I did not copy, and why:**

- Claude Code sends each site's name to an Anthropic service before opening it, to check it against a block list. Coder
  runs on Grok and calls no such service, so there is no block list. Coder's own checks are unchanged: it refuses
  addresses on your private network, `localhost`, and addresses with a password in them.
- Claude Code's rule that "a link with data packed into it counts as an upload" belongs to its auto mode's second AI
  check. In the modes a local chat uses, every new site already shows you the whole address on a card, so there is
  nothing to add.
- A project's `.env` still reads with no card. Claude Code does the same, and you asked not to add anything stricter.
  So one path is left, as in Claude Code: read `.env`, then a site you already chose "Always" for, or a terminal command
  such as `curl` once Bash is on Always allow. Claude Code's docs say this plainly too.
- WebSearch is untouched (still Always allow). Claude Code asks before a web search as well; that is outside this
  finding, so it is on the list for you to decide.

**Tests:** `coder/test/fetchask-1214.test.mjs` (18 tests: the real permission checks, Coder's real loop with a scripted
model, and the real local runner; the original leak sequence now stops at a card) and
`coder/test/fetchask-page-1214.test.mjs` (2 tests on the real page: the card and the Permissions row). 16 of the 18 failed
before the change. Six older tests that pinned the old behaviour were updated and say so. These two files and the 38
related test files were run together after merging the newest work: 391 tests, 391 passed, none skipped. The whole
suite was not finished here (the machine was overloaded); it runs on GitHub before a deploy. No AI call was made and
nothing was fetched from the internet. Not yet tried live in the desktop app with Grok.

## 2026-12-14: A message from another chat shows just that chat's name

- The grey name above the purple bubble used to add " chat" after the sending chat's title ("MANGO chat chat", "Fix the login bug chat"). It now shows just the title; a notice adds " · notice".
- Tests: peer-bubble-1214 and chat-msg-1211, 14/14.

## 2026-12-14: Write now reads an existing file before replacing it, like edit

You decided this from the tool audit (its YELLOW-5): match Claude Code, write must have read an existing file first.

- **What was wrong.** Coder's `write` replaced a file that was already there even when Coder had never looked at it, and
  then told Grok the file was "current in your context". `edit` refused the very same file. So one tool lost the person's
  text without a word and the other protected it.
- **What Claude Code does** (its tools page, Write): "Claude Opus 4.6, Claude Haiku 4.5, and older models always require
  the read, so a Write to an unread existing file fails with an error … This constraint doesn't apply to new files."
  Newer models may skip the read; Coder had copied that newer way in November. You chose the always-read way.
- **Now.** A new file is written as before, no read needed. An existing file Coder has not read in this chat is refused:
  `File has not been read yet. Read it first before writing to it.` (the same words edit uses), and nothing is written.
  This holds inside the folder and outside it, and for files over 256 KB too.
- **What counts as read**, the same as for edit: a read, a file you attached with `@`, a file a command showed (`cat`,
  `head`, `grep` on one file), and a file Coder made or changed itself in this chat (so write, then write again, works).
- **Kept as they were.** A file Coder saw only part of is still refused until it reads the rest. A file that changed on
  disk after Coder read it is still refused ("File has been modified since read …") until Coder reads it again. A
  notebook, the old-text-format refusal and its wording: not touched.
- **One thing outside write, fixed with it, and why.** Every time a helper started, the whole chat's list of read files
  was emptied. After any helper, Coder's own edit of a file it had already read was refused as "not read yet"; with the
  new rule its write would be refused too. A helper starting no longer empties the list. A helper uses the chat's list
  (Claude Code keeps one list per helper; doing that here means rebuilding the list, so it is left for you to decide).
- **The write tool's instructions to Grok** now say to read an existing file first. The guide (/docs, Write, "When Coder
  reads first") has one new line saying the same. No screenshot was taken of that line.
- **Older tests that counted on the blind overwrite: 6** (three in `found-in-testing`, one in `fix6-flow`, one in
  `local-cmds-1202`, one in today's `symlink-paths-1214`). Each now reads first, or expects the refusal.
- **Tests.** `coder/test/write-read-first-1214.test.mjs`, 19 tests through the real runner and the real tools with a
  scripted model (no AI call): new file, unread file, read then write, part read, write twice, changed on disk, `@`
  file, `cat`, outside the folder, a big file, a helper.
- **Not matched yet, for you to decide.** (1) Claude Code counts the instruction files it loads at the start (CODER.md
  here) as read; Coder does not, for edit or write, so Coder reads CODER.md once before changing it. (2) `edit` still
  lets through a never-read file over 256 KB, and a file read only in part. (3) Not tried live in the desktop app with
  Grok yet.
## 2026-12-14: npm and uv: the Windows build fixed

- The Windows build stopped on one test: the code that finds the app's own npm and uv joined a Mac path with Windows backslashes when the test ran on Windows. Mac paths are now always joined with forward slashes. On a real Mac or Windows computer nothing changes.
- Tests: coder/desktop `npm test` 157/157.

## 2026-12-14: Connectors that use npx or uvx now work on a computer with nothing installed

Your decision, built: both desktop apps now carry **npm** (run by the app's own Node, so `npx` works) and **uv** (so
`uvx` works). A connector "On this computer" started as `npx -y …` or `uvx …` now starts on a brand-new Mac or Windows PC.

- **Their own tools win.** If the computer already has Node/npx or uv/uvx (on PATH, or in the usual places such as
  Homebrew, nvm, volta, `C:\Program Files\nodejs`), the connector uses theirs. The app's copies are only a fallback, and
  are put last on the connector's list of places to look. Checked again every time a connector starts.
- **Coder itself is unchanged**: only connectors see the app's copies, not the AI's commands.
- **Anything else missing** (Docker, Python, …): the connector now says "This connector needs Docker, which isn't
  installed on this computer. Get it from https://www.docker.com/get-started, then use Reconnect." in /mcp and on the
  Connectors page, instead of a technical error.
- **Versions, checked**: npm 11.21.3 (checked against the npm registry's fingerprint) and uv 0.13.12 (checked against
  uv's own published fingerprints). The build stops if a download doesn't match. The app's Node is 24.22.2; a rare
  connector that needs a newer Node will say so (their own Node is used whenever they have one).
- **Size**: about +35 MB for the Mac download, about +13 MB for the Windows installer.
- **Licences**: npm (Artistic-2.0, plus its 143 small packages) and uv (MIT / Apache-2.0) are added to the notices file
  in both apps and to `docs/licenses.md`.
- Tested here: the real app program (Electron 44) in a folder with spaces started a real connector with `npx -y`, with no
  other Node on the computer. Still to try on a real Mac and Windows PC (steps in the helper's report). Nothing was built,
  published or deployed; no workflow was pressed.

## 2026-12-14: Licences: we now host Git's source ourselves, and every app lists what it includes

You plan to charge for Coder. The git in the Windows app is under the GPL, and for a paid product a link to someone else's
copy of its source isn't enough. Your decision, built:

- **Git's source, from us.** gofarther.dev/download/git-source lists the complete source of the git the Windows app
  carries: 50 files (703 MB), one for each of the 61 parts inside it, exactly the versions we ship, each checked against
  its fingerprint. The files go up to our own GitHub page the next time you press "build desktop apps" with "publish"
  ticked (only once per git version; later builds skip it). Until then the page lists them and links to where they come from.
- **Written offer as a backup**: anyone can ask for the source for three years, by writing to support@gofarther.dev.
  **That mailbox needs to exist.**
- **Every app now lists what it includes**: both desktop apps (before, only Windows, and only git), both phone apps
  (before, nothing), and the page (gofarther.dev/third-party-notices.txt). The test suite fails if a new package is added
  without updating the list.
- **The full inventory** is in `docs/licenses.md` (plain English, a table per app, and what to do before charging).
  Almost everything is permissive (MIT and similar). The only strong copyleft is the git in the Windows app, now handled.
  It is not legal advice: a lawyer should look at it before you charge.
- Nothing was uploaded or deployed; no workflow was pressed.

## 2026-12-14: Bundled git: one old check fixed so the deploy passes

- An old test (LB1) checks that the desktop app starts Coder's runner as its own program; a new comment had pushed that line out of the test's reach. The comment now sits above the line. Nothing works differently.

## 2026-12-14: Git comes with the Windows app

A new Windows user had no git on her computer, and picking a GitHub repository said "Connect GitHub in Repositories",
although she had connected GitHub. The real problem was that git wasn't installed.

- **Your decision, built.** The Windows app now brings its own small copy of git (MinGit 2.56.1.2, the copy Git for
  Windows makes for apps to include). If the person already has git, Coder uses theirs. The app's copy is used only when
  they have none. Nothing is added to the computer's PATH or its settings. The Mac app is unchanged.
- **Installing git while the app is open** works at once: Coder looks again each time it needs git.
- **Clear messages.** No git at all: "Git isn't installed on this computer, so Coder can't get the repository. Install
  Git from https://git-scm.com/downloads, then try again." "Connect GitHub" now shows only when git ran and GitHub said no
  with no GitHub connection in the app. Any other failure shows git's own short reason. (Plain text for now: no install
  box, as you're still choosing its look.)
- **No sign-in windows.** None of Coder's own git commands can open Git's login window; commands that use the app's
  GitHub connection turn git's own sign-in helpers off entirely.
- **Commands on Windows.** The app's copy of git has no bash, so on a computer with only that copy Coder runs every command
  in PowerShell and is told so (it is also told that git works). With full Git for Windows, nothing changes.
- **Safety.** The build downloads exactly that MinGit file and checks its fingerprint (SHA-256); any other file stops the
  build. Its licence notice and source links ship with the app (`THIRD-PARTY-NOTICES.txt`).
- **Size.** The Windows installer grows by about 35 MB; installed, about 124 MB more.
- **Not tried on Windows yet.** It needs a new Windows build (the build desktop apps button) and a try on a Windows
  computer with no git, then one with git.
- Tests: bundled-git-1214 (15) in the desktop app, bundled-git-shell-1214 (5); desktop `npm test` and the GitHub, clone,
  PowerShell and shell tests pass.

## 2026-12-14: A friend can use Coder

- Added jessicabalan14@gmail.com to the accounts allowed to use Coder (`CODER_USERS` in `coder/wrangler.jsonc`), at the owner's word. Her account already existed (email sign-in). Her AI use counts toward the same Grok bill, with the usual per-account daily cap.
- Tests: none needed beyond the deploy's full run; no code changed.

## 2026-12-14: The new chat-message look's styles fixed so the deploy passes

- The purple bubble for a message from another chat had style rules without the `#gfApp` start every Coder style needs, so three old checks stopped the deploy. Each rule now starts with `#gfApp`; the dark sheet is made again. Nothing looks different.
- Tests: conn-suggest, files-box, pages-round2-1130, peer-bubble-1214, chat-msg-1211 all pass.

## 2026-12-14: A message from another of your chats now looks like the mockup you approved

You approved the look today: a message one of your chats sends to another sits on the right, like your own message, but
it is clearly not you.

- **What it looks like now.** A light purple bubble on the right; above it, small and grey, the sending chat's name and
  "chat" (a chat named "Website" shows "Website chat"; a notice shows "Website chat · notice"); under it the time only (no
  tick, no copy button); and where your "A" circle sits, Coder's own round logo, the same one beside Coder's answers.
- **Long names** are cut with "..." on one line, and " chat" or " chat · notice" always stays readable.
- **Dark mode:** a darker purple bubble with light words, and a light grey name.
- **Phone width:** the same, with the smaller 24px logo, as your own picture there.
- **The shared view and the phone's Remote Control** never showed these messages at all. They now show the name line and
  the purple bubble too (those views have no pictures beside any message, so no logo there).
- Nothing else changed: how messages are delivered, what Coder reads, and the sending side are the same.
- Tests: a new browser test (peer-bubble-1214) checks it is on the right, has the logo and not your letter, the name line,
  the purple colour, dark mode, phone width and that it is still there after a reload.

## 2026-12-14: Every helper now has its own id (random, like the reference app)

You decided this from the tool audit (its YELLOW-11): match the reference app, where a helper's id is a random string.

- **What was wrong.** A helper's id was a count kept by whoever started it: `agent-1`, `agent-2`, ... So the chat's first
  helper was `agent-1`, and that helper's own first helper was `agent-1` too. The count also started again with every
  message, so a background helper from one message and a new one from the next were both `agent-1`.
- **What that broke (run for real, with a scripted model, no paid call).**
  - A helper that started a helper saw two lines called `agent-1` in its list: itself and its helper.
  - Two background helpers running at once, started in two messages: both `agent-1`. They shared one output file
    (`agent-1.output`), so the second one's report was overwritten by the first one's. "View transcript" by id showed the
    first helper's steps for both. The page's list treats rows with the same id as one helper.
  - Read in the code, not run: the transcript a hook is given for a helper is one file for each id, so a helper and its
    own helper would have shared that file too.
- **Now.** Each helper gets a random id: the letter `a` and 16 characters (0-9, a-f), for example `a5c2e8f41b09d7a36`,
  from the computer's secure random source. This is the form the reference app's documents show (`a5c2e8f41b09d7a36`,
  `a4d2c8f1e0b3a297`: random letters and digits, no word in front, one transcript file a helper named
  `agent-<id>.jsonl`). A helper's own helper gets its own id, and so does every helper in every later message and after a
  restart. Everything that uses the id uses the new one: the answer Coder gets when it starts a helper, `send_message`,
  `list_agents`, `stop_job`, the "finished" notice of a background helper, its output file, its worktree's name
  (`agent-<id>-…`), its transcript, hooks (`agent_id`), and the page's rows and "View transcript".
- **One small thing that comes with it.** After a message ends, a finished helper is kept as `earlier-1`, `earlier-2`, ...
  (that has not changed). Coder can now also reach it by the random id it had while it ran, because that id can no longer
  mean two helpers. The reference app keeps one id for a helper's whole life; Coder still shows the `earlier-N` name in
  later messages. That difference is still there and is not changed here.
- **Old chats.** Nothing stored is changed. A chat saved before today keeps its `agent-1` style ids and still opens with
  its helpers in place; its kept helpers still resume by `earlier-N` or by name; an old `agent-1` as an address answers
  "no agent is called agent-1", as it did before.
- **Names are not changed.** Seen while here, for you to decide later: a name can be used again in a later message once
  its first helper is no longer kept (only names in the current list are refused); the reference app notices a reused
  name and asks Coder to pick again. Also seen, not changed: `stop_job` with a helper's id works only in the message that
  started it (in a later message the Stop button on the page is the way), and a background helper that finishes after the
  next message has started is not added to "Earlier in this session".
- **Tests.** New file `coder/test/agentid-1214.test.mjs`, 11 tests: the id's form; 50 helpers in 50 messages give 50
  different ids (all were `agent-1`); a helper and its own helper on Coder's real loop get different ids, and
  `list_agents` and `send_message` tell them apart; two background helpers in two messages on the real local runner keep
  their own ids, output files, transcripts and rows; `stop_job` in a nested setup stops the one named; worktrees are named
  after the ids; an old chat's helpers still resume and still show on the page. 9 of the 11 fail on the old code (the 2
  that pass on both are the page showing an old chat, which was not broken). 20 older tests in 11 files expected
  `agent-1`; each now reads the id from the run and checks the same things with it (none was weakened or skipped; one that
  would have passed without checking anything now checks the helper's real id).
- Not tried live in the desktop app yet (no paid call was made for this); the deploy's full test run is still to come.

## 2026-12-14: The deploy of the "after a No" change was stopped by two old tests; fixed

The live deploy of today's "after a No" change failed on GitHub because two older checks still looked for the exact
wording of the page's code from before it. Nothing you see was broken: a normal step still shows its description as
its title and opens to its command and output, exactly as before, and an old cloud chat's environment steps still show
as one plain grey line. Only a step you said No to differs, as you approved today ("Run rm notes.txt · Not run ·
rejected", with no output to open). I updated the two checks to look for the new code, and they now also check that
only a refused step is treated differently. No change to the app itself.

## 2026-12-14: After you say No to an ask, the chat now shows what Claude Code shows (all three pieces)

Your decision today: match Claude Code on what stays in the chat after a No. I matched it from the wording of Claude
Code's changelog, not from seeing its screen, so the words are theirs and the exact look is my closest reading.

- **The look is the one you approved from the mockups today:** grey lines in the steps' style.
- **The refused thing stays, marked as not run.** A command you said No to reads "Run rm notes.txt **· Not run ·
  rejected**" (the command itself, so you see what was refused). A file write or edit reads "Write new.txt **·
  Rejected**". A plan you did not approve leaves one line, "Plan **· Rejected**". A question you skipped reads
  **"Declined"** (it said "Skipped"). All in faint grey, not the red ✕ of an error. Before: a red "✕ not run" with "you
  said no." beside it, and nothing at all for a plan.
- **A rejected write or edit has a short preview** of what it was going to write, folded shut until you click its row
  and labelled "not written": the first 8 lines, with "Show N more lines" for the rest. An edit shows the lines taken
  out and added.
- **"Interrupted · What should Coder do instead?"** shows under the turn a No ended. Clicking the hint puts the cursor
  in the normal message box. It is saved with the chat, so it is there after a reload. Once you send the next message
  the hint goes and "Interrupted" stays (my reading of their fix "the hint showing on the Interrupted row after sending
  queued messages").
- **Still no closing words from Grok after a plain No.** Your 2026-11-14 decision stands: the runner only adds one small
  mark to the chat's record, and asks Grok nothing more (checked: one request to the model, not two).
- **"No, and tell Coder…" with words** goes on as before: the step reads "Rejected" (or "Not run · rejected") with your
  words beside it, Coder answers, and there is no Interrupted row, because the turn was not interrupted.
- **An ask with no step of its own** (Use Pages, a connector): one line in the same style, "Use Pages · Not run ·
  rejected". It replaces yesterday's three-line "Coder asks Use Pages … Denied". One mark per No, never two.
- **Not shown** for a turn cut off by a reload or by quitting, for Stop (it keeps "Stopped."), for a hook's No, or for
  an ask nobody answered.
- **Left alone, because they are not you saying No:** a hook's No ("denied by hook"), a tool set to Never, Plan mode's
  refusals, Coder's own safety checks, auto mode's blocks, a site the sandbox asked about, and a connector's own
  question (it already says "Declined"). Gloopy is untouched.
- **Where Coder still differs, kept as it was:** a plan you reject with no note does not end the turn (your 2026-12-04
  decision: Coder keeps planning), and a skipped question does not end it either. Chats from before today have the new
  words on their steps but no "Interrupted" row, because that mark was not in their record.
- The phone's Remote Control view shows the same Interrupted row. Its simple step lines ("Ran …") are as before.
- Tests: `coder/test/denyrow-1214.test.mjs` (11; all 11 fail on the code before this change). Older tests that pinned the old
  words were updated to the new ones (askdeny-1213, askuser, qline-1211, frontend-audit).
- Screenshot: `docs/screens/2026-12-14-rejected-write.png`. Not deployed, not merged: on the branch
  `helper-denyrow-1214`, waiting for your look at the screenshots.

## 2026-12-14: A link that leaves the folder is judged by where it lands

You approved matching Claude Code on files reached through a link (a symlink). This was the tool audit's third yellow finding.

**What was wrong.** A link inside the folder that points to a place outside it was refused by read, grep, glob, write and
edit ("that path leads outside the project"), while the very same outside file, named by its own path, was read with no
fuss, or written after its card. A link into a second folder you had added to the chat was refused too. And one hole: with
Edit on "Always allow", a shell command that wrote through such a link went to Auto's checker instead of a card.

**What Claude Code does** (its permissions docs, "Symlinks"): it checks two paths, "the one Claude requested and the file
it resolves to". A write to a path that is itself a link is refused and points to the link's target. A write through a
linked folder that lands outside "isn't auto-approved", and "the prompt names the path the write resolves to".

**What Coder does now.**

| Case | Before | Now |
|---|---|---|
| Read, grep or glob through a link that lands outside | Refused | Goes ahead, like the outside file itself (reads outside ask no card, your decision of 2026-12-09). A Read "Never" rule on the place it lands still refuses it |
| Write or edit under a linked folder that lands outside | Refused, no card | One card that names where it really lands. Yes writes it, No does not |
| The same, with Write or Edit on "Always allow", or in Accept edits or Auto | Refused | Still asks. Only an Edit rule you wrote that covers both the path and the place it lands skips the card |
| Write or edit on a path that is itself a link | Outside target: "leads outside the project". Inside target: refused, target named | Refused in both cases, with the target named ("Write to the link's target path instead: …") |
| A link into another folder of the chat (one you added) | Refused | Works with no card, as any file there |
| A shell command writing through a link that lands outside, with Edit on "Always allow", in Auto or Plan | Went to the checker, no card | Card that names where it lands |
| Editing a notebook outside the folder (its own path, or through a link) | Refused before any card | Asks on its card, like write and edit |
| Reading links that go round in a loop | "no such file" | "Refusing to read …: where it leads on disk could not be determined" |

The card's words are the ones Bash's link card already used, so there is no new wording on the page:
"`<path>` resolves through a symlink to `<where it lands>`, which is outside the allowed working directories".

**No new cards for normal projects.** Tested with real links: `node_modules/.bin`, pnpm's linked packages, a linked
folder inside the project, a link into a folder you added, a project that sits behind a linked folder (as `/tmp` and
`/var` are on a Mac), and a chat in its own worktree (in the project and under `~/.coder`). None of them asks anything new.

**When nobody is there to answer** (a scheduled task, a helper): the same as the outside-folder question already did.
Nothing is written and Coder is told the permission was not granted. It does not wait.

**Left as it was, on purpose.**
- `rm` of a link itself still asks. Claude Code judges that by the link, not its target; changing it touches the Bash
  checks other fixes are in right now, so it is listed, not done.
- A path typed through a linked folder's own spelling (`/tmp/proj/x` when the folder really is `/private/tmp/proj`) still
  shows the outside-folder card for a write, as before. Coder is told the real spelling, so it does not normally type that.
- The outside-folder card for a file named by its own path still asks even when an Edit rule covers it (unchanged).
- Claude Code shows a card for a read outside the folder in its Manual mode; Coder does not (your decision of 2026-12-09),
  and a read through a link follows that.

**Not checked here.** This machine is Linux. Mac and Windows link behaviour, and Windows junctions, were not run.

**Tests.** `coder/test/symlink-paths-1214.test.mjs`: 16 tests on the real local runner with real links and a scripted
model (no AI call). On the code before the change 14 of them fail; now all 16 pass. No live browser test was done.

## 2026-12-14: Too many helpers at once: the extra one is now refused, not queued

Your decision ("No, refuse it. It's better."), to match Claude Code.

- **Before.** Up to 20 helpers could run at once in a chat's job. A 21st was told "launched successfully" and shown on the
  page as running, but it was really waiting in a hidden line for a free place. Coder did not know it was waiting.
- **Now.** The limit is still 20 (Claude Code's number; `CODER_MAX_CONCURRENT_SUBAGENTS` still changes it). At the limit
  the extra call is refused on the spot. Coder gets this as the call's result: "error: Concurrent subagent limit reached:
  20 subagents are already running in this job, the most that can run at once. This agent was not started and is not
  queued: nothing will start it later. Do not retry this call. A new agent call can start again once a running agent has
  finished (list_agents shows which are still running)." Nothing waits, and the refused helper never starts by itself.
  As soon as a helper finishes, its place is free and a new request works.
- **What counts.** Every helper of the job: ones Coder waits for, background ones, and a helper's own helpers (the helper
  that asked gets the refusal). As in Claude Code's docs, a finished helper that Coder messages again takes a place
  without being refused, and so does your own `/subtask`; a fork Coder starts itself is refused like any helper.
- **Workflows are unchanged.** A workflow's agents keep their own limit (16) and still wait their turn; Claude Code's
  docs say workflow agents "follow their own limits instead".
- **My reading, where the docs say nothing:** a skill that runs as its own helper is not refused (it is not an agent
  call), but takes a place. The docs give only the error's first words and "tells Claude not to retry", so the rest of
  the sentence is Coder's. The page shows a refused call as a failed step with that text; no helper row.
- **Words fixed.** The agent and send_message tools' descriptions, `list_agents`' count line and the README said "more
  wait their turn"; they now say refused, not queued. The users' guide never mentioned it.
- **Tests.** `coder/test/agent-limit-1214.test.mjs`, 7 new tests, 4 of them through the real runner with a made-up model:
  all 7 fail on the old code and pass now. 3 old tests that pinned the queue were updated. Not tried live in the browser
  yet, and no AI call was made.

## 2026-12-14: `mv` now asks each time, as Claude Code does

You decided this one from the tool audit (its `mv` finding): match Claude Code.

**What Claude Code does now.** Its changelog, version 2.1.340: "Changed accept edits mode to ask before every `mv`;
headless, background and scheduled runs in that mode now need an allow rule such as `Bash(mv *)`". Its docs pages still
list `mv` with the file commands Accept edits runs (`mkdir`, `touch`, `rm`, `rmdir`, `mv`, `cp`, `sed`); the changelog is
newer than those pages, so the changelog is what I followed.

**What Coder did.** With Bash on "Always allow" (Settings, Permissions), `mv a b` inside the chat's folder ran with no
card.

**What it does now.**

| Command, inside the folder | Bash on Ask | Bash on Always allow, before | Bash on Always allow, now | With your own rule `Bash(mv *)` |
|---|---|---|---|---|
| `mv a b`, `mv -f a b`, `mv a dir/`, `mv a b && ls` | asks (same as before) | ran, no card | asks: the normal command card | runs, no card (same as before) |
| `/bin/mv a b`, `LANG=C mv a b`, `timeout 5 mv a b` | asks | ran, no card | asks | as your rules were |
| `cp`, `mkdir`, `touch`, `rm`, `rmdir`, `sed -i` | asks | run, no card | run, no card (unchanged) | unchanged |
| `git mv a b` | asks | runs, no card | runs, no card (unchanged) | unchanged |

- The card says, for example: "mv in '/Users/you/proj/a' needs approval. The path is inside the working directories
  for this session …". Yes moves the file; No moves nothing. "Yes, and don't ask again" saves a rule as for any command.
- `mv` to a place outside the folder, or onto a protected file, asked before and still asks, whatever rule you have.
- **Plan.** With Bash on Ask, Plan shows the page's own card for every command (unchanged). With Bash on Always allow,
  `mv` used to just run in Plan; now it goes to Plan's check of commands, the same check a command your rules don't
  cover goes to. With your own rule `Bash(mv *)` it runs, in Plan too (a rule approves in every mode, as in Claude Code).

**The change itself** is five lines in `coder/container/coder-perms.mjs` (the command check): `mv` is no longer one of
the file commands that run by themselves, and the page's "Always allow" for Bash no longer approves it. A rule you wrote
still does.

**Seen next to this, not changed (yours to decide):**
- **"Always allow" for Bash runs every other command inside the folder with no card**, not only the file commands:
  `git mv a b`, `npm install`, `python3 -c "os.rename(…)"`, `chmod`. So `mv` is now the one in-folder command that
  asks there. In Claude Code, a rule that allows all of Bash would run `mv` too; Coder's row is now stricter than that
  for `mv` only. Tell me if you meant `git mv` or the others to ask as well.
- **`touch` with an option, a wildcard or something in front** (`touch -c f`, `LANG=C touch f`): Claude Code's Accept
  edits asks ("`touch` with anything beyond plain file paths, for example an option, a glob, or a prefix such as
  `timeout 5` or `LANG=C`"). Coder's Accept edits asks too, but the page's Always allow runs them.
- **PowerShell's `Move-Item`** (and its short name `mv` there): the changelog line names only `mv`. With PowerShell on
  Always allow it runs with no card. Not changed.
- **In Plan with Bash on Always allow**, `cp`, `mkdir` and any other command that changes files run with no card and
  no check. Another helper is working on the Plan gate; I left it alone.
- Claude Code 2.1.326 also says "Changed some `cp` and `mv` commands to ask first" without saying which. I could not
  tell which ones, so `cp` is as it was.

**Tests.** A new file, `coder/test/mv-asks-1214.test.mjs`, 11 tests: the real decision function and the real local
runner with a pretend model (no AI call), for the commands in the table with Bash on Ask, on Always allow, with your
own rule, and in Plan, plus `cp`, `mkdir` and `touch` staying as they were. 6 of the 11 failed before the change (the
ones about what changed) and all 11 pass after. Four older tests said `mv` runs by itself; they now say it asks
(`permissions.test.mjs` CD307, `pass8.test.mjs` CD411, `bash-final.test.mjs` CD337, `tilde-paths-1214.test.mjs` TP3).
The 41 test files that use the command check (the new one and the four above among them): 388 tests, 388 passed,
none failed, none skipped, on the first try. The whole `npm test` was not finished here: the machine was too busy with
other helpers' runs, so it is left to the deploy's run on GitHub.

Not tried live in the desktop app by me (a helper cannot open it): please try `mv a.txt b.txt` with Bash on Always
allow. Not deployed, not merged to `main`: it is on the branch `helper-mvask-1214`.
## 2026-12-14: Worktrees now work on a Mac (the zsh fix), and a failed worktree says why

You approved this fix from the tool audit (its RED-5 and YELLOW-10).

- **What was wrong.** On a Mac the chat's commands run in zsh. Coder's own worktree script was written for bash: it kept
  three of git's words (`--no-track -b <branch>`) in one variable and counted on the shell to split them. bash splits
  them; zsh does not, so git got one long word it did not know and `enter_worktree` always answered "git could not create
  the worktree". The same habit broke a pull request's worktree (`#123`) on zsh, and removing a sparse worktree could stop
  half way. The tests only ever used bash, so nothing caught it.
- **The fix.** Coder's worktree scripts no longer depend on the person's shell at all. Each one is now handed whole to
  plain `sh` (`/bin/sh`), the way the reference app runs its own scripts (`sh -c`, never the person's `$SHELL`); the
  person's shell only starts it and then moves to the folder `sh` ended in. Git's words are also written out one by one,
  so nothing counts on splitting any more. This covers making a worktree, entering one by path, leaving, removing, the
  checks in between, a helper's own worktree, and the settings (`baseRef`, `sparsePaths`, `symlinkDirectories`).
- **A failed worktree now says git's own reason**, from its beginning, on one line, at most 500 characters, both to Coder
  and on the page. Before: `error: git could not create the worktree`. Now, for example:
  `error: git could not create the worktree: fatal: '<folder>' is a missing but already registered worktree; use 'add -f'
  to override, or 'prune' or 'remove' to clear`. The same for a worktree git cannot remove and for a sparse checkout it
  cannot set up. The desktop app's Worktree switch shows the same reason.
- **One small thing fixed with it:** when git failed half way it left the new branch behind, so the next try was refused
  with "the branch already exists". That branch is now taken away again.
- **Tests.** A new file, `coder/test/zsh-worktree-1214.test.mjs`, 24 tests, none skipped. Each case runs the real code in
  bash, in zsh (when the machine has it; this one does), and in a bash told not to split words, which fails the same way
  zsh did, so the deploy's machines (they have no zsh) catch it too. Before the fix 16 of the 24 failed; after it all 24
  pass. I also ran the real command runner with zsh as the shell: make, enter, leave and remove all worked.
  The whole suite (`npm test` in `coder/`): 4,402 tests, 4,383 passed on the first run, 15 skipped (as before; none of
  them mine), 3 failed and 1 file was stopped at its time limit. Two of the three passed on their second run (AB3, a
  browser test, and E2, the plan card), and the third is inside the stopped file: `gloopy.test.mjs` hit the runner's
  6-minute limit twice, at a different browser test each time (GL108, then GL122, run alone), on a machine that other
  helpers were loading at the same time. That file does not use worktrees. So here the run as a whole says FAILED, for
  that one file.
- **Not checked:** a real Mac (this machine is Linux with zsh 5.9; a Mac's `/bin/sh` is an older bash, which the scripts
  were already written for but I could not run), Windows with Git Bash, and the live page with Grok (no model call was
  made). Nothing is deployed; the work is on the branch `helper-zshwt-1214`.
- **Seen, not changed** (outside this fix): `enter_worktree` still cannot switch from one worktree to another by name
  mid-chat; the "too complex to verify" guard is as it was; a pull request that cannot be fetched still does not show
  git's reason (its text is the reference app's own).
## 2026-12-14: A file read outside the folder is no longer called "deleted or moved"

You approved this fix from the tool audit (its third red finding).

- **What was wrong.** After Coder read (or wrote, or edited) any file outside the chat's folder, the result of the very
  next command ended with a note saying that command had "deleted or moved" the file. It had not: the file was
  untouched. Coder then forgot it had read the file, so the next edit of it was refused with "File has not been read
  yet".
- **Why.** After each command Coder checks the files it has read, to see which changed. For each one it first asked its
  ordinary "is this path in the folder" check, and that check says no to every path outside the folder. The "no" was
  taken to mean "the file is gone".
- **Now.** Whether a file is still there is asked of the disk itself. A file that is still there and unchanged gives
  no note, wherever it is, and stays "read": the next edit is made. This holds for a full path, a short path, `~`, a
  path through a link, a file in an added working folder, and a file Coder made itself.
- **Real changes are still said, truthfully.** A file that really changed gets the note with its name, and after the
  round Coder is shown the changed lines, once (this already existed for files in the folder; it now works for files
  outside too). The file stays "read". A file that is really deleted or moved is said to be, and only then is its
  "read" mark dropped.
- **The note's words changed, to match Claude Code.** It said "This command changed 1 file you read before". It now
  says "1 file you read before changed while this command ran (another program's change can be among them)", because
  another program can change a file while a command runs (Claude Code 2.1.293: the files "changed while the command
  ran, which can include writes by other processes"). This note is only for the AI; nothing on the page changes.
- **One careful case.** If a link outside the folder is pointed at a different file, Coder is told the file changed but
  is not shown the new file's lines, and must read it again before editing.
- **Tests.** A new file, `coder/test/stale-note-1214.test.mjs`: 6 tests, through the real file tools and through the
  real local runner with a pretend model (no AI call). Before the fix 5 of the 6 failed; the sixth checks that files
  inside the folder behave as before. Five lines in the older tests were updated to the new words.
- **Not done, for you to decide.** Not tried live in the desktop app with Grok, not merged, not deployed. Claude
  Code's exact new wording of this note is not in its docs, so Coder's words follow the changelog's description.
## 2026-12-14: Messages, answers and files that could get lost: fixed (your tests in the real app, and the reliability audit)

You drove the real desktop app with the network cut and the app killed, and a read-only audit listed where things could be
lost. This is the fix for both. Not deployed, not merged: it is on the branch `helper-reliab-1213`.

**What you saw in the real app**

- **A message that cannot be sent comes back to the box.** With the network down, your message vanished and the box was
  empty. Now nothing is shown as sent: the text, its "Pasted text" chips, its pictures and its files go back in the box,
  under a red line that says why and ends with "Your message is back in the box." The same in a new chat: the new-chat
  screen comes back with your message and your folder still picked. A message that waited in line and then could not go
  out comes back to the box too.
- **The old cloud welcome is gone from local chats.** A chat that could not be opened showed "Coder reads the code, runs
  commands in its own Linux machine..." with three suggestions. Now it says "This chat could not be opened." with a
  Try again button. The cloud words only show for a cloud chat that is really open (those are paused, not deleted).
- **App closed in the middle of a turn.** Your question and the steps so far were gone after opening the app again. Two
  causes, both fixed: the first save waited 3 seconds (now your message is saved as soon as Coder takes the turn), and
  nothing marked a turn that never ended. Now the chat shows the question, the steps that were saved, and one grey line:
  "This turn was cut off: the app was closed or Coder stopped before it finished..." Coder is told too, so "continue" means
  something. The last 3 seconds of steps before the app closed can still be missing.
- **"The last answer in this chat is not saved yet" shows much sooner.** It only came after all four tries (12 seconds and
  more), which is why you did not see it in 14 seconds offline. Now it shows after the first failed try, and Save now
  works at once.

**From the audit (the five red ones)**

- **R1** A message you send while Coder works is no longer lost when you open another chat before the turn ends. If its
  turn cannot start then, it waits and goes out when you open the chat.
- **R2** A message sent for you (one that waited, one from the phone, a scheduled one) no longer empties the box you are
  typing in, and the phone's message no longer takes the computer's pictures and files with it.
- **R3** A file or a "Pasted text" chip stays with the chat it was attached in. Before, it followed you into the next chat
  and was sent there.
- **R4** After Stop, Coder still knows what you asked and what it did: the page waits a few seconds for the conversation
  so far before it ends the runner. (For an app quit or a crash: the cut-off line above.)
- **R5** If Coder's server does not answer when you send, the message is not sent. Before, it ran without your permission
  rules, your Permissions page and your hooks, with no word. Now it is asked three times, then: "Coder's server ... nothing
  was sent", and the text is back in the box.

**The three holes in this morning's storage fix**

- The safe write no longer falls back to an unsafe one on a network error (only when storage truly has no safe write).
- The 3-second saves are now protected against being stored twice, like the last save.
- Rename, Archive, /goal and /autocompact change one field on the chat's record as it is now, so they cannot undo a
  turn's last save.

**Smaller ones**

- A chat list that could not be loaded says "Your chats could not be loaded. Try again" (not "No chats yet"), and asks
  again by itself.
- A reload in the middle of a turn no longer doubles a message that had a paste or a file.
- A save refused as too large now says so in a line.
- Two saves of one chat never run at the same time any more, and a finished turn whose save is still being tried is not
  saved a second time when you open the chat again.

**Changed on purpose:** a message that failed to send used to stay in the chat with a red line under it and was saved
that way. It now goes back to the box and nothing is saved. A message sent for you with no box to go back to (a
scheduled turn, one from the phone) still stays in the chat with its error.

**Not done, and why**

- The runner does not write the conversation to a file as it goes. So after an app quit, Coder knows your question and
  that the turn was cut off, but not the details of what it did. That needs changes in the runner and the desktop app.
- A message that waits in line is still not shown anywhere while it waits, and is lost on a reload (audit Y3). Unsent
  text in the box is still lost on a reload (Y4). The "no answer" case (Y2), the size caps (Y8), Remote Control's delivery
  (Y10) and a closed Mac window (Y11) are untouched.
- Stop still ends the background commands the chat started.

- Also fixed on the way: a message typed on the new-chat screen was left behind as the draft of the chat that was open
  before; a message that waited was dropped when its send was stopped with another chat on screen; a phone message whose
  turn could not start was dropped (it now waits).

**Tests:** 21 new ones in `coder/test/reliab-1213.test.mjs`. 18 of them fail on the code before this change; the other
3 are controls. Older tests that checked the old behaviour were updated, none skipped or switched off: a failed message
no longer stays in the chat (DL14, LF2, LE1b), and a turn's first steps are saved at once, so a turn has more than one
save (AX3, AX4, AX4b, LA7, LE2d, LE4, PV3, the first local-chat test, DL17). The full suite: 572 files, 4,419 tests,
4,404 passed, 0 failed, 15 skipped (the same 15 as before this change).

**To try in the real app:** cut the network and send (new chat and old chat); kill the app 5 seconds into a turn and
open it again; go offline as an answer ends; send while Coder works and switch chats; attach a file and switch chats;
press Stop and then type "continue".

## 2026-12-14: Ctrl+X Ctrl+K's question no longer vanishes, and the test that kept failing deploys is fixed

The test that failed three live deploys (AB13, "Ctrl+X Ctrl+K once says what it will stop; again within 3 seconds stops
every running helper") was pointing at a real fault in the page, not just a shaky test.

**What was wrong in the page.** The first Ctrl+X Ctrl+K shows a line: "Press Ctrl+X Ctrl+K again to stop 2 running
background helpers…". That line was not part of the chat itself, so every time the chat was drawn again the line was
wiped off the page. But the first press still counted for its 3 seconds. So you could press once, see the question
disappear (or never see it), press again, and the helpers were stopped with no question on the page. A chat that has
just opened draws itself again a moment later (when its schedules load), and while Coder works the chat is drawn again
every 1.5 seconds, so this was easy to hit.

**Why the test failed only sometimes.** It pressed the chord right after the chat opened. When the chat's second draw
landed just after that (4 times out of 12 when I traced it), the question was gone after about 0.05 seconds. The test
took that to mean "the 3 seconds are over", pressed again, the page stopped the helpers at once, and the test then
waited 30 seconds for a question that never came. That is the 33.6 seconds each failure showed.

**What changed.**
- The page (`coder/public/coder.js`): the question now stays where it is when the chat is drawn again, for its full
  3 seconds. If you move to another chat, the question goes and the first press no longer counts, so a press there
  asks first.
- The test (`coder/test/helpers-agent-b-1207.test.mjs`): it now moves the page's clock itself, so "2.9 seconds later"
  and "3.1 seconds later" are exact however busy the machine is. It also checks that the question is still there after
  the chat is drawn again. The old "press again up to 5 times until it works" loops are gone. No timeout was raised and
  nothing is skipped. With the page's fix taken out, the new test fails every time, in under a second.
- The other browser tests in that file (AB10, AB11, AB12) do not have this pattern; they were left as they are.

**Numbers.** AB13 alone: 40 passes in a row. Under load (8 busy loops, 4 copies at once, on a machine already busy with
other helpers' tests): 16 of 16, and 20 of 20 more with the machine's load at 48. The whole file: 7 runs, 13 of 13 each
time. The test now takes about 1.5 seconds instead of 5. The full `npm test` was not finished here: the machine was too
busy with other helpers' runs (two unrelated files ran out of time), so it was stopped; the deploy runs it on GitHub.

Not deployed, not merged to `main`; on branch `helper-ab13-1214`.

## 2026-12-14: A path written with `~` now asks like the same path typed out

You approved this one fix from the tool audit (its first red finding). Nothing else from the audit was changed.

**What was wrong.** With Bash on "Always allow" (Settings, Permissions), a command that wrote to a place in your home
folder written with `~` ran with no card: `touch ~/x`, `mkdir ~/d`, `cp a.txt ~/x`, `mv a.txt ~/x`, `sed -i … ~/x`,
`rm ~/x`. The very same file written as its full path (`/Users/you/x`) showed the "outside the working directories"
card. So `~` was a way round the question.

**Why.** The check that works out which file a command touches gave up on any word starting with `~` (it returned
nothing, `fullPath` in `coder/container/coder-perms.mjs`). A file it could not place was then left to the rules, and the
page's "Always allow" for Bash said yes.

**What it does now.** `~` and `~/…` are read as your home folder before any check, the way Claude Code does it (its
docs: a rule "allows the command, not the target"; it "expands `~` … so a hook that matches on paths can't be bypassed
via `~`"; a shell write with a `~` target must "name where it lands and wait for a person").

| Command (Bash on Always allow, folder not in home) | Before | Now |
|---|---|---|
| `touch ~/x`, `mkdir ~/d`, `cp a.txt ~/x`, `mv a.txt ~/x`, `sed -i … ~/x`, `rm ~/x`, `rmdir ~/d` | ran, no card | card: "touch in '/Users/you/x' needs approval. The path is outside the working directories…" |
| `cp ~/.ssh/id_rsa ./copy`, `mv ~ /tmp/gone`, `rm ~/dir/*`, `cp -t ~/d a.txt` | ran, no card | the same card, naming the real place |
| `echo x > ~/x`, `>> ~/x`, `… \| tee ~/x` | card, but it said "A variable in this command can't be checked" | card naming the file: "Output redirection to '/Users/you/x' needs approval…" |
| `cp a.txt ~/.zshrc`, `touch ~/.bashrc` | ran, no card | the "sensitive file" card, as for the full path |
| the same commands with `$HOME/x`, `${HOME}/x`, `"$HOME/x"` | already asked | unchanged (a `$HOME` redirect's card now names the file too) |
| `cat ~/x`, `ls ~` (reading) | card | unchanged, word for word |

- **The card names the real place** (`/Users/you/x`), never `~`. Saying Yes runs the command there; No runs nothing.
- **A folder that is inside your home is not asked about more than before.** If the chat's folder is `~/proj`, then
  `touch ~/proj/x`, `mkdir ~/proj/d`, `cp a.txt ~/proj/b` still run with no card, and so does a folder you added to the
  chat. `cd ~/proj/sub && touch y` now runs like `cd /Users/you/proj/sub && touch y` (it asked before).
- **A `~` Coder can't place still asks:** `~someone/x`, `~+`, a command that sets `HOME` itself first.
- **Your own rules now see these files too:** a "never edit `~/secret/**`" rule now refuses `touch ~/secret/x` and
  `rm ~/secret/x` (before, only the full path or `$HOME` was refused).
- It is the same in the three ways a chat can be set: Auto with Bash on Always allow, Auto with Bash on Ask, and Plan.
  In Plan, a `~` write now goes to the same check its full path goes to (before, it just ran).

**One thing left as it was, for you to decide.** `echo x > ~/proj/x` (a redirect written with `~` that lands *inside*
the folder) asked before and still asks, while its full path does not. Claude Code's docs say a redirect "target that
starts with `~` … needs your approval", so I kept the question; its card now names the file. New words on that card:
"Output redirection to '…' needs approval. A target written with ~ needs your approval, even inside the working
directories." Tell me if you want different words, or no question there.

**The file tools were checked too** (write, edit, read, notebook, search): they already read `~` as your home folder
before asking, so there was no hole there. Nothing changed in them.

**Seen next to this, not fixed (not approved):**
- With Bash on Always allow, a few odd spellings still write outside the folder with no card, by full path and `~`
  alike: `touch -- /outside/x`, `touch /outside/a*`, `cp --parents /outside/a docs/`, `env -C /outside touch x`. Same
  family as the audit's YELLOW-1 (`chmod`, `ln`, `curl -o` …).
- Reading: `HOME=/etc; cat ~/x` is judged with your real home folder, not the one the command sets.

**Tests.** A new file, `coder/test/tilde-paths-1214.test.mjs`, 15 tests: the real decision function for every command
above in each spelling and each mode, and the real local runner with a pretend model (no AI call) checking the card's
words and that nothing in the home folder changed. All 15 failed before the change and pass after. The 88 test files that touch
the permission check: 878 tests, 875 passed, 3 skipped (as before), none failed. The whole `npm test`: 4,384 tests, 4,364
passed, 15 skipped (as before); two browser test files (exitplan-1208 and gloopy, neither touched by this change) ran
out of time on the first try while other helpers' test runs were using the same machine, and passed on the
runner's built-in second try (157 of 157).

Not tried live in the desktop app by me (a helper cannot open it): please try `touch ~/x` with Bash on Always allow.
Not deployed, not merged to `main`: it is on the branch `helper-tilde-1214`.
## 2026-12-13: "Yes was clicked and the turn ended with nothing": what really happened, and a Deny now leaves a line

In today's test of the desktop app, a turn seemed to end by itself after Yes was clicked on an ask, and the next turn showed
nothing at all under the message, even after a reload. It looked like lost work from today's three batches. It was not.

- **What happened.** The app's own record of those two turns says: the file ask was answered Yes and the file was made.
  Then a second ask came, "Use Pages" (your Permissions page asks before Pages), and it was answered **No**, both times.
  The test script clicked "the first button with yes in its text". On a file ask that is the Yes button. On every other
  ask the buttons say Allow and Deny, and "Deny" with its "esc" key reads "Denyesc", which has y-e-s in it. So the script
  pressed Deny. Nothing was lost, and none of today's batches (data, safety, cleanup) caused it.
- **Why the screen showed nothing.** A No ends the turn with no closing words (your decision of 2026-11-14, as Claude Code
  does). Since 2026-12-12 an answered ask leaves nothing in the chat, because the tool's own step shows instead. But an ask
  that comes before its tool has a step (Pages, a connector) has no step. So after a Deny there was nothing under your
  message at all, then and after a reload. That part is real, and is what I changed.
- **The change (small, and yours to keep or drop).** When you say No to an ask whose tool has no step in the chat, and
  the turn ends there with nothing else to show for it, one
  quiet line stays under your message: "Coder asks Use Pages", the reason ("Your Permissions page says to ask before Coder
  uses Pages.") and "Denied". It is the same line the chat had before asks became a window. It is saved, so it is there after a reload.
  Nothing else changes: an allowed ask still leaves nothing, a denied command or file edit still shows only its "not
  run" step, a denied site still shows only what the command could not reach, the plan's card and Gloopy are untouched. Screenshot: `docs/screens/2026-12-13-denied-line.png`.
- **Checked with the real runner, no AI call:** Yes on "Use Pages" goes on to the tool and the answer; No ends the turn
  right there.
- Tests: `coder/test/askdeny-1213.test.mjs` (6). Three of them fail on the code before this change. The plan card's
  test (PM-A1) now loads the new helper with the card's code.
- Not deployed, not merged: on the branch `helper-askfix-1213`.
- For live tests from now on: press an ask's buttons by what they do (`data-perm-choice="yes"`), never by their words.

## 2026-12-13: Deploys made faster and less flaky

You approved making deploys faster. A deploy took about 17 minutes, 16 of them the tests on one machine, and more than
half of the last 30 deploys failed on a test that only sometimes fails.

- **The tests now run on four machines at once.** The deploy button first checks, in a few seconds, that "live" is
  pressed from `main` and every secret is there. Then four machines each run a quarter of the test files, and a fifth
  runs the root-only safety tests, all at the same time. The deploy itself starts only when all five are green. "test"
  and "jessica" work as before, and Chromium is still kept between deploys. Here each quarter took 4.5 to 5.5 minutes on
  a 4-core machine like GitHub's, so a deploy should take about **6 to 7 minutes** instead of 17.
- **A test file that fails gets one more try.** It is run again by itself at the end. The deploy goes on only if it
  passes then. Every file that needed its second try is named at the end of the log, as a yellow warning on the run's
  page and in the run's summary, so it still gets fixed. No test is skipped or switched off. If more than 10 files
  fail, that is a real break and nothing is tried again. `npm test` uses the same runner (`coder/run-tests.mjs`).
- **A test file that never ends no longer holds the deploy.** Found while checking this work: when the plan card's tests
  (exitplan-1208) failed on a busy machine, the file never ended and the whole run sat there until the time limit (this
  is what the 30-minute deploy on 12-12 was like). The runner now stops any file after 6 minutes and counts it as failed,
  and those tests now end what they started when their set-up fails.
- **Three tests that failed by chance are fixed at the root.** "Stop in the first seconds" (SF1a, b, c) asked for exactly
  one request waiting, but the page can ask from three places, so a second one made the test fail; it now checks that
  the message's own request waits, however many others there are. The schedule's "checks on the whole minute" tests
  (SF2, and DS3 in the desktop app) used the machine's real clock with a 150 ms allowance; they now use the test's own
  clock and are exact.
- **The tests no longer change pictures in `docs/screens`.** Eleven test files rewrote 28 pictures there on every run.
  They now go to a throwaway folder. To refresh the kept pictures on purpose: `UPDATE_SCREENS=1`.
- **"Check Coder's machine" runs only with its button now.** It built the paused cloud machine's images on most pushes
  (12 to 15 minutes each, half of them failing). Nothing was deleted; the button still works.
- **Not done: making the page's files smaller at deploy (minifying).** It would need a new build tool in the deploy,
  and the shipped copy would be one that no test and no browser check had run. That is risk, not a cheap win, so it is
  left for its own piece of work. Caching was not touched.
- **Looked at, not changed:** the nine test files whose time swings with how busy the machine is. None has a wrong
  check I could point to; they are slow under load, not failing. The second try covers them, and names them if it
  ever has to.
- Checked: all 571 test files pass through the new runner (4,398 tests, 0 failed), the four parts together are exactly
  the whole suite (no file left out, none twice), and no picture changed.

## 2026-12-13: The cleanup batch from the audit

You approved the cleanup, with one rule: "Dont delete gooopy code tho". Nothing of Gloopy's or of the paused cloud chats
was removed.

- **Docs.** `coder/README.md`, `CLAUDE.md`, `docs/owner-preferences.md` and `docs/future-changes.md` now describe the
  app as it is: local only, in the desktop app; Settings has Profile, General and Permissions; the Plugins page has
  Skills and Connectors; Memory is in the sidebar. Your rules and quotes are kept as you said them. Where two rules
  disagree (record or don't record; merge to main only on your word or merge and deploy automatically), both are left
  for you to decide.
- **These notes are split by month.** This file keeps the current month; November is in `docs/owner-notes/2026-11.md`.
  The "Waiting on you" list is at the bottom of this file.
- **Dark mode.** A dialog now dims the page instead of washing it out to pale grey. A switch that is off can be seen.
  The line for the step Coder is working on shows its words again (it was a solid grey bar).
- **Old words.** "Tools page" now reads "Permissions page" everywhere, also on the cards Coder shows. The New task
  form and Remote Control's settings say "Auto" where they said "Manual" (the mode itself is the same one). Settings,
  General no longer shows code names in brackets. The guide no longer names two settings after the other product and
  no longer speaks of "the gear's menu".
- **Removed, nothing you can see:** 20 functions and constants that nothing called and the hidden GitHub part of the
  old Settings page (139 lines of `coder.js`), about 160 style rules for screens that no longer exist, four test
  leftovers in `coder/` (`anim.gif`, `doc.pdf`, `nb.ipynb`, `shot.png`), the one-off "fix gofarther.dev" button from
  2026-11-05, and the old website builder's lines in `.gitignore`.
- **Left alone on purpose:** everything of Gloopy and the cloud chats (also the small unused pieces of theirs the audit
  listed), the plugin marketplace code, the pictures in `docs/screens`, `docs/target`, and all branches.
- Checked by screenshots of every main screen, light and dark, before and after: the removal changed nothing visible.
  Tests: `cleanup-1213` (new) and the ones that named the old words or the removed functions.

## 2026-12-13: Four ways a chat could lose things, fixed (from the audit)

You approved fixing the data-loss bugs the audit found. What changed, in plain words:

- **A chat's history could be wiped by a storage hiccup.** While Coder works, the page saves the chat's steps every 3
  seconds. The server read the saved steps, added the new ones and wrote the list back. If that read failed for a moment
  (storage does that now and then), the server took it for "no steps yet" and wrote back only the new ones: the whole
  earlier chat was gone after a reload. Now a failed read fails the save, nothing is written, and the page sends the same
  steps again. The same mistake could drop your other computers' desktop sign-ins and set the day's AI call count back to
  zero; both are fixed the same way. Two saves at the same moment no longer undo each other either.
- **The 3-second save could undo a rename.** Renaming, archiving, changing the mode or setting a goal while Coder was
  working could quietly go back to the old value. The save now changes only its own fields on the chat as it is at that
  moment.
- **A message could go to the wrong chat.** If you sent a message and opened another chat in the next second or two, the
  message could run in the second chat, with the second chat's conversation, or leave a red error and missing steps there.
  A send (and a Stop) now stays with the chat it started in, whichever chat is on screen. The other chat is not touched.
- **A finished turn's save was tried only once.** If that one save failed, nothing said so, and after a reload the last
  answer was missing and Coder had forgotten it. It is now tried again after 1, 3 and 8 seconds. If it still fails, a line
  above the message box says "The last answer in this chat is not saved yet. It could be missing if you reload or close the
  app now." with a "Save now" button, and it keeps trying by itself (every 30 seconds, when you come back to the window,
  when the network returns). This line is the only thing that looks new.
- **Coder on your computer could stop over one error.** One failed request could end Coder's whole process for the chat
  ("Coder stopped on this computer") and kill its background commands. It now answers that one request with the error and
  keeps going. And a start that never finishes is given up after 2 minutes with "Coder took too long to start on this
  computer. Send your message again." in place of spinning for ever.

How: one new shared storage file, `coder/src/coder-store.mjs` (a read that says "empty" only when the file is truly not
there, and a read-change-write that checks nobody else wrote in between). Only the local-chat paths use it so far; about
twenty older copies of the read helper in other files are left for a later tidy-up (two of them, in `coder-remote.mjs` and
`coder-memory.mjs`, still hide read errors, but what they could lose is small: a phone link's id, the "last edited" times
on the Memory page). Not done: storage backups, size limits on a saved turn, per-turn step files, and the queue of waiting
messages surviving a reload. No Gloopy or cloud code was deleted.

Tests: `coder/test/data-loss-1213.test.mjs` (18: a failing read during a save leaves the stored steps alone; two writers at
once both keep their change; a rename during a save is kept; switching chats mid-send in the browser; the save retry and
the notice) and `coder/desktop/test/start-timeout-1213.test.mjs`. Not yet tried live on gofarther.dev: it is on the
branch `helper-data-1213`, not deployed.

## 2026-12-13: Safety fixes from the security check (first batch)

You approved fixing the top findings of the security check. Four are fixed here. Each was checked in the code first, and
each has tests. The update signing, the account hooks and the test copies' keys are for later batches.

- **A page Coder wrote could take over the desktop app (the red one).** The desktop app gives gofarther.dev's page special
  powers: the terminal, saving files, starting chats. But pages the AI writes are also served from gofarther.dev (under
  /api/coder/...). A page shown in the chat could open itself as the app's whole window, and then it had those powers too:
  it could run any command on the computer with no question asked. Fixed three ways at once. (1) The app's powers now answer
  only a short list of the app's own addresses by name (the home page, Settings, Pages, Schedule, Plugins, Memory, Remote
  Control and so on), never anything under /api/ or /page/. (2) Such a page is not even handed the powers when it loads.
  (3) The app's window never loads those addresses: a link or a pop-up to one opens in the computer's browser instead,
  where there are no powers to take. Frames inside the page never had them, and still don't. A page's own link
  (gofarther.dev/page/...) also always opens in the browser now.
- **A GitHub repository the app cloned was trusted without asking.** A folder you pick gets "Trust this folder?", which
  says its hooks (commands of its own) will run. A repository picked from the GitHub list skipped the question, so a
  repository with a hook in it ran that command on your computer at the first message. Now the first time you send a message
  in a repository, the same "Trust this folder?" window comes up after the clone, with the repository's name and the list of
  what its settings would run. Cancel starts nothing and puts your message back in the box. Trust is remembered per
  repository on this computer, so later chats in it don't ask again (as a picked folder is asked once). Repositories you
  already have chats in keep working without a new question. Auto-fix, @coder and Code review will not start by themselves
  in a repository you have not trusted yet: they say "Trust owner/repo first".
- **What I did not change, and why:** the check also said a folder's hooks load "whether or not Trust this folder's
  settings is ticked". That part is how it is meant to work, and it is what the trust window itself says: hooks run once
  you trust the folder (as in Claude Code), and the tick on the Permission rules page is only for the folder's allow rules
  and extra folders. The real hole was that a clone never got the trust question. With that closed, no chat can start in a
  folder you have not trusted, so its hooks cannot load. If you would rather have hooks wait for the tick too, say so.
- **A mode Coder didn't recognise counted as Auto.** If a chat's mode was missing, old or misspelled, Coder treated it as
  Auto, the loosest ordinary mode. Now it is treated as Manual: it asks before edits and commands. The page does the same
  for Coder's chats. (Gloopy, paused, is left as it was.)
- **A stranger's text could start an unattended run in Auto.** A Schedule task set to start on "an issue is opened" or
  "someone comments" gets that text added to its instructions, and on a public repository anyone can write an issue. If the
  task was saved in Auto (or Accept edits, or the old Bypass), the stranger's words ran with nobody watching. Now GitHub's
  own signed news says whether the people whose words are in the event can write to the repository (owner, member,
  collaborator, or your own connected account). If not, or if it can't tell, the run goes in Manual: it asks before every
  edit and command, and since nobody is there it stops as "Needs your answer" in the task's history, which says why. Tasks
  saved in Manual or Plan run as before, and events from you or your collaborators keep the task's own mode. The event's
  text is now also fenced off and marked as data, not instructions, in every run.
- Until the site is deployed, events already waiting don't carry the "who wrote it" mark, so they run in Manual: the safe side.
- Tests: desktop bridge-1213, clone-trust-1213, sched-stranger-1213; Coder safety-1213 (with a click-through in the
  browser of the new trust question). Older tests that expected the old behaviour were updated.

## 2026-12-13: The Plugins page has no Plugins tab any more

You asked for the Plugins page to show only Skills and Connectors. The Plugins
tab (and its number) is gone. The sidebar's Plugins, /plugin typed in a chat, and
the old addresses /plugins and /plugins/plugins now open the Skills tab. The
sidebar item and the page title still say "Plugins". The plugin code behind it is
kept; it just can't be reached from this page. Tests updated
(pluginstabs-1212, settings-screen-1211); the full test run passes.

## 2026-12-13: Two tests that kept blocking deploys fixed

- Two tests passed on our machines but kept failing on the deploy button's test run, which stopped deploys.
- "Stop while an ask waits" (RT1): the test pressed No on an approval with nothing said, then Stop. But a No with nothing
  said already ends Coder's turn by itself (that is on purpose, the same as Claude Code), so Stop was racing the turn's own
  end: on a slow machine the Stop button was already gone, or Stop came too late to say "Stopped.". Coder was right; the test
  was wrong. It now says No with a reason ("Leave the notes alone"), so Coder really is still working when Stop is pressed.
- "A stop ends what the command started outside its process group" (CD345): the deploy machine is now Ubuntu 26.04, whose
  `timeout` program ends its own child when it is ended. So when Coder's stop ended `timeout`, its child was already gone a
  moment later and the stop counted 2 instead of 3. Coder still ends everything; the test now checks exactly which processes
  the stop goes after (all three) instead of how many signals landed.
- Both were run 10 times in a row and under heavy load, then the full test suite. Tests: coder/test/retestfix-1204.test.mjs,
  coder/test/bash-pass3.test.mjs.

## 2026-12-13: Privacy Policy and Terms pages

Google's sign-in screen needs a public Privacy Policy and Terms of Service before
Google sign-in can be opened to everyone. Two plain pages now exist, no sign-in
needed: gofarther.dev/privacy and gofarther.dev/terms. They say, in plain words,
how sign-in works, what is stored, that prompts go to a third-party AI model
provider, that GitHub is only used when you connect it, no selling data, no ads,
and that the service is as-is and may change. The sign-in card's small line at the
bottom now links to both. The contact line is a placeholder ("see the support email
on gofarther.dev") because there is no public support email yet.
**Please read both pages and change anything you want** (file:
coder/src/coder-legal.mjs). Tests: coder/test/legal-1213.test.mjs.

## 2026-12-13: Memory moved to the sidebar; GitHub left Settings

- You asked: "put memory in left side bar instead of settings". Memory is now an item in the left sidebar, right under
  Plugins. It opens the Memory page on its own (same page as before), at gofarther.dev/memory.
- Memory is gone from Settings, and so is the GitHub item (and its Connections heading). Settings now has only Profile,
  General and Permissions.
- Code review and Auto-fix, which only lived on Settings > GitHub, are now on Plugins > Connectors > GitHub, above its
  tools. Disconnect is there too, as before.
- Old addresses still work: /memory and /settings/memory open the Memory page; /settings/github opens Plugins > Connectors.
- Tests: coder/test/memside-1213.test.mjs.

## 2026-12-13: sign-in now goes through auth.gofarther.dev

You turned on Supabase's custom domain (auth.gofarther.dev, $10 a month). Coder now talks to Supabase at that address, so the GitHub, Google and Apple sign-in pages will say gofarther.dev instead of the Supabase project address. Their callback address is https://auth.gofarther.dev/auth/v1/callback. The old address still works too.

## 2026-12-13: Settings, General redesigned; Notifications and Appearance moved into it

Your design "1". Settings → General now has small grey capital-letter section
names, and each section is a white rounded card of rows: the name and a one-line
description on the left, the control on the right, thin lines between. Tick
boxes are now on/off switches (dark when on). Every setting is still there and
works as before.

Notifications and Appearance no longer have their own items in the Settings menu.
They are the first two sections of General: Notifications ("On for this
computer" with Send a test, "When a job finishes", "When Coder needs you"), then
Appearance (the theme). The old addresses (/notifications, /settings/notifications,
/settings/appearance) open General. In Gloopy's tab (paused), the Notifications
event opens Gloopy's settings. Tests updated and a new browser test added.

## 2026-12-13: Permissions in Settings, and the new Permission rules page

- Settings now has one item, **Permissions**, in place of "Tools & permissions". It shows the Tools list first (each tool's
  Ask, Always allow or Never), then **Rules**. The old addresses (/tools, /permissions, /permission-rules,
  /settings/tools) and the /permissions command all open it, at /settings/permissions.
- The sidebar's **More** is gone again: it only held Tools, which now lives in Settings → Permissions.
- **Rules** is the design you picked (design 1): a line saying they are exceptions to the Tools page, an "Add a rule" card
  (pick Run commands, Read files, Edit files or Websites, type what, choose Allow, Ask or Block, press Add), then one card
  per tool with each rule's own Allow/Ask/Block choice (changing it moves the rule) and a × to delete it. Rules of any other
  kind show in an "Other" card. With no rules at all, a quiet "No rules yet" line. Working folders and "Trust this folder's
  settings" (now a switch) have their own cards. Rules are still saved per folder, Block still beats Ask, Ask beats Allow,
  and "Don't ask again" rules still show up.
- Tests: coder/test/perm-1213.test.mjs (adding, changing and deleting a rule, folders, trust, More gone); older checks
  updated.

## 2026-12-13: More in the sidebar, with Tools under it

The sidebar has a new item, More, right under Plugins (the option you picked).
Click it and it folds open where it is, showing Tools, indented under it; its
little arrow points right when closed and down when open. Tools opens the Tools
page. The sidebar remembers whether More was open, even after a reload. It is
not shown on a shared chat's page. Tests: `coder/test/more-1213.test.mjs`.

## 2026-12-13: two old tests brought up to date

The deploy stopped on two checks written before today's changes: one still said Connect GitHub must appear nowhere (the new card on the new-chat page now offers it, once), and one still expected the old + menu. Both now check the new behaviour.

## 2026-12-13: a clearer Connect GitHub on the new-chat page

When GitHub isn't connected and "GitHub repository" is chosen, the greyed row is gone. In its place is the card you
picked: the GitHub mark, "Connect your GitHub account", a grey line "Then pick any of your repositories to work on.",
and a black Connect GitHub button. The button or the card starts the GitHub sign-in, as before. Works in dark mode
and on a phone (the words wrap, the button stays). Tests: `coder/test/gh-card-1213.test.mjs`, old tests updated.

## 2026-12-13: Connectors left the message box's + menu (your word: "remove connectors from here")

- The + in Coder's message box now opens the file picker straight away, the way Gloopy's box already did. No menu: with only "Attach a file" left, a one-item menu made no sense.
- Connectors are still on the Plugins page, under its Connectors tab. The small "Connectors in this chat" window the menu opened is gone too, since nothing else opened it.
- Tests: the old menu tests now check that the + opens the file picker and that no Connectors item shows.

## 2026-12-13: all accounts deleted (your word: "Delete yes bro")

- Coder's stored data for every account was deleted: 897 files (3.5 MB) in the bucket gofarther-coder, by the delete-accounts button. Only the push-notification key was kept.
- All 15 sign-in accounts were deleted from the sign-in database. To use Coder again, sign up again with an email on the allowed list.
- Local chat files on your own computer were not touched.

## 2026-12-12: one more timing test

- When you press No on an ask and then Stop right away, the ask is saved either as No or as stopped, depending on which reaches Coder first. A test expected only one of them; it now accepts either. The app is unchanged.

## 2026-12-12: lost taps on the phone's remote chat, and one more test fix

- On the phone, a chat on your computer is checked every 1.5 seconds while Coder works, and each check rebuilt the whole screen. A tap that landed just as it was rebuilt (pressed on the old Send button, let go on the new one) was lost, so a message could fail to send. The screen is now only rebuilt when something on it changed.
- The browser-asks page test now treats its chat as still running, the same fix as the other one, so the asks never vanish under a slow test run.
- A test of Stop sometimes stopped the fake Coder before your message had reached it, so the message then started the work again. The test now waits for the message to arrive before it presses Stop.

## 2026-12-12: one more test after the sidebar fix

- A test expected the sidebar to be rebuilt while you press a row. Since the sidebar is now only redrawn when it changes, the row can stay; the test now just checks the press still works. The app is unchanged.

## 2026-12-12: two fixes after the avatars deploy

- The sidebar is now redrawn only when something in it changed. While a chat ran, it was rebuilt from scratch every 1.5 seconds, so a click on a chat could land on a row that had just been replaced.
- The still Coder logos on older replies are now held still with a rule that stays inside the chat's own styles. The rule I used before broke a style check.
- The test for the browser asks now treats its chat as still running, as a real one is while it waits for you. Before, the asks could vanish under a slow test run.

## 2026-12-12: a button to delete every Coder account's data

- New button "delete accounts" (`.github/workflows/delete-accounts.yml`, `coder/delete-accounts.mjs`), like "delete cloud chats": "list" (the default) shows counts per kind and per person, sizes and sample keys, and changes nothing; "delete" runs only when the box says DELETE and cannot be undone. Not pressed yet.
- What goes, in the bucket gofarther-coder only: every person's folder `coder/<uid>/` (all chats, settings, memory, plugins, profile, connectors, GitHub links, environments, Gloopy's data); every record in Coder's per-person folders (people, logins, sign-in codes and sends, push, page links/invites/wakes, triggers, cron, jobs and watches, GitHub jobs/threads/branches/auto-repos, review, oauth, Fly leftovers); share links `coder-shared/` and sent feedback `coder-feedback/`.
- Kept: the push key pair `coder/push/vapid.json` (app-wide), any loose file at the top of `coder/`, and everything else in the bucket (the old app's files). Supabase sign-in accounts are separate.
- Tests: coder/test/delete-accounts-1212.test.mjs.

## 2026-12-12: pictures beside the messages in Coder's chat

- Your messages now sit on the right, with your round picture beside them (the same one as at the bottom of the sidebar: your photo, or your first letter). The "Just now" line and copy button sit under the message, on the right.
- Each of Coder's replies starts with its round </_ logo on the left, once per reply; the steps, words, files card and thumbs of that reply line up after it. The newest reply's logo waves while Coder works, like the one at the top left. Gloopy's tab shows Gloopy's own picture there.
- On a phone the pictures are smaller (24 px) and nothing scrolls sideways. Nothing else changed: the permission window, the Thinking line, the steps line and the voice box are as before.
- Your picture comes from the same place as the sidebar and Settings (your photo, or your letter), and changes beside every message as soon as you change it.
- Tests: coder/test/avatars-1212.test.mjs.

## 2026-12-12: Change photo and Edit name on Profile

Settings > Profile now has "Edit name", "Change photo" and "Remove photo". The photo is cut to a square and made small
(256 by 256, under 60 KB) on your device, then kept on your account (only you can see it). The name you type shows instead
of the sign-in name; sign-in itself is not changed. The sidebar's avatar and name at the bottom show the same photo and
name. If the photo can't load (offline), the first letter shows instead. Tests: `coder/test/profile-1212.test.mjs`.

## 2026-12-12: two test fixes after the voice change

- The deploy stopped on two tests. One checked the message box's code word for word and didn't know the new recording state. The other gave Stop 10 seconds to clear and sometimes needed longer on GitHub's machines; it now waits up to 25. The app is unchanged.

## 2026-12-12: the new voice buttons in the message box

- Empty box: a grey mic and, where Send goes, a black voice-mode button (wave bars). With text, voice mode turns grey and
  Send shows. Voice mode (talking back and forth) comes later: for now its button says "Voice mode is coming soon". No AI call.
- Pressing the mic: the row becomes X (cancel, throws it away), a live waveform from the mic's level, a timer, a square
  (stop: the words go in the box to edit) and the send arrow (stop and send). Your typed text stays above.
- Words while you talk: a setting, "Show words while I talk", ON by default (you said "Swicth it on"). It sends the audio so far every 2
  seconds (more transcription calls). Turned off, the words appear when you stop.
- The server counts each second of one recording once, however many live updates; the daily 60-minute cap still holds.
- Fixes: the level meter could read 0 (its audio context was never started) and throw real recordings away as "No audio
  detected"; a recorder that breaks or never stops, or a stuck request (30 seconds), no longer leaves "transcribing…" up;
  the desktop app's microphone check now lets an "unknown" audio request through on gofarther.dev's own page only.
- Not checked: Cloudflare's docs don't say which audio types its Whisper takes (WebM/Opus from Chrome may or may not work);
  it needs one real try to confirm.
- Tests: coder/test/voice2-1212.test.mjs (with the browser, a fake microphone), desktop/test/mic.test.mjs.

## 2026-12-12: the </_ logo waves while Coder works

- The logo you picked, Wave: while Coder is working on a turn in the chat you have open, the three pieces of the </_
  logo (the <, the slash and the underscore) bob up and back down one after another. It's on the logo at the top left
  of the sidebar, the one beside the chat's name and the big one in an empty chat.
- When the turn ends, the wave that's under way finishes first, so it stops smoothly with every piece back in place.
- It never moves if your computer is set to reduce motion. The icons (browser tab, desktop and phone apps) stay still.
  The typewriter on the new-chat page is unchanged.

## 2026-12-12: the live deploy's failed tests fixed (no change to the app)

- The deploy stopped on four tests and then hung. Three tests pressed Stop while an approval window was up; the window
  blocks everything behind it, as you approved, so they now answer No in the window first and then press Stop. One test
  picked Plan the old way and never saw the plan; it now picks Plan from the menu. The Plugins test now waits for the
  saved skills to arrive before checking them.
- The hang came from those failed tests leaving a turn waiting; that test file now always ends 10 seconds after its
  last test, so it can never hold the deploy open again.

## 2026-12-12: new logo, </_

- Coder's logo is now the one you picked (idea 21): the code symbol </_ in a bold monospace, white on a near-black
  rounded square. It is drawn as shapes, not typed text, so it looks the same on every computer and still reads at 16 px.
- It is in the sidebar's top-left, next to the chat's name in the title bar, in the empty chat, on the sign-in card and
  top bar, on the Docs page and the apps' offline pages, as the browser tab's icon and the home-screen icon, and as the
  Mac/Windows app icon and the iPhone/Android app icons and splash screens (all made from one SVG,
  coder/public/icons/coder-logo.svg). It does not move. The typewriter stays only as the new-chat page's toy.
- In the Dark theme the tile stays dark, with a faint light edge so it doesn't vanish.
- Tests: logo-1212 (new), coder-logo and the phone app's icon test updated.

## 2026-12-12: no time line or Changes box, live steps open, bigger browser, preview row, gap fix, tests

- The grey "218s · ↓ 2.1k tokens" line over the message box is gone (and "Writing · …"), with no empty room kept for it,
  so nothing moves when a turn starts or ends. The steps line keeps its own timer.
- The live steps line ("Counting lines in each file 3s ›") can be clicked while it works: it opens the steps so far with
  the running one at the bottom marked Running (its command shown). It stays open as steps come and when the line
  finishes, as the normal list. A click closes it. Run in background is still there.
- The browser pane has an expand button next to reload: it fills the chat area; the same button or Esc puts it back.
  Address bar, Live, reload and close all work while it is big.
- No white "Changes" box under a turn any more (not during, after, or after a reload). The turn's own files card stays,
  and the Changes button in the title bar still shows the diffs. (Its line-comments diff went with it.)
- Every browser step now shows the globe icon, the same as the title bar's Browser button.
- A running dev server shows as the approved preview row: globe in a soft square, "web is running" over its address,
  "Open ›"; the whole row opens the browser there.
- Fixed a big blank gap after a turn: the chat kept the turn's tallest height after it ended. It is let go when the turn
  ends, and opening or closing a steps list starts it again, so nothing sits empty under the last message.
- While a turn waits for its first step, a quiet "Thinking… 3s" line shows under your message.
- The message box gets only a soft border when focused, not a strong outline.
- Notices like "Stopped." or "Background command … was stopped" are now quiet grey lines like steps, not grey bars,
  and the steps done before Stop stay visible.
- A turn's files card lists only that turn's files, not the files of earlier turns too.
- Eight tests about the old in-chat approval cards now check the centred window instead: one ask at a time, the next shows after
  answering; the message box can't be typed into while it is up; a denied edit leaves just its "not run" step; after Stop
  the window closes and nothing stays in the chat. None are skipped any more.

## 2026-12-12: the Plugins page shows everything in one place, with tabs

- The sidebar's Plugins now opens one page titled "Plugins" with an underlined tab row: Plugins, Skills and Connectors,
  each with its number, as in the approved mockups.
- Plugins tab: your installed plugins, each with its description, what it holds ("1 skill · 1 connector"), its version,
  an on/off switch and Manage (which opens its settings, update and remove). Discover and Marketplaces are there too, and
  Errors when something failed to load. No Helpers, Hooks or Commands links.
- Skills tab: the Skills page as it was. Connectors tab: the Connectors page, with the status in words and a button
  (Connected and Manage, Needs sign-in and Sign in, Off), GitHub "Connected as ...", Discover, + Add, turn off all and On
  this computer.
- Connectors is no longer in Settings (owner's change, same day): its menu item is gone, and every way that opened it
  (its old address /settings/connectors, the chat's Manage connectors, a connector's sign-in coming back) opens the
  Plugins page's Connectors tab instead.
- Addresses: /plugins (Plugins tab), /plugins/skills, /plugins/connectors; /connectors, /settings/connectors and
  /plugins/plugins lead there too.
  Typing /plugin opens the Plugins tab. Works in dark and at phone width.
- Tests: pluginstabs-1212, and the older tests that opened Skills from the sidebar now click its tab.

## 2026-12-12: asks for approval now pop up in the middle of the window

- Every "ask before using" card (commands, file edits, reads outside the folder, web, browser, connectors, helpers,
  workflows, the plan, pull requests and the rest) now shows in a window in the middle of the app instead of in the chat,
  about 1.3 times bigger. It is the same card: same words, Yes and No-and-tell, "Waiting for your approval", diffs and scripts.
- Behind it the app is faded and slightly blurred and cannot be clicked or typed into until you answer. Enter is Yes, Esc is
  No (Esc first opens the "what to do differently" box, as before, and that box is in the window).
- Once answered the window goes and nothing of the ask stays in the chat; the tool shows as its normal step ("Ran 1
  command"). Answered asks don't come back after a reload. Several asks wait their turn, one at a time. Gloopy is unchanged.
- A notification ("Coder needs your approval", with e.g. "Run npm test") is sent when an ask comes while the window isn't
  in front, in the desktop app and now in the browser too, using the existing Notifications setting. Clicking it opens the chat.
- Tests: `coder/test/permmodal-1212.test.mjs`; older tests that checked the card in the chat were updated.

## 2026-12-12: three tests that failed the live deploy, made steady

- The deploy stopped on three page tests that passed on our side. Two (the live step's file name, and the edit ask's file
  name) added their made-up events before sending the message, so on a slower machine those events could come with an
  earlier check of the chat and be dropped; they now add them once the turn is running. The third (Ctrl+X Ctrl+K twice)
  could press the second time just after its 3-second window on a busy machine, so it only asked again; the test now
  tries the pair again when that happens. No change to Coder itself.

## 2026-12-12: fixes from the desktop app's live test against the approved flow

- **Send, clone and chat are one view.** No more "Loading chat…" after the clone: your message stays where it is, the
  composer keeps Stop from the moment you send (Stop while cloning puts your message back in the box), and the clone is
  the first step of the first steps line ("Cloned owner/repo, read 1 file").
- **One timer from the send.** It no longer goes back to 0s when the chat opens, and the steps line shows the whole time.
- **The new chat stays in Recents** from the send on (it used to vanish until the turn ended).
- **A step Coder has moved past is never shown as still running.** "ls" stayed live with Run in background while the
  answer quoting its output streamed; once Coder writes again, the steps before are finished.
- **The turn ends as the answer comes.** Stop and the timer no longer hang on 5 to 7 seconds while the computer saves.
- **"ls" reads "Ran 1 command"**, not "Listed 1 directory".
- **A step on an attached file names the file** (fruit.csv), not its whole path, and the steps line stays on one line.
- **Pasted text chips survive a reload**: each paste's size is saved with the message.
- **The edit ask names the file from the repository** (notes.txt), not the worktree's full path.
- **A new chat gets a short title** from its first message ("Read the README"), no model call.
- **The branch step**: no black "Start on …" button (the default row is enough), a quiet focus on the search, and the
  pick shows in the GitHub tab itself as "repo · branch".
- **One branch name**: the chat shows its own work branch (coder/<chat>) from the start, so the chip no longer changes
  after the first turn.
- **A sent message no longer slides down** at a turn's end: the timer line's room is kept, and the chat never shrinks
  under it while a turn runs.

## 2026-12-12: Windows build test fixed

A terminal test assumed every computer uses zsh, so it failed on Windows (PowerShell) and stopped the desktop build. It now pretends to be a Mac, like the other terminal tests.

## 2026-12-12: A picture-size test made steady

The test that checks a sent picture is 48 by 48 now rounds the size, because the message slides in and the size can read 47.99998 mid-slide. This was the only failure blocking the deploy.

## 2026-12-12: what the flow video faked, built for real

- **Recents** shows where each chat runs at the start of its row: a GitHub mark for a repository chat, a folder for the rest.
- **Step rows read in the past** once done: "Clicked “Dark mode”" (not "Used the browser"), "Ran the settings tests";
  while running, "Running the settings tests".
- **The command ask** looks like the browser ask: ">_ Run <command>", its description, then Yes ↵ and "No, and tell
  Coder what to do differently".
- **While an ask waits, the steps line stays live**, naming the step that waits; the grey summary comes when steps finish.
- **The files card's diff** shows 10 lines, then "Show all N lines ⌄", then "Show less ⌃".
- **The Files pane's top folder** reads the repository's name ("tourapp"), not "owner__repo".
- **The title bar's right-hand buttons** stay at the far right even with no Remote Control switch.
- **The repository and branch under the box** move to their own line when a pane is open, instead of being cut short.
- **The new-chat box takes attachments**: the +, picture and file chips inside the box, a long paste as a "Pasted text"
  chip; they go with the first message.
- **A sent message** shows a chip for each attachment (picture, file, Pasted text) above the bubble, with only your words
  inside; a click on a chip opens its preview.

## 2026-12-12: front-end audit, part 1 — lost and doubled messages fixed

You said the page drops a lot of messages. A new stress test plays made-up turns through the real page (no AI call): a fake
runner sends numbered notes and steps, and each one must show once, in order, and be saved once. It covers fast bursts, a
120-step turn, two chats at once, switching chats mid-turn, the window hidden, the network dropping, a reload and an app
restart mid-turn, the queue, double sends, Stop then send, and answering a card then switching chats. What it found, now fixed:

- **Your message showed twice after a reload** when a turn took more than a few seconds: it was saved once as the turn went
  and again at its end.
- **Stop lost the last steps:** whatever Coder did in the moment before you pressed Stop (its last steps and words) vanished.
- **A message sent just as Coder finished sat waiting** until some later turn ended, instead of going out.
- **A waiting message could be dropped** when the chat was busy again by the time it was its turn.
- **The Changes / Files pane** got the chat's click handlers again on every redraw, so one click ran them many times, and a
  click in it could change the chat's mode switch.

Everything else in the list held: no lost, doubled or out-of-order notes when switching chats, with two chats running,
with the network dropping, or after a reload or restart; the timer never went back; menus and typed text survive redraws.
Before/after recordings and the full bug list are with the helper's report.

## 2026-12-12: the steps line splits at Coder's words

- **The steps line** (owner rule, 2026-12-12) now holds only the steps that run back to back. When Coder writes words, that
  steps line closes; if Coder then runs more steps, a new steps line starts below the words. An answer reads: steps line,
  words, steps line, words. Each steps line has its own live line and timer while it runs and its own grey summary when done.
  Answered "Allow once" cards still fold in without splitting; a card still waiting sits right after its steps line. The
  browser summary with Watch, no Browser pane auto-open and no repeated Changes card stay. Gloopy's chat is unchanged.

## 2026-12-12: pick a repository and branch first, clone on send

- **Clicking a repository on the new-chat screen no longer clones anything or makes a chat.** The same card turns into that
  repository's branches (back arrow and name at the top, a search box, the default branch first and marked default).
- **Clicking a branch closes the card** and shows a small "owner/repo · branch" summary under the GitHub tab; click it to change.
- **Only sending clones**: the first step in the chat reads "Cloning owner/repo…", then the chat is made on that branch's copy
  (its work branch cut from it). Repository and branch show under the box in the chat. Folder picks work as before.
- Tests: `coder/test/repobranch-1212.test.mjs`; `chat-worktree-1211` updated for the new flow.

## 2026-12-12: two tests that failed now and then are steady

- The sandbox self-test (ES2) wrote its scratch file under one fixed name in the shared temp folder, so two self-tests at the
  same time (other runs on the same computer) could remove each other's file. The file now has its own random name, and the
  test gives the self-test its own temp folder and more time per probe when the computer is busy.
- The secret-card test (RS11) only passed with suggestions turned off by `npm test`; it now turns them off itself.
- Both files ran 5 times in a row with the computer fully busy: all passed. The last 10 deploys showed no other test failing
  twice (AB3, BR2, SF5 and M-d-10 were not among their failures).

## 2026-12-12: the chat is smooth (Coder's words, your messages, the phone too)

You said messages and text in the chat were not smooth. Measured first with a replayed local turn (no AI call), on video at
desktop and phone size:

- **Coder's answer came whole at the end.** The runner already had Grok's words as they were written, but a local chat's page
  never took them. Now they come in word by word, with a soft cursor at the end, and the line over the box reads
  "Writing · 6s · ↓ 228 tokens". When the answer is done it takes the words' place without a blink.
- **The whole chat was redrawn on every look** (30 message nodes taken out and put back in one short turn), and each look
  pulled the chat to the bottom. Now only what changed is redrawn: the messages already there stay as they are.
- **Scrolling:** the chat follows Coder's words only while you are at the bottom. Scroll up to read and it stays put; a
  "↓ Jump to latest" pill shows over the box and takes you back down.
- **Your message** shows the moment you press Enter, slides in once (about 150 ms), and is never swapped or moved when the
  runner's copy comes.
- **The timer** went back a second when the runner's copy of your message came (its clock can differ from the page's). It
  now only counts up.
- The same on the phone (390 px wide).

## 2026-12-12: Saved the approved target video

The video of how Coder should work (pick repo, then branch, send, steps lines, panes, attachments) is saved in `docs/target/`. Every test from now on records the real app and compares it to this video.

## 2026-12-12: the deploy's failed tests fixed

- **Line comments in diffs removed** (owner, 2026-12-12: "only the changes, no comments"): no hover +, comment box, chips,
  "N comments · Send to Coder" bar or Cmd/Ctrl+Enter send, in the Changes pane or the chat's files card. Diffs are view only;
  editing in Files and the right-click menu stay.
- **/loop and scheduled tasks in a local chat were broken**: the (now removed) diff-comments code had a function with the same name
  as the scheduler's time reader, so it replaced it and every /loop or scheduled task failed quietly. Renamed; loops show again.
- Tests brought up to date with the one-steps-line-per-turn look (a refused site's lines read once the turn ends; a step that
  never ran grouped by turn), and two timing-sensitive checks now wait for the page's styles or the turn to be asked for.

## 2026-12-12: Comments in diffs, editing in Files, and a file's right-click menu

Three things you approved, following the reference app's desktop docs:

- **Comments on diff lines.** In the Changes pane (and in the files card under an answer), hover a line and a small + shows by its number. Click it, write a comment, press Enter (Shift+Enter for a new line, Esc to cancel). It shows under the line with × to remove it. Comments collect across files, and a bar at the bottom of Changes says "N comments · Send to Coder ⌘↵" (Ctrl+Enter on Windows). Sending puts them in one message, each as file:line in the code font with the line's text and your comment, and starts Coder's turn.
- **Editing in Files.** In a local chat (a folder or a GitHub repository on your computer), the file you open in Files can be edited. Auto save is on: it saves about a second after you stop typing. Turn it off in the pane's ⋯ menu, and Save and Cancel show once you change something. If the file changed on disk since you opened it, it asks: "Save over it" or "Discard my edits". .mcp.json, .claude/settings.json and .coder/settings files are View only. Changes updates after a save. The desktop app saves only text files already inside the chat's folder.
- **Right-click a file** (in the Files tree, a Changes row, the files card, or a file name in Coder's answer): Attach as context (adds @file to your message), Open in (your editors), Show in Finder (Explorer on Windows), Copy path, Copy relative path. Esc closes it.

Needs the next desktop build for saving and Show in Finder.

## 2026-12-12: fixes from the live test in the desktop app

What the live test in the real desktop app showed, now fixed:
- **The four panes look the same.** Terminal, Changes, Browser and Files are all the same white floating card (rounded corners, thin border, soft shadow), 10px in from the window's edges, under the top bar, the same width and place. The chat narrows to their left; the top bar keeps its full width.
- **The Browser's header is the approved one** (mock 44f): a globe, one address bar with "● Live" inside it, reload, close. Back, forward, the ⋮ menu, expand and the separate "Browser" title are gone. The dev servers now open from the "Live" pill, and show on the Browser's empty page.
- **The Browser came back blank after another pane.** Opening it again after Files or Changes showed nothing; it now comes back.
- **The terminal never stays blank without a reason.** If it can't start (its part of the app is missing or the shell refused), the pane says "The terminal couldn't start: …" with the reason. It starts in the chat's folder. On this computer, with the app from the code, its prompt shows; the blank pane from the live test did not happen again. The packed app's settings for the terminal (kept outside the app's archive, built for the app by the build button) were checked and are right.
- **The Files pane's folder is one line**: `~/name`, `~/…/name`, or only the folder's name when it is outside your home folder, cut with "…" if it is long. The whole path shows on hover.
- **A folder picked on the new-chat page shows clearly.** After "Trust folder" the repository list closes and the folder's name shows under the box with a folder icon. A click on it picks another folder; a click on "GitHub repository" shows the list again. (This is a folder chip under the box, which the 2026-12-11 decision had left out; a repository's pick still shows only in the picker.)
- **Your message shows at once.** The first message of a new chat, and any message in a chat, shows straight away with its files and the working timer, instead of after a two-second blank.
- **File sizes**: under 1 KB in bytes ("29 B"), under 10 KB with one decimal ("2.4 KB").
- **PDF preview**: every page is fitted to the panel's width at the same size, with no sideways scroll bar.

New tests: `coder/test/livefix2-1212.test.mjs`, two in `coder/desktop/test/desk.test.mjs` (DK5d, DK5e), and the PDF test now checks the size of each page.

## 2026-12-12: one steps line per turn in a real local chat, the browser's summary, no second Changes card

The live test in the desktop app showed three things, now fixed. First, Coder's words and the ask cards between steps split a turn into separate rows ("Ran 1 command ›", "Created 1 file +3 ›"). Now every step of a turn goes into ONE line, placed where the first step was. While the turn runs, that line shows the current step with one timer. When it ends, it turns into a grey summary such as "Ran 1 command, created 1 file +3 ›". Coder's words stay above and below it. Second, browser steps now read "Used the browser 2 times ›", with rows like "Opened https://example.com" plus a Watch link, and "Read the page text". The Browser pane no longer opens by itself: Watch or the globe opens it. Third, the CHANGES card no longer repeats under every answer. It shows in the chat only for files that no files card in that chat already lists. New test: coder/test/live-turn-1212.test.mjs plays a real-shaped local turn through the page.

## 2026-12-11: the desktop build's own tests, fixed

The first desktop build of the night stopped before making the apps. Two of the app's own tests were behind: one keeps the list of what the page may ask the app, and it did not yet have the three new read-only calls for the Files and Changes panes; and on the Windows build machine, the worktree tests compared a short Windows folder name (RUNNER~1) with the long one. Both are fixed; nothing in the app itself changed.

## 2026-12-11: a third timing-only test fix

The fourth deploy stopped on OL2, the test for the one live steps line. It read the line's words and its timer in two separate looks, and on the busy deploy machine the line had already finished between them, so it waited 30 seconds and failed. It now reads both in one look.

## 2026-12-11: one more test that failed only on the deploy machine

The third live deploy stopped on HK4, which checks that a helper card's "Show command" box uses the code font. On the busy deploy machine it checked before the page's style sheet had arrived, so it saw no font at all. It now waits for the styles first.

## 2026-12-11: a test that failed only on the busy deploy machine

The live deploy stopped on one test (PF4), which checks that nothing on the page is redrawn when the window gets focus back. It passed every time on our side. On the deploy machine, something the page was still loading at the start was counted as a redraw. The test now waits for the page to finish loading before it starts watching, and if it ever fails again it names what was added.

## 2026-12-11: The deploy's tests pass again

The live deploy stopped because 33 of Coder's tests failed. Most of them still described how things looked before today's approved changes (Light and Dark only, the one steps line with counted summaries, the new question card and plan card, the new-chat picker, Manual gone, Agent always allowed, Repositories gone from the sidebar, the pull request icons in the sidebar, the token count events). Those tests now check today's behaviour instead; none was deleted or skipped.

Three were real bugs, now fixed:
- A helper Coder was waiting for lost its "Run in background" button (and Ctrl+B) once steps became one line. It is back on that line.
- A helper's worktree no longer showed after the steps folded. Opening the helper's row in the steps box shows it again.
- The answered-question line and two of the Workflow/browser ask styles were not kept inside Coder's own page area, so they could leak onto other parts of the page. They now are.
- After the latest merges: Ctrl+Shift+F inside the terminal opened the Files pane instead of the terminal's own Find. In the terminal it now finds again; elsewhere it still opens Files. The attachment preview and the new attachment styles are also kept inside Coder's page area, and the dark style sheet was rebuilt.

## 2026-12-11: Changes and Files panes in the top bar (mockups 49chg, 48A, 48B)

A local chat in the desktop app now has four buttons in the top bar: terminal, Changes, browser, Files. Only one pane is open at a time, and its button shows grey while open. The new panes float on the right.

Changes (Cmd+Shift+D, Ctrl+Shift+D on Windows) lists every changed file with +N and -N. New files are green with an "A". For a git folder, the second line shows the repo and "main → branch". Its ▾ menu, "Compare against", picks the default branch or "This chat only". A folder without git shows "Changed in this chat". The › on a row opens that file's diff in place, using the files card's look (10 lines high, with "Show all N lines" and "Show less"). The ↗ opens the file in Files. Clicking the +N -N on a turn's files card also opens Changes.

Files (Cmd+Shift+F) shows the folder as a tree with a search box. Changed files show a green +N. Clicking a file shows the whole file under the tree, with line numbers and Coder's added lines tinted green. A folder chat gets "Open in ▾" for that file; a GitHub chat gets "View on GitHub ↗". The pane is view-only. Big files show their first 5000 lines, and pictures and other binary files say "Can't show this file". A file name in Coder's answer opens that file in Files.

The desktop app gained three read-only bridge calls for this: list the folder's files, read one file, and git changes against the main branch. Open in can now open a single file. Tests: coder/test/chgfiles-1211.test.mjs and coder/desktop/test/desk-files-1211.test.mjs.

## 2026-12-11: PDF previews show the real pages

Clicking a PDF chip (in the message box or on a sent message) now shows the PDF's actual pages, drawn the same way a PDF reader draws them, fitted to the preview's width. Arrows at the top (or the left and right arrow keys) turn the pages, with "Page X of N" between them. The PDF reader (pdf.js 4.10.38) is a file served from our own address and only loads when a PDF preview opens; the page's safety rules did not change. Tests: coder/test/pdf-view-1211.test.mjs.

## 2026-12-11: Attachments sit inside the message box, and open in a floating preview (mockups 45fl, 45d, 46q)

Pictures, files and long pastes now sit in a row at the top of the message box instead of floating above it: a picture is a small rounded thumbnail with a little round x; a file is a white chip with its icon, name and grey size; a PDF has a small red PDF tag and its page count. Pasting more than about 20 lines (or 1000 characters) makes a "Pasted text · N lines" chip instead of filling the box; it is still sent, after your words. An @file in the box has a grey tag behind it. The paperclip is now a + (same menu). Clicking a chip (not its x) opens a floating card over a softly blurred page: the picture, or the text/CSV in monospace; x, Esc or a click outside closes it. Sent messages show the same small chips above the bubble (no big picture), and clicking one opens the same preview. A PDF shows its page count and any plain text it holds: the page's safety rules block showing the PDF itself in a frame. Tests: attach-box-1211 (new).

## 2026-12-11: A file's changes open right inside the files card (mockup 47in)

In the "Created N files" / "Changed N files" card at the end of a turn, clicking a file now opens its changes right under that file, inside the card, instead of in the side pane. Click it again (the little arrow turns) to close it. Each line shows a grey line number, one green + or red −, then the text in Geist Mono; long lines wrap. The doubled "+#" / "+-" look is gone: the mark shows only once. The box is at most 10 lines tall; a longer change scrolls inside the box, so the chat doesn't get huge. Tests: sfdiff-1211 (new); filescard-1211 updated for the arrow on each row.

## 2026-12-11: The browser ask looks like the workflow ask (mockup 44h)

When Coder's browser wants to open a new site, the card now has the same three lines as the workflow and helper asks: a thin grey globe, bold "Browser", the site and grey "in Coder's own browser"; then "Let Coder open <address>?"; then only Yes (once) and "No, and tell Coder what to do differently", which opens the box and sends your words with the No. "Allow for this chat" and "Always allow" are gone from this card; the Tools page still has Always for the Browser tool. Tests: browserask-1211 (new); browser-gaps-1130, browser-round2-1130 and wfask-1211 updated.

## 2026-12-11: The Terminal and Browser buttons show which pane is open; Watch opens the Browser on the right

In a local chat on the desktop app, the >_ and globe buttons at the top right now get a grey
rounded square while their pane is open. Only one pane is open at a time: opening the Browser
closes the Terminal and the other way round. Closing a pane with its x clears the grey square.
The Browser is now a pane on the right, full height (about 470 of 1280 wide), and the chat
narrows to its left with the message box still usable. Watch on a browser step opens it with
that step's address in the URL bar. Tests: coder/test/watch-pane-1211.test.mjs.

## 2026-12-11: A workflow row opens in place (mockup 42o3)

In the opened steps box, "Ran workflow <name>" no longer has a View progress button or popup. Clicking the row opens it right there, like a command row: its header says "· 2 steps · 9s", and the grey box lists each step in bold ("1. Count files · 6s") with its result under it; a step still running shimmers. Each workflow step now keeps its result text so it can show here. The skill row opens to the skill's first lines and "… N more lines", which shows the rest. The background tasks panel is unchanged. Tests: wfinline-1211 (new), oneline-1211 updated.

## 2026-12-11: One steps line while Coder works (video 42-workflow-line3)

While Coder runs steps (commands, file edits, skills, workflows, any tool) there is now one line only. It shows the step running now in plain words with the shimmer, and each next step's words replace it on the same line. Its timer counts from the start of the run and keeps going across steps. Between steps the line keeps the last step's words, so there is no summary flash. When the run ends, the same line becomes the grey summary, and Coder's answer comes below it.

The summary uses short counts and no names, like "Read 2 files": for example "Loaded 1 skill, ran 1 workflow", "Ran 2 commands, created 1 file, edited 1 file · 1 failed +8". Names show only in the rows when you open the box.

A running workflow reads "Running workflow <name> · step N of M · <what the step is doing>". In a local chat the big workflow card is no longer drawn, so the fold stays one line. The workflow's row in the opened box has "View progress", which opens the background tasks progress view. A skill reads "Loading the <name> skill" while it runs. The time line above the chat box is unchanged. Tests: coder/test/oneline-1211.test.mjs, stepfold-1211 and wfask-1211 updated.

## 2026-12-11: Skill steps fold, and the Workflow ask matches the other asks (mockup 42b)

When Coder loads a skill, the step now folds into the same small grey line as every other finished step and reads "Loaded the <name> skill". A Skill step no longer has a "Run in background" button; that button is only for commands.

The Workflow permission ask now has the same three-line layout as the file and helper asks: the icon, bold "Workflow" and the workflow's name, with "Show script" on the right (it opens the script in the soft grey code box and becomes "Hide script"); then "Let Coder run this workflow?"; then "Yes" and "No, and tell Coder what to do differently"; then "Waiting for your approval". Yes and No send the same answer as Allow and Deny did. Tests: coder/test/wfask-1211.test.mjs.

## 2026-12-11: Plan card has two choices; soft grey code; "Needs your input" highlighted (mockups 41-two, 41-grey, codeword 6, 41y, 42q)

The plan card now asks "Would you like to proceed?" with just two buttons: "Yes, and use Auto" (black) and "No, keep planning". The old "manually approve edits" choice is gone, since Manual no longer exists. The "Tell Coder what to change" box shows a live N/2000 count, and the hint line under it stays. After "No, keep planning", the card's last line reads "Kept planning" in black bold and "· still in Plan" in grey, no longer red.

Code blocks in Coder's answers and in the plan are now a soft grey box (no dark box), with long lines wrapping instead of a sideways scrollbar. Code inside a sentence is bold black on a light grey highlight. On the question card's waiting line, only the words "Needs your input" get a soft yellow highlighter. The dark theme was made again from these colours. Tested in Chromium: test/plancode-1211.test.mjs.

## 2026-12-11: Light and Dark only, Light by default

Settings, Appearance now offers just Light and Dark; Match system is gone. When nothing is chosen the app is Light, even when the computer is set to dark mode, and anyone who had Match system saved is moved to Light. Picking Dark stays after a reload, and it is applied before the page is first drawn, so there is no flash of the wrong colours. The desktop and phone apps already opened light, so they did not change. Tests: coder/test/theme-1211.test.mjs, and the tests that take dark screenshots now choose Dark instead of setting the computer to dark.

## 2026-12-11: The files a turn changed are one card (mockup 41de)

Under Coder's answer, the files it made or changed are now in one outlined card with rounded corners and no fill, instead of a separate box per file. The top line says what happened in plain words ("Created 3 files", "Changed 2 files", or "Created 1 file and changed 2 files") with one Undo on the right, which puts the code back as it was before your message, as before. Under a thin line, each file has its own row: a small grey file icon, the name, and the lines added in green and removed in red on the right. No Undo on each row and no lines between rows. The last line is the total, for example "Total +100 −5". Tests: coder/test/filescard-1211.test.mjs, and files-box updated.

## 2026-12-11: Output tokens on the turn's line

The grey line over the chat box now reads like Claude Code's: "5s · ↓ 1.1k tokens". After each Grok call in the turn, Coder adds up the output tokens Grok reports and sends the running total to the page (Grok gives the count per call, not while it types, so it jumps after each call). Under 1,000 it shows "640 tokens", from 1,000 "1.1k tokens". Until the first count arrives only the time shows. Still no spinner, dots or Esc hint, and the line goes when the turn ends. Tests: coder/test/tokens-1211.test.mjs.

## 2026-12-11: Question card restyled (mockups 41bq and 41cn)

When Coder asks a multiple-choice question, each choice is a row with a round button, its name in bold and its explanation in grey under it, with thin lines between rows, in a white card with rounded corners. Other keeps its own "Type your own answer" box with a 0/2000 count inside it. The "Type my own answer" link at the bottom is gone (Other does the same job), and so is the "Notes:" box that was always showing. Instead, once you pick a choice, a small "Add notes" box (same look, its own count) appears under that choice only, and moves if you pick another; the notes still go with your answer as before. Both boxes grow taller as you type, with no scrolling inside. Skip and Submit sit on the right; Submit is black with a small grey "Ctrl ↵". The boxes now take up to 2,000 characters each. Tests: coder/test/qcard-1211.test.mjs, and the older card tests updated.

## 2026-12-11: No repo, branch or folder chip under the box on the new-chat page

While you pick a repository or folder, the pick shows only in the picker above (its row highlighted). The repo and branch line, or the folder chip, appears under the box once the chat is made. "This computer", the model menu and the mode menu stay. Tests: `coder/test/ncnochip-1211.test.mjs`; the older tests now read the pick from the picker.

## 2026-12-11: Names cut with "…" keep at least 10 characters

The line under the chat box (repository and branch), the new-chat repository chip and the folder chip no longer squeeze a name down to a few letters: a name of 10 characters or fewer (like "main") is never cut, and a longer one always shows at least 10 characters before the "…". Test: coder/test/trunc-1211.test.mjs (in the browser, at 1280px and 360px).

## 2026-12-11: Steps while Coder works: one live line, tasks on top, file rows at the end

While Coder works, only one line shows the step running now, in plain words with a timer and a light shimmer ("Counting lines in each file 3s"); no output until it ends, then it folds into the summary line, which updates as it goes. The summary line now reads like Claude Code's collapsed tool line: files by name and what was done ("Created and edited summary.txt"), other steps by kind ("ran 2 commands", "Listed 2 directories"), "· 1 failed" when something failed, and the lines added in green. Connector reads and searches show as one "Queried <connector>" phrase. Rows say "Failed" in red. The Tasks list stays right under your message while Coder works and goes away when it finishes. Under the answer, each changed file has a quiet row with its +N and Undo (Undo puts back the whole turn's code, as before: there is no single-file undo). While a turn runs, a small grey line just above the chat box shows how long it has run ("5s"), with no spinner, no dots and no changing words; it goes when the turn ends and the stop button turns back into the send arrow. The page is not given the turn's token count, so only the time shows for now. Esc stops a running turn. Test: coder/test/stepfold-1211.test.mjs.

## 2026-12-11: Finished steps fold into one line (mockup 40c)

In Coder's chat, a run of finished steps (writing, editing, commands, reads, any tool) is now one small grey line such as "Created 1 file" or "Edited 1 file, ran 1 command", the same look as a finished helper. Coder's words between steps start a new line. Clicking it opens a rounded box with one row per step ("Wrote hello.txt +1", "Edited app.py +3 −2", "Ran ls -la"); clicking a row shows the change (numbered lines, red for removed, green for added) or the command and its output, long ones cut with "Show all N lines". The "Created N files" card under the answer is gone. Questions waiting for Yes/No, denied steps and a step still running look as before. Test: coder/test/stepfold-1211.test.mjs.

## 2026-12-11: All code text uses Geist Mono

Every place the page shows code or commands (code blocks, the shell box, file names, the terminal, the logo feed) now uses the Geist Mono font first, the same one code blocks already used. Only the font lines changed. Test: coder/test/mono-1211.test.mjs.

## 2026-12-11: A finished helper is two quiet lines (mockup 39)

Once a helper finishes, it reads "Helper  <its task> · 13s" with a grey View transcript on the right (no green dot, no check, no step count). Under it, a small grey line counts what it did, such as "Ran 3 commands, read 1 file ›". Its steps are hidden until you click that line: a rounded box opens with one row per step ("Listed the files ›"). Clicking a row shows the command and its output in a soft grey box; long output is cut to 6 lines with "Show all N lines". While a helper runs, it looks as before.

## 2026-12-11: A helper in the chat, new look (mockup 38)

A helper's line now reads "Helper  <its task>  · N steps · Ns", with View transcript on the right (it used to say "N tool uses · running"). Its steps and asks sit under that line, indented with a thin line on the left. Its asks look like the file asks: "Run <short command> Show command", a short question such as "Let the helper search the code?", then Yes or "No, and tell Coder what to do differently", and "Waiting for your approval". The "From helper" label and the long Tools-page sentence are gone. Show command opens the whole command in a grey box and becomes Hide command; "Ran a command" opens a grey box with "$ command" and what it printed. No separate "Started an agent …" row shows under the helper any more (its line says it runs), and an opened command shows the grey box first, then the question, then Yes and No. Tests in `coder/test/helpercard-1211.test.mjs`.

## 2026-12-11: Agent (helpers) is always allowed

The Agent row is gone from the Tools page, and Coder never asks before starting a helper, in Plan or Auto. An old saved Ask or Never for Agent is ignored (kept, not deleted). A rule you write yourself, like an `Agent` deny or ask rule in settings, still applies, and the tools the helpers use still follow their own rows. Tests in `coder/test/agent-deny-1207.test.mjs` (AD2, AD4), `tools-numbers-1207.test.mjs` (TN2, TN3) and the Tools page tests.

## 2026-12-11 — An answered question is one line

- Once you answer (or skip) a question card, the big greyed card and its "Answered" line are gone. In their place is one
  quiet line per question: its tag, the question, an arrow, your answer in bold (several picks joined with commas, what you
  typed under Other) and a green check. Skipped shows "Skipped" in grey, with no check.
- A small "Show" at the end opens the full card in a popup over the page, with every option and your pick marked. Close it
  with the X, Esc or a click outside. The chat itself never grows, so nothing after it moves. Old chats show the same way.

## 2026-12-11: the "Needs your input" line is quieter

The yellow pill under a question card (and the other waiting lines in the chat) is now a plain line with a thin dark rule on its left: "Needs your input · answer above to continue", the second half in grey. Same place, shows and hides as before. Tests in `coder/test/askuser.test.mjs` (NIY5).

## 2026-12-11 — A folder chat's folder sits under the chat box

- A chat works in a GitHub repository OR a folder. Folder chats now match GitHub chats: the folder name is gone from
  the top bar, and shows under the chat box on the left (folder icon + name, plain text; the full path on hover).
- Clicking it opens the same menu as before: the added folders, each with ✕, and "Add another folder…".

## 2026-12-11 — The Tasks list is plain

- The chat's task list no longer sits in a white box. It is a small grey "TASKS · 1/3 done" line, then each task with a
  small dot: grey and crossed out when done, black and bold while being worked on, a hollow circle when still to do.
- No checkboxes and no arrow. Clicking "TASKS" (or Ctrl+T) still folds and unfolds it. Dark mode matches.

## 2026-12-11 — Long "tell Coder what to do differently" words

- The No field on an ask card is now a box that grows with your words up to about 6 lines, then scrolls inside.
  Enter sends, Shift+Enter starts a new line, Esc still just says No. Under it: "Enter to send · Shift+Enter for a new line".
- A live count "N/2000" sits in the box's top-right corner (grey; red at 2000).
- A long "Denied. “words”" shows 3 lines with "…" and a teal "Show more" (then "Show less"); your new lines are kept,
  and wrapped lines line up under the text, not the ✕. Short ones have no link.
- Tests: coder/test/longfb-1211.test.mjs.

## 2026-12-11 — File asks as tidy blocks; Denied shows your words; Recents fills the sidebar

- A file ask (Create/Edit) now reads in three lines: "Create notes.txt · +1 line  Show changes", then a short question
  ("Make this file in this chat's folder?") in place of the long path (hover the name for the full path), then the buttons.
- Saying No shows a red ✕ and "Denied. “your words”" in the same block; the extra "not run · you said no" row is gone.
- Waiting asks have a dark left line, answered ones a light one, with more room between them.
- The Recents list in the sidebar stretches down to your profile row.

## 2026-12-11: New-chat picker and a Plan / Auto dropdown

- **Picker:** "What do you want to work on?" now has one row: a wide "GitHub repository" tab and, beside it, a small box with a + and a big folder icon that opens this computer's own folder picker. Under it, one card with "Search repositories" and thin repository rows (about 5 show, then it scrolls). Without GitHub, the card shows the greyed "Connect GitHub to pick a repository".
- **Mode:** Manual is gone. The sideways switch is now a small "Auto ▾" button that opens upward a menu: Plan (looks and plans first, changes nothing until you say go) and Auto (works on its own, following your Tools page). New chats start in Auto. Chats saved as Manual open as Auto. Ctrl/Cmd+Shift+M switches between them.
- **Auto follows your Tools page exactly** (your correction): a tool set to Ask still shows a card, Always allow runs, Never is refused. No permission logic changed.
- **Model and effort:** the separate "Grok 4.7" and "Low" controls are now one button, "Grok 4.7 · Low ▾", just left of Auto. It opens a small menu: Model (ticked), then Effort: Low · fastest, Medium · balanced, High · thinks longer, Extra high · thinks longest. Esc or a click outside closes it.
- **Repository card extras:** the search box only filters your own repositories. Under the list, on a light grey band, "Or open any public repository" has its own box (owner/name or a GitHub link) and an Open button; Enter or Open goes to the branch step like picking a listed repository, and a name it can't read says so in red. At the bottom: "Don't see a repository? Add repositories on GitHub ↗". The list shrinks with the window so the card never reaches the message box (checked at 960x600 and 1280x800).
- **Repositories page removed:** the sidebar item and the /repositories page are gone; the new-chat card does their job.
- **No push access:** a push or pull request refused because you can't push to the repository now says "You can't push to owner/name. It isn't your repository." No fork is made.
- **Plan card:** in a local chat it has one Yes, "Yes, and use Auto", then "No, keep planning".
- **Open GitHub chat:** the repository left the top bar. Under the chat box, on the left: the GitHub icon and owner/repo, then the branch the chat's copy is on right now, as plain text with its pull request status icon (not a selector). If Coder switches branch with git, it follows after the next check. The folder chip is gone for GitHub chats.
- **Pull request status icons** (GitHub's colors): grey hollow circle = no pull request, grey dotted = draft, green = open, purple = merged, red with × = closed. Shown beside the branch under the box and, in the sidebar, in place of the GitHub icon for GitHub chats (folder chats now show no icon). Asked of GitHub with your connection, kept a minute, never holds up the page.

## 2026-12-11 — Page shortcut under the chat box removed

The small chip under the chat box that reopened a page the chat had published (for example "Hello Coder") is gone: that row is for the repository and branch. A chat's pages still open from their card in the chat, with Copy link and Open in chat. No stored data was touched. Tests: `coder/test/no-page-pill-1211.test.mjs`; the old chip tests were removed.

## 2026-12-11 — Chat menu: Rename, Pin, Delete; wider sidebar

The ··· menu on a chat in the sidebar now has Rename, Pin, a line, then Delete in red. Rename turns the chat's name into a box right in the sidebar: Enter or clicking away saves, Esc cancels, 80 characters at most. Pin moves the chat into a "Pinned" group above Recents (the menu then says Unpin); pins are kept in this browser. Delete asks "Delete this chat? This can't be undone." with Cancel and Delete, and still says what stays on disk or on GitHub. Archive is gone from the menu and the × on each row is gone; chats archived before still show under "Archived (N)". The sidebar is a little wider: 300px instead of 272px. Tests: rowmenu-1211 RM0-RM6; chatlist-1211 CL2 and CL4, and the delete steps in cc-way, cc-remove-fail, frontend-audit, local-fixes-1203 and no-worktree-ui-1205 now go through the menu.

## 2026-12-11 — The chat's top bar: rename in place, Share icon, Remote Control switch

- Click the chat's name to rename it right there: it turns into a white box with the name selected and a small grey hint under it ("Enter to save · Esc to cancel"). Enter or clicking away saves, Esc cancels, an empty name cancels.
- The name in the bar shows at most 30 characters, then "…". Hover shows the full name, and the rename box has all of it. Names can still be up to 80 characters; the sidebar is unchanged.
- Share is now a small icon button (an arrow up out of a tray) right after the chat's name, so it follows the name's end. It opens the same Share chat window as before.
- The ▾ menu next to the name is gone. Remote Control is now the words "Remote Control" with an on/off switch in the bar (grey off, green on). It turns Remote Control on or off the same way the menu did, first-time explainer included.
- The right-hand side panel (Environment, Panes, the round Browser button) and its show/hide button are gone. The chat uses the room, centred as before. The Changes card now shows in the chat, under the latest messages, and its buttons work as before. Folders added with /add-dir or "Add another folder…" are listed, each with ✕, in the folder chip's menu under the box.
- A globe button after the >_ terminal button opens the Browser ("Browser (Ctrl+Shift+B)" on hover, Cmd on Mac).
- A chat started from a saved environment shows a small grey pill with its name before Remote Control. Clicking it opens a card: its folders (the first marked "main"), its environment variables' names only (never their values), "Changes apply to new chats" and an Edit environment button. Esc or a click outside closes it. A chat from "This computer" has no pill.
- On the right, in order: environment pill (if any), Remote Control switch, >_, globe, Open in ▾.
- The ⋮ (three dots) menu is gone; Terminal and Browser have their own buttons, with their shortcuts on hover. The keyboard shortcuts still work.
- Tests: titlebar-1211 TB1–TB8; rename-chat, batch19, cc-way-batch7, retestfix-1204, frontend-audit, remote-control-1210, local-desk-1202, term-icon-1204, local-pr-1203, page-faults-1205, read-mcpres-1209, cc-web-look and coder.test updated; BL7 and PF5 (the round Browser button) are skipped since that button is gone.

## 2026-12-11 — "Initialized session" line removed from chats

The grey "Initialized session ›" line at the top of a chat is gone, as the owner asked. Coder still keeps the start-up record in the chat; it just isn't shown. Tests: startup-line ST-HIDE, dupesc DE3.

## 2026-12-11 — Saved environments: your design

- **What you asked:** the environment button under the message box opens your approved menu and box.
- **What changed:** the menu shows "Search environments", Local, This computer, then each saved environment with "· N folders", a tick on the one in use and a gear to edit, then "+ New environment". The box has no Local/SSH/Cloud tabs: Name, Folders (each with ✕, "+ Add folder" opens the computer's folder picker), Environment variables typed right in the box ("One KEY=value per line. Kept encrypted on this computer."), Cancel and Create environment. Editing says "Save changes" and has "Delete environment", which asks first.
- **No environments made for you any more:** the app used to make up to eight from your most-used folders. It doesn't now; ones already made stay until you delete them.
- **Variables:** only chats started from that environment get them. If a name is already set in what the app starts the chat with, that value wins (as the docs say). Values stay encrypted on the computer and never go to the server.

## 2026-12-11 — Settings is now a full page

- **What you asked:** the approved settings design: one full-page Settings screen instead of the account pop-up and the sidebar's More menu.
- **What changed:** the gear, your picture letter and your name at the bottom of the sidebar all open Settings at Profile. While it is open the sidebar is replaced by Settings' own menu: Account (Profile, Notifications), App (General, Appearance, Tools & permissions, Memory) and Connections (GitHub, Connectors). "‹ Back to app" at the top, or Escape, takes you back to where you were. Each section has its own address (for example gofarther.dev/settings/profile), so back and forward work.
- **Profile (new):** your name and email, how you signed in, whether GitHub is connected (and as whom), the plan (Free while testing) and Sign out. There is no Delete account button, because there is no way to delete an account yet.
- **The old pages moved in as they were:** Notifications, the old Settings page (now General), Tools with Permission rules under it (Tools & permissions), Memory, the GitHub part of the old Settings page (GitHub) and Connectors.
- **Appearance (new):** there was no theme setting before, so this holds one: Match system (default), Light or Dark, saved on this device.
- **Sidebar:** the small account pop-up and the "More" group are gone. "Plugins" is now one item with no drop-down and no ⓘ buttons; for now it opens the Skills page.
- **Old addresses still work:** /tools, /memory, /connectors, /permission-rules, /settings and /notifications open the matching section.

## 2026-12-11 — Each GitHub chat gets its own copy and branch picker

- **What you asked:** GitHub chats on the computer should work like cloud sessions: a fresh copy each, their own branch, and a way to pick the starting branch.
- **What changed:** picking a repository now shows its branches inside the same card ("‹ owner/repo · pick a branch", "Start on main", search, Enter picks). Each chat gets its own copy of the repository (a git worktree under `~/.coder/worktrees/`), made from that branch, freshly fetched. The shared copy in `~/.coder/repos/` is only kept up to date and no chat works in it any more, so one chat's work can never land in another's, and nothing commits another chat's unsaved work.
- **The bug you saw is gone:** the red line "The copy here has its own changes, so it was left as it is." no longer appears. If GitHub can't be reached it says "Couldn't reach GitHub; starting from the copy already on this computer."
- **Cleanup:** a chat's copy is removed about 30 days after the chat is archived or last opened, whichever is later. Removing a chat removes its copy right away, and the window warns you first if there are unsaved files or commits not on GitHub (those commits stay on the branch on your computer).
- **One chat, one repository, one branch:** the "+ Repository" button under the message box is gone, and a GitHub chat can't add another repository. Chats that already have extra repositories keep them.
- **Older chats** that used the shared copy keep working there.

## 2026-12-11 — Tool sizes list updated

The Tools page's size list was out of date after today's new GitHub tools, which failed the deploy check. It is regenerated now.

## 2026-12-11: New sign-in card with Google, GitHub and Apple

- **What you asked:** the sign-in card in the mockup's look, with "Continue with Apple" (Mac only), "Continue with Google",
  "Continue with GitHub", then "or" and email, plus a Terms line.
- **What changed:** the card now shows the brand row, "Sign in", "New here? Signing in makes your account.", the provider
  buttons (pill outlines with their icons), "or", the email box, a dark "Continue with email" button, "We'll email you a
  code." and "By continuing, you agree to the Terms and Privacy Policy." (plain text: the site has no terms or privacy page
  yet). Email works exactly as before (the 6-digit code).
- **How the buttons work:** they go through Coder's Worker to Supabase (with PKCE and a one-time check), and come back to
  the site signed in. In the desktop app the provider opens in your normal browser and comes back into the app through a
  `gofarther://` link (this part needs a new desktop build). Only the browser or app that started a sign-in can finish it.
- **Not switched on yet:** until you set a provider up in Supabase, its button says "Google sign-in isn't set up yet. Use
  email for now." The steps are in `coder/README.md` under "Setting up Google / GitHub / Apple sign-in".
- Only the emails in the allowed list can use Coder, whichever way they sign in.

## 2026-12-11: The desktop app opens on the sign-in box only

- **What you asked:** in the desktop app, signed out, skip the landing page and show only the sign-in box, also after
  signing out. The website in a normal browser stays as it is.
- **What changed:** the desktop app (found by its browser name or its desktop bridge) now opens straight on the card
  (Go Farther logo, Coder badge, Sign in, email, Email me a code, then the code step) on a plain background. The top
  bar (logo, Docs, Sign in), the Download for Mac / Windows buttons and the ask box are hidden there. Signing out comes
  back to the same box. gofarther.dev in a browser keeps its landing page, header, Docs and downloads.
- **Where:** `coder/public/app.js`, `coder/public/app.css`; tests in `coder/test/desktop-signin-1211.test.mjs`.

## 2026-12-11: Review, Post review comments and Auto-fix work in local GitHub chats

- **What you asked:** the GitHub connector's rows "Review a pull request", "Post review comments" and "Auto-fix" only
  worked in the cloud. Make them work in local chats.
- **What changed:** in a chat started on a GitHub repository (with GitHub connected), Coder now has all three, through
  the GitHub connector, like Claude Code's pull request review, inline review comments and auto-fix:
  - **Review a pull request:** "review PR 7" reads the pull request's diff from GitHub and Coder reviews it (changes nothing).
    Without a number it still reviews the chat's own branch.
  - **Post review comments:** Coder posts its findings as one review with comments on the lines (never an approval or a
    block). Asks first by default: "Your Connectors page (GitHub) says to ask before Coder uses Post review comments."
  - **Auto-fix:** "watch PR 7 and fix CI failures or my review comments" turns it on (asks first by default). While the
    desktop app is open, Coder looks at the pull request every 2 minutes: a failed check, or a new review comment or review
    of yours, wakes the chat to fix it and push with Push branch (still under its branch guards and your Push branch
    setting). Comments that were already there, Coder's own words and other people's comments are never acted on. At most
    3 fixes in a row until you write in the chat. A merged or closed pull request stops it; "stop watching" turns it off.
  - **Settings → GitHub, Auto-fix per repository:** On also watches any GitHub chat's open pull request in that repository.
- Ask / Always allow / Never on the three Connectors rows apply. Folder chats keep using your computer's own git and gh.
- **How to try it:** open a GitHub chat with an open pull request, then say "review PR <n>", then "post those as comments",
  then "watch PR <n> and fix failures"; push a failing commit or leave a review comment and wait up to 2 minutes.
- Tests: `coder/test/gh-review-1211.test.mjs`.

## 2026-12-11: Search rows in the chat, the page card's preview, the task form's folder, the window's size

- **Searches have their own rows.** On Mac and Linux Grok searches with terminal commands (Glob and Grep are off there by
  default, as Claude Code's own builds do). A grep, rg, find or ls on its own now reads "Searched for TODO · found 12
  results" or "Listed src" instead of "Ran a command", and opens to its results; a group says "Searched for 2 patterns".
- **The page card's preview** shows the page icon until the page inside has drawn, so it is never an empty grey box.
- **New local scheduled task:** a long folder path no longer makes the form scroll sideways; the folder picker shortens it.
- **Desktop window:** after a restart, a saved size smaller than 960x600 (or a place on no screen) is not used; the window
  opens at 1280x800, and can't be made narrower than 960 so the sidebar always shows.

## 2026-12-11: The chat list and sidebar fixes (eight bugs from today's desktop test)

- **New chat in Recents at once:** a brand-new chat now shows in Recents as soon as its first message is sent, titled
  from that message (the header too), instead of staying "New chat" and appearing much later.
- **The ⋯ menu on a chat:** Rename, Archive and Delete. Delete asks first, like the × did.
- **Archive the open chat:** still one click, no question; if it was the chat on screen, a new chat opens.
- **Search chats:** a "Search chats" box at the top of Recents (Ctrl+K, or Cmd+K on a Mac) keeps the chats whose title
  has what you type. Esc clears it, Enter opens the first one.
- **GitHub icon:** only on chats in a GitHub workspace. A folder chat on your computer shows the folder icon, even when
  the folder has a GitHub remote.
- **Sign out:** the account menu now also opens from your name and picture (bottom left), not only the gear, and Sign
  out sits at its end, set apart.
- **"Disconnect …?" stuck on screen:** the question closes when you answer, when a second one opens, and when you move to
  another page, chat or new chat. Disconnect can't be pressed twice while it asks.
- **Branch in the side panel:** it shows only the open chat's branch (a new chat no longer shows the last chat's), and
  it updates as soon as the branch changes, without a reload.
- Tests: `coder/test/chatlist-1211.test.mjs`.

## 2026-12-11: The Connectors page answers right after the desktop app starts

- **What you saw:** just after starting the desktop app, before opening the current chat, Connectors → On this computer →
  + Add a connector → Add said "no answer". After one message in a chat, the same add worked at once.
- **Why:** the page starts the chat's background helper when it isn't running, then asks again. A helper that has just
  started first fetches your account's plugins and connects every connector on this computer, and that could take longer
  than the desktop app waits (60 seconds).
- **Now:** the helper answers the Connectors page within about 25 seconds (an add within about 30) with what it knows. A
  connector still connecting shows "Connecting…" and the page reads the list again until it is done.
- Tests: `coder/test/connector-dup-1211.test.mjs` (CD7).

## 2026-12-11: Adding a connector on this computer no longer ends in "no answer"

- **What you saw:** Connectors → On this computer → + Add a connector, a web address (https://mcp.deepwiki.com/mcp/): "Adding…"
  for about a minute, then red "no answer". Twice.
- **Why:** the add was saved, but the answer waited for the connection, and a server that doesn't answer is tried three
  times of up to 30 seconds each. The desktop app stops waiting after 60 seconds, so the page got "no answer".
- **Now:** the add answers as soon as it is saved (after at most 15 seconds), the connector shows "Connecting…", and the page
  reads the list again every few seconds until it is connected or failed. The web connector at the same address shows
  "Hidden: using the one on this computer" straight away.
- **Also seen:** with a slash at the end, mcp.deepwiki.com/mcp/ sends you on to an http:// (not https) address, so that
  connector may fail; without the slash it works. Same server either way for the hidden rule.
- Tests: `coder/test/connector-dup-1211.test.mjs` (CD6).

## 2026-12-11: GitHub tools, two fixes from the live test: plain names on the cards, and each chat its own branch

- **What you saw:** the ask cards said "Your Tools page says to ask before Coder uses mcp__github__push_branch" (and
  ...pull_request, ...pull). And a new chat on the same repository carried on the previous chat's branch and its pull request.
- **Names:** the cards now use the Connectors page names: "Your Connectors page (GitHub) says to ask before Coder uses Push
  branch" (Create pull request, Pull from GitHub). The Pull row is now called "Pull from GitHub".
- **Each chat its own branch (as Claude Code):** all chats on one repository share the copy in ~/.coder/repos. Now, when a
  chat's turn starts, the copy is put on that chat's own coder/<chat> branch. A new chat starts from the branch picked in the
  picker (the default branch if none), never from another chat's branch; reopening an older chat goes back to its branch.
- **Nothing is lost:** if another chat left uncommitted changes, they are saved as a commit on that chat's own branch
  (on this computer only, nothing pushed) before switching. Your own uncommitted changes on the picked branch come along.
- **Tests:** `coder/test/gh-tools-1211.test.mjs` (GH6, GH7).

## 2026-12-11: Chat messages, fixes from the live test

- **Names:** other chats are listed by their title, the one Recents shows (a new chat's first message until it gets a
  title), never by its folder's name. The folder is shown after it only when it differs.
- **A reply that never arrived:** when a chat's turn was still being saved, the wake for a message that came in then was
  dropped and never tried again. The chat is now woken again every 15 seconds until a turn reads the message, and the page
  waits for the save before starting that turn. A test runs two real chats end to end (A→B, then B→A, by title).
- **Ask card:** says "Send a message to <chat>: <first line>" (and "See its helpers and your other open chats"), not
  "Use SendMessage".
- **Timer:** a turn started by a message (or any wake) counts its seconds from its own start, not from your last message.
- Tests: `coder/test/chat-msg-e2e-1211.test.mjs`, and new checks in `chat-msg-1211.test.mjs`.

## 2026-12-11: Your chats can message each other (same computer)

- Copied from Claude Code's "message your other sessions" (the same-machine part). Every chat open in the desktop app, a
  folder chat or a chat on a GitHub repository, can now see the others and send them a message, both ways. Nothing goes
  through our server: the desktop app passes the message from one chat to the other.
- **list_agents** (in the main chat) now also lists your other open chats: each by its title, busy or idle, with a short ref
  only when two chats have the same name.
- **send_message** to a chat's name sends plain text (about a million characters at most). In the other chat it shows as a
  small "From chat <name>" bubble and Coder reads it as another chat's words, not yours: it never counts as your approval,
  can't answer a card, a slash command in it doesn't run, and that chat's own permission asks still come up. It carries a
  from address (chat:<ref>) so Coder can reply.
- If that chat is busy, it reads the message at its next step; if it's idle, the message starts a turn there. Delivered
  doesn't mean read.
- **notify_when_idle:** Coder can ask another chat for one notice when it next finishes a turn (12 hours at most).
- **Your control is the Tools page:** the SendMessage row decides it (Ask by default, so you see a card before a
  message goes; Never and your chats can't message each other). ListAgents has its own row too. A deliberate difference
  from Claude Code (your decision, 2026-12-11): no "accept / hold / refuse" setting, no held messages and no Approve /
  Deny card in the receiving chat (Coder has had no Bypass mode since 2026-12-05).
- **Limits:** 50 messages waiting to be read; a burst from one chat is refused and an identical repeat dropped; a chat
  that keeps answering other chats with no word from you stops sending until you type in it. Coder is told never to ask
  another chat to do something that was refused here.
- Only chats whose desktop runner is started (opened or used since the app started) are listed, as in Claude Code.
- Also fixed two tests that blocked the deploy: CD4 (its tool list now has `pull`, from the GitHub workspace change; `pull`
  is offered only in local chats) and MG4 (the chat's title in a turn's body moved so the body's checks still match).
- Tests: `coder/test/chat-msg-1211.test.mjs`.

## 2026-12-11: The new-chat picker needs GitHub for a repository

- Without GitHub connected, the picker's repository option is greyed out and reads "Connect GitHub to pick a repository".
  A click starts GitHub's sign-in straight away; back in Coder, the picker lists your repositories. The picker's separate
  "Connect GitHub" button is gone. Folders work as before.
- Tests: `coder/test/gh-ui-1211.test.mjs` (GU9, GU10), and the picker tests in `gh-connect-1210` and `gh-flow-1210`.

## 2026-12-11: No GitHub buttons anywhere; GitHub is connected on the Connectors page only

- **The chat:** the GitHub part of the Changes card is gone (Push, Create PR, Pull, "GitHub has newer changes", the pull
  request's row with its Auto-fix switch). So are "Pull request #N" in the chat's header and "#N" on Recents rows. The GitHub
  and folder icons on Recents stay. Coder does GitHub's work itself, through the GitHub connector's tools.
- **Connectors:** the GitHub row is always in the list. Not connected, it has a Connect button. Connected, its page shows its
  tools and Disconnect. Its text now just says "Used in GitHub workspaces."
- **Repositories (sidebar):** greyed out while GitHub isn't connected; a click opens Connectors. The Repositories page no longer
  has Connect or Disconnect GitHub.
- **Settings → GitHub:** only Code review On/Off and Auto-fix On/Off, per repository ("Add a repository…" adds a row). Auto-fix
  per repository is new: a failing check or your review comments on any pull request in that repository are fixed on your
  computer, in the chat that has its branch, or in a new local chat when none has.
- **Kept:** the repository and branch picker at the start of a chat (it still has its own Connect GitHub when not connected),
  GitHub-event scheduled tasks, and the Repositories page.
- Tests: `coder/test/gh-ui-1211.test.mjs`, and the older GitHub tests updated to match.

## 2026-12-11: The same connector on this computer and on the web: the computer's one is used

- **What changed:** when a connector on this computer and a web connector from the Connectors page point at the same
  address, a chat on this computer loads only the computer's one (Claude Code does the same: a server added locally "takes
  precedence over a claude.ai connector that points at the same URL", and its /mcp lists the connector as hidden).
- **Same address:** capital letters in the scheme or host, the default port (443 / 80) and a slash at the end don't matter; a
  different path, query or port is a different connector.
- **On the Connectors page:** the web one says "Hidden: using the one on this computer". Open it for a button that turns the
  computer's one off, so chats here use the web one again. /mcp lists the web one as hidden too.
- **Not part of this:** our built-in GitHub connector. The chat's workspace decides: a GitHub workspace uses ours, a folder
  chat uses the computer's.
- Tests: `coder/test/connector-dup-1211.test.mjs`.

## 2026-12-11: In a GitHub workspace, the AI does GitHub work with the built-in GitHub connector's tools

- **What you decided:** "the workspace decides how GitHub works". A chat started on a repository (a GitHub workspace) does
  GitHub work through Coder's GitHub connector, which goes through our GitHub App. A folder chat uses only the computer's own
  git and gh: the connector's tools are not offered there.
- **What changed:** in a GitHub workspace with GitHub connected in Coder, the AI now has five GitHub tools: Push branch,
  Create or update pull request (always a draft), Pull (new: brings GitHub's newer commits into the copy, fast-forward or a
  merge; a merge that conflicts is undone), Read pull request, and Update pull request (ready, draft, resolve, reply,
  comment). They are not offered in a folder chat, nor while GitHub isn't connected. Post review comments, Reply to a review
  comment, Auto-fix and Review stay off (they were cloud-only).
- **Your settings still count:** each tool's Ask / Always allow / Never on the Connectors page (GitHub) is honoured. Push,
  pull request and the new Pull row start at Ask. Always allow on Push now really lets it go without a card; Never refuses.
- **Safety:** pushes go only to Coder's own coder/… branches (work on any other branch moves to the chat's branch first).
  Never main, master or the default branch, no force push, no merging pull requests, no branch or tag deletes; the same
  commands typed in bash are refused outright in a GitHub workspace.
- **Tests:** `coder/test/gh-tools-1211.test.mjs` (which chats get the tools, the branch guards, pull with real git, the
  settings, the Worker's side).

## 2026-12-10: Repositories no longer says "Connect GitHub" while GitHub is connected

- **What you saw:** in the desktop app, a little after start with a chat open, Repositories said "Connect GitHub to see your
  repositories" although GitHub was connected; a reload fixed it.
- **Why:** the page drew from what the app knew about GitHub, and that was still empty (the startup check had not answered,
  or had failed). Nothing asked again, and "not known yet" was shown as "not connected".
- **What changed:** Repositories, the GitHub row in Settings and the new-chat repository list now ask GitHub's status
  themselves when it is unknown or more than a minute old. Meanwhile they show "Loading…"; if the check fails they say
  "GitHub's status could not be checked" with a Try again button, never Connect GitHub.
- **Tests:** `coder/test/repos-race-1210.test.mjs` (a slow and a failing fake GitHub check in Chromium).

## 2026-12-10: Opening a private GitHub repository in a local chat uses your GitHub connection in Coder

- **What you asked:** cloning a repository for a local GitHub chat should use the app's GitHub connection too, so private
  repositories open with no git sign-in on the computer.
- **What changed:** when you pick a repository (or + Repository, or @coder opens a pull request's branch), the desktop app
  asks Coder's server for a short-lived, read-only key for just that repository, and uses it only for that clone or update.
  The key stays inside the desktop app: the page never sees it, it's never saved in the repository's settings, never shown
  to the AI.
- **No GitHub connection in Coder:** the computer's own git is used, public repositories still open, and a private one says
  "Connect GitHub in Repositories to open private repositories."
- **Still the same:** a copy with unsaved changes is never switched to another branch.
- **Needs a new desktop build** to reach the app (the server part goes live with the next deploy).

## 2026-12-10: Local GitHub chats push with your GitHub connection in Coder, not the computer's git

- **What you asked:** "Yes bro bring it back pls". Create PR had committed on the chat's branch, then failed with "GitHub
  refused the push (sign in to GitHub with git on this computer)".
- **What changed:** Push, Pull, Create PR, Coder's push_branch and the "GitHub has newer changes" check now use the GitHub
  connection you made in Coder (Repositories), like the old cloud chats. For each one, Coder's server gives the app a
  short-lived key for just that one repository (only if your connection can reach it, and push to it for a push). The key
  is used for that one git command and then forgotten: it is never saved on the computer, never put in the repository's
  settings, never shown to the AI.
- **No GitHub connection in Coder:** the computer's own git is used as before; if GitHub refuses, it says "Connect GitHub
  in Repositories to push."
- **Still the same:** it always asks before pushing (even in Auto), works on the chat's own branch, never pushes the main
  branch, never merges.
- **Not done yet:** cloning a private repository on the desktop still uses the computer's own git (that part is in the
  desktop app itself and would need a new desktop build).

## 2026-12-10: Signed out, gofarther.dev (and the desktop app) no longer reloads itself over and over

- **What happened:** with nobody signed in, the page reloaded about four times a second and stayed blank, in the desktop
  app and in a normal browser alike. The new GitHub automation switches (added today) were loaded as soon as the page
  opened, even signed out. With no sign-in, that request counted as "your session ended", which reloads the page to
  show sign-in, and the reloaded page did the same again.
- **Fix:** the GitHub automation switches now load only when you are signed in. And as a safety net, "your session
  ended" never reloads a page that was opened signed out (it is already showing the sign-in card), so nothing else can
  start this loop again. Checked in a browser against gofarther.dev with the fixed files: one load, sign-in card shown.
- **Desktop app:** no new build needed; it shows gofarther.dev, so the fix reaches it once the page is deployed.
- **Tests:** `coder/test/signout-loop-1210.test.mjs`.

## 2026-12-10: Connect GitHub in the desktop app comes back to the app, connected

- **What happened (Windows app 0.1.31):** pressing Connect GitHub went to GitHub fine, but after approving, GitHub tried
  to send you back to coder.gofarther.dev (the Worker's return address), not gofarther.dev. The desktop app only kept
  gofarther.dev and GitHub's sign-in pages inside its window, so it stopped that return, leaving GitHub's "You are being
  redirected..." page stuck. Clicking its link opened Chrome, which is not signed in, so it showed Sign in and GitHub never
  connected.
- **Now:** the app keeps GitHub's (and a connector's) return address on coder.gofarther.dev inside its window, only those
  two exact return addresses. It then lands back on Coder with GitHub connected. Nothing else on coder.gofarther.dev
  stays inside, and it never gets the app's own controls.
- **Needs a new desktop build** (the rule lives in the app, not the website).
- The test copy (test.gofarther.dev) still returns to gofarther.dev after GitHub; not changed this time.

## 2026-12-10: Recents icons: no-folder chats really have none, and hovering a chat names its repo or folder

- **Found in the live test on test.gofarther.dev:** chats started with no folder showed a folder icon, because they run
  in a fresh folder of their own under ~/.coder/chats/. And hovering a chat hid the icon (to make room for ⋯ and ×),
  while the row's own tooltip said only "hi · ", so the repository or folder name never showed.
- **Now:** a chat whose folder is one of those ~/.coder/chats/ folders shows no icon. Hovering a chat's row shows its
  title and the repository (owner/name) or folder name, e.g. "Fix the cart · ana/shop".
- **Tests:** `coder/test/recents-kind-1210.test.mjs` (two more no-folder chats, and the row tooltips).
- Not merged or deployed yet (branch helper-livefix-1210).

## 2026-12-10: Recents shows which chats are GitHub and which are folders

- **Owner asked:** "ADD ON THE SIDE WHICH ON A FOLDER WHICH ONE ON GITHUB".
- **Now:** each chat in Recents has a small grey icon at its right end: the GitHub icon for a GitHub chat, a folder icon
  for a folder chat. A chat with no folder has no icon. Hovering the icon shows the repository (owner/name) or the
  folder's name. Older chats are sorted out from their folder. The pull request number (#12) still shows.
- **Tests:** `coder/test/recents-kind-1210.test.mjs` (in a browser with made-up chats).

## 2026-12-10: The Repositories page is back in the sidebar

- **Owner asked:** bring back "Repositories" in the left sidebar, as it used to be.
- **Now:** "Repositories" (GitHub icon) sits under New chat and opens its own page (gofarther.dev/repositories).
  Not connected: a Connect GitHub button. Connected: "Signed in as <login>.", Disconnect GitHub, your repositories,
  "Or open any public repository" (owner/name or a GitHub address, then Open) and "Add repositories on GitHub".
- **Clicking a repository** starts a new local GitHub chat in it: the desktop app clones it, the same as picking it on
  the new-chat screen. On the plain website or phone the rows are greyed out and the page says "Open the desktop app
  to work on a repository."
- **Left out on purpose:** the old Code review settings per repository (code review is off).
- Tests: `coder/test/repos-page-1210.test.mjs`; older tests that said the page was gone were updated.

## 2026-12-10: GitHub automation back for local GitHub chats (Create PR, Auto-fix, @coder, code review, GitHub-event tasks)

- **Create PR is back on the Changes card**, next to Push (the "Pull request" button that only opened GitHub's page is
  gone, so there is one set of buttons). It **always asks first**. Yes: Coder commits the chat's changes on its own branch,
  pushes that branch and opens a **draft** pull request through Coder's server. Then the card shows the pull request.
- **Auto-fix**, on the pull request's row, **off until you turn it on**. When a check fails, or **you** leave a review or a
  review comment, the chat gets a fix message and works on it on your computer. Coder's own comments never count, nor
  other people's. At most **3 tries in a row**; then it stops and says so until you write in the chat.
- **@coder on a pull request** (only yours): it goes to the chat that owns that pull request, or, if none does, a new local
  chat starts in that repository's copy on your computer (cloned if needed) on the pull request's branch. Its answer is
  posted back on the pull request.
- **Code review**: Settings → GitHub → Code review, On or Off per repository. A pull request opened or pushed to is
  reviewed on your computer; findings are posted as comments with the "Coder Review" check. It never approves or blocks.
- **Schedule → GitHub event**: a task can now start when something happens in a repository (a pull request opened, a
  push, an issue, a release, a workflow run...).
- **How it runs:** GitHub tells Coder's server, which only writes a small to-do note for your account. The desktop app
  picks it up (within about a minute) and does the AI work on your computer. **Only while the app is open**; otherwise it
  waits, and the card says "waiting for the desktop app". GitHub is written to only by the server.
- **Cost:** no Grok call on the server. Storage: one read per GitHub event for repositories nobody switched anything on
  for; one read a minute while something is on.
- **The GitHub App needs these events ticked** (you set them in GitHub): Check run, Pull request, Pull request review,
  Pull request review comment, Issue comment, and for Schedule tasks also Push, Issues, Release, Workflow run.
- Tests: `coder/test/gh-auto-1210.test.mjs`. Not tried live yet.

## 2026-12-10: The phone no longer says "App closed" while the app is open

- **The bug (live test):** with "Let my phone open the app" on and the desktop app open but no chat on Remote Control,
  the phone listed the computer as "App closed" with "Open the app on my computer". The app only told the server it was
  there while a chat was connected.
- **Now:** while that setting is on and no chat is connected, the open app sends a small "I'm open" signal every 60
  seconds (no chats in it). The phone shows the computer **online, "No chats connected"**, with no Open button.
- **Quitting** tells the server at once (waits at most 1.5 seconds), so the phone shows "App closed" and the Open button
  straight away. If the app crashes instead, the phone shows it closed within about 7 minutes.
- **Cost, per open app per hour:** 60 small requests to the Worker, 120 storage reads (the sign-in check and the
  computer's record), about 12 storage writes (at most one every 5 minutes), no storage listings. With a chat connected,
  the usual fast Remote Control beat is used, as before.
- Tests: L12 to L14 in `coder/test/launcher-1210.test.mjs`.

## 2026-12-10: Coder's own GitHub tools back in local GitHub chats (push_branch, pull_request)

- **For a local chat whose folder is a GitHub clone** (its git origin is on github.com), Coder has its two cloud GitHub
  tools again: **push_branch** and **pull_request**. Other folders don't get them.
- **Its own branch.** On the chat's first change (a file edit, or a commit of Coder's), the folder moves off GitHub's main
  branch onto `coder/<chat id>`, taking the uncommitted work with it. If you were already on another branch of your own,
  it stays there. Coder never commits to the main branch.
- **push_branch always asks you first**, every time, in every mode (Auto and Bypass too); no rule skips it. Yes: it
  commits what's on disk and pushes the chat's branch; the chat says "Pushed to the branch …".
- **pull_request also asks first**, then pushes and opens a **draft** pull request through Coder's server, which uses
  your GitHub sign-in (the key never leaves the server; the desktop app proves it's yours with its own credential). The
  chat says "Draft pull request #N opened …" with the link, and the number shows next to the chat in Recents.
- **Protected branches:** the main branch (and main/master) is never pushed to; GitHub's protected branches are refused
  for a pull request; Coder never merges (`gh pr merge` is refused).
- Not built now: auto-fix, @coder, code review.
- Tests: `coder/test/gh-tools-local-1210.test.mjs` (real git against local bare repositories; the server's route with
  the desktop credential and a mocked GitHub; the real local runner, asking first even in Auto and Bypass).

## 2026-12-10: New local chat: "What do you want to work on?"; GitHub chat or folder chat

- **The Folder | GitHub switch and "Choose a folder to work in" are gone.** In the middle of the empty new chat: "What
  do you want to work on?", a search box, your GitHub repositories as rows (GitHub icon and owner/repo, nothing else),
  and one button under them: "Select folder to work in". Click a repository: it is cloned and shown as chosen. Click the
  button: pick a folder. Pick nothing and just send: the chat starts with no folder, without a word. Not connected to
  GitHub: a "Connect GitHub" button takes the list's place. The list goes once the chat starts. Nothing is remembered
  between visits.
- **A chat is a GitHub chat or a folder chat, never both.** A chat started from a repository can add more repositories
  with "+ Repository" (4 in all) but no computer folder: /add-dir, Add folder and the AI's own requests get "This chat
  works with GitHub repositories. Start a new chat to work in a folder." A folder chat (a chosen folder, or none) adds
  folders as before; "+ Repository" is hidden and a repository is refused with the matching words. The chat's record
  keeps its kind, and the Worker and the runner on your computer refuse it too, not only the page. Memory and settings
  still come from the first repository or folder.
- Tests: `coder/test/chat-kind-1210.test.mjs` (new), and the new-chat, GitHub and connect tests updated.

## 2026-12-10: Let my phone open the app (the open-the-app helper)

- **New setting (desktop, Settings, Remote Control): "Let my phone open the app"**, off by default. Turning it on
  installs a tiny helper that starts with the computer (Mac: a login item in `~/Library/LaunchAgents`; Windows: a
  hidden script in the Startup folder). It has no window and no tray icon, and uses almost no memory.
- **What the helper can do: only open the app.** Every 2 minutes it asks Coder's server whether the phone wants the app
  opened. If so it starts the app hidden (chats in Manual, as with Open at login) and says it's done. It can't run
  commands, read files or send messages. The server's helper route accepts nothing but "I'm here" and "done", and its
  secret works for nothing else. Turning the setting off cancels that secret at once.
- **Phone:** a computer whose app is closed but whose helper is running shows **App closed** with **Open the app on my
  computer**. Press it and it shows "Opening…" until the computer comes online and its chats reconnect. That can take up to
  2 minutes, because the helper only checks every 2 minutes. A request nobody picks up is dropped after 5 minutes. The
  kill switch `CODER_REMOTE_OFF` turns this off too.
- **Quit menu:** with the helper on, there are two choices: **Quit**, and **Quit and stop the helper** (this removes the
  helper; the next time the app is open and signed in, its secret is cancelled on the server too). Uninstalling on
  Windows removes the helper. On a Mac, dragging the app to the Bin leaves the login item behind: it does nothing
  useful and fails quietly. Turn the setting off, or use Quit and stop the helper, before deleting the app.
- **Cost per computer, per 30-day month, with the setting on:** about **21,600 requests** (one check every 2 minutes).
  Each one is 2 storage reads and no writes. "Last seen" is written at most every 5 minutes, which works out to every
  third check: about **7,200 writes**. There is also 1 write when the phone asks and 1 when the helper answers. With
  the setting off: nothing.
- Needs the next desktop build. Only a real Mac or Windows PC can show that the login item starts after a restart and
  that the app opens from the phone.
- Tests: `coder/test/launcher-1210.test.mjs`.

## 2026-12-10: GitHub in local chats (Folder | GitHub, Push, Pull request, Pull)

- **New local chat: a "Folder | GitHub" switch.** Folder: Open folder… or No folder, as before. GitHub: your
  repositories with a search box, + Repository (up to 3 more), or Connect GitHub when not connected. The side you used
  last is remembered in this browser. On the GitHub side with nothing chosen, the chat doesn't start: "Choose a
  repository first."
- **The chat's header shows what it is:** a folder icon and the folder's name, or the GitHub icon and owner/repo (a
  copy cloned by Coder, or any folder whose git origin is on github.com).
- **The Changes card, for a GitHub folder:** "N changes not on GitHub yet" (uncommitted files plus commits not pushed)
  with **Push** and **Pull request**; "GitHub has newer changes" with **Pull**; or "Up to date with GitHub". Push commits
  everything uncommitted ("Changes from Coder") and pushes the branch. Pull request does the same on a new branch of its
  own when you're on the main branch, then opens GitHub's page to finish the pull request. Pull only fast-forwards: when
  GitHub's changes touch files you changed, or both sides have new commits, it says so plainly and changes nothing. The
  card checks GitHub for newer commits at most once a minute. These run only when you click them.
- **Coder never pushes on its own.** A `git push` or `gh pr create` that Coder runs in a local chat always asks you
  first, in every mode, Auto too, and no rule skips it.
- The desktop app needs its next build for Push and Pull (its list of allowed calls gained /git/push and /git/pull).
- Tests: `coder/test/gh-flow-1210.test.mjs` (real git against local repositories, and the page in Chromium).
- **Phone remote view: an answer and Stop clear at once.** The live test measured 1.5 s before an answered card went
  and 0.9 s for Stop. Now they go the moment you tap, like the mode buttons, and come back with the error if the
  computer doesn't take the command (test: RC17 and RC17b in `remote-control-1210.test.mjs`).

## 2026-12-10: desktop downloads from our own address (no GitHub in the link)

- **gofarther.dev/download** is a small page with **Download for Windows** and **Download for macOS**, like the reference
  app's download page. The front page's **Download for Mac / Windows** buttons now work too (they were "coming soon") and
  go to the same links. /download/mac and /download/windows go there as well.
- The buttons go to **/api/desktop/win32/x64/setup/latest/redirect** and **/api/desktop/darwin/universal/dmg/latest/redirect**
  (the same shape as the reference app's). Those send the browser to **/download/files/<version>/...**, which the Worker
  streams from Coder's storage, saved as **GoFarther-Setup-<version>.exe** or **GoFarther-<version>.dmg**. Paused and
  resumed downloads work. Only these exact paths answer; nothing else in storage can be reached or listed.
- **Build desktop apps** with "publish" ticked now also copies the .exe and .dmg to storage (desktop/<version>/), writes
  desktop/latest.json, and deletes older versions, keeping the newest 2. It uses the same Cloudflare keys as the deploy
  button. The app's own updater is unchanged (it still reads the GitHub release).
- **Until the next publish** there is nothing in storage yet, so the links still fall back to the GitHub release. After
  one publish run (and a deploy of this change), GitHub no longer shows.
- Tests: coder/test/desktop-dl-1210.test.mjs; the front page test checks there are no GitHub download links.

## 2026-12-10: four fixes from the live test (Connect GitHub, /rc name, phone remote view)

- **Connect GitHub is back, in Settings.** The local repository picker said "Connect GitHub in Settings", but Settings had
  no way to. Settings now has a **GitHub** row: **Connect GitHub** when not connected, or "Connected as <you>" with
  **Disconnect**. The picker's message is now a **Connect GitHub** button that starts the same sign-in. It is the server's
  existing GitHub App sign-in (the one the old cloud picker used). In the desktop app GitHub's sign-in pages open inside
  the app's window, so the return lands back in the app, connected.
- **`/rc <name>` renames the chat.** Before, the name was kept only by Remote Control and the chat stayed "hi". Now it
  renames the chat the same way /rename does, so the computer and the phone both show it. `/rc <name>` on a chat that is
  already connected renames it too, and opens the QR panel.
- **Phone app: a connected chat opens in the remote view.** Opening a chat that lives on another computer, with Remote
  Control on and that computer online, now opens the remote view instead of "This chat lives on …". When the computer is
  offline the old line shows, with an **Open in remote view** button under it.
- **Phone remote view: your own taps show at once.** The mode highlight, a card you answered and Stop now change on the
  screen straight away, and the chat is asked for again at once. A slightly old copy from the computer no longer flips
  them back (kept for up to 10 seconds while the computer catches up).
- **Tests:** `coder/test/gh-connect-1210.test.mjs` (new), `remote-control-1210.test.mjs` RC15–RC17, and the 2026-12-05
  leftovers test now allows Connect GitHub in Settings and the picker (the old wall stays gone).

## 2026-12-10: a local chat can start from a GitHub repository

- **What you asked.** "Just like we had it, but instead of Cloud, Local": next to Open folder and No folder, a GitHub choice.
- **What it does.** On a new local chat, the folder menu now has **GitHub repository…**. It lists the same repositories the
  old cloud picker showed (your GitHub sign-in on gofarther.dev). Pick one and the desktop app copies it onto this computer,
  into `~/.coder/repos/owner__repo`, trusts that folder like any other, and the chat starts there.
- **Picked again later.** The copy already there is reused and brought up to date (fetch, then a fast-forward pull only).
  If you have changes of your own in it, nothing is thrown away: it is left as it is, and a line says so.
- **Private repositories.** The copy is made over https with **your computer's own git sign-in** (for example GitHub
  Desktop or `gh auth login`). Coder's GitHub sign-in stays on the server: there is no safe way yet to hand it to the app,
  so it isn't. With no sign-in on the computer, a private repository says it could not be cloned (it never hangs asking).
- **+ Repository, as the cloud chats had it.** Before the first message, "+ Repository" under the message box adds up to
  3 more of your repositories (4 in all), each shown as a tag with ×. Each is copied the same way into `~/.coder/repos/`
  and added to the chat as a working folder (the same "Working folders" as /add-dir and the Permission rules page).
  Coder can work in all of them; Rewind, Undo and See changes still cover the chat's first folder only.
- **Safety.** Only an `owner/repo` name goes from the page to the app; the app checks it strictly and makes the folder path
  itself. An older desktop app simply doesn't show the new choice.
- **Tests.** `coder/test/gh-local-1210.test.mjs` (names, cloning, reuse, local changes kept, the page in Chromium).

## 2026-12-10: Remote Control, phase 1 (drive a local chat from the phone app)

- **What it is.** A chat on your computer can now be watched and driven from the Go Farther phone app. The chat keeps
  running on the computer; the phone is only a window into it. Only the phone app shows remote chats, not the website.
- **On the computer.** Each local chat has a "Remote Control" switch in the title's menu, and `/rc` (or `/remote-control`),
  with an optional name. The first time, a card explains it ("Your chat keeps running on this computer. Your phone is only
  a window into it.") with Turn on and Cancel; Esc counts as no. The header gets a pill: Remote on, Connecting, or Remote
  failed with the reason in red. Clicking it opens a panel with a QR code that opens the chat in the phone app, and
  Disconnect.
- **New desktop settings** (Settings > Remote Control): "Never allow Remote Control on this computer"; "Keep running when
  window is closed" (with a chat connected, closing the window hides the app to the tray on Windows or the menu bar on Mac,
  the icon says Remote Control is on, and only Quit stops it; with no connected chat, closing works as before); "Open at
  login" (off by default; starts hidden). While the app runs hidden, connected chats start in Manual.
- **On the phone app.** Recents lists connected chats grouped by computer, with the computer's name, the folder, the branch
  and a green dot when it is online. A chat shows its messages and its permission, question and plan cards; the first
  answer on any device wins, and cards that were already waiting show when you open it. Stop works like Esc. The
  Manual | Plan | Auto switch follows the computer. A message sent while the computer is offline is kept and sent when it
  is back. Archiving on either side removes it from the other, with no empty or dead entries.
- **Five plain errors, one button each:** Signed out on the computer, Computer offline, Folder no longer exists, Update the
  desktop app, Remote control is turned off.
- **How it travels.** Nothing on the computer listens: the desktop app calls Coder's server every few seconds (outbound
  only), signed with its own desktop credential. The chat is kept on the server only while connected, with secrets
  hidden, under your account, computer and chat. A computer whose app stops calling is shown offline within about 15
  seconds (at once when the app quits). Only your own account can see or drive it.
- **Your kill switch.** Set the Worker variable `CODER_REMOTE_OFF` to `on` and all remote control stops at once. No new
  secret, binding or paid product is needed (it uses the storage bucket Coder already has).
- **Not yet (later phases):** files and photos from the phone, @-files, the background panel, live streaming (websocket),
  phone notifications, the slash-command list, effort, the diff, connecting new chats automatically, keep-awake, and
  starting new chats from the phone.
- Tests: `coder/test/remote-control-1210.test.mjs` (server routes, the desktop relay, and the page in a browser).

## 2026-12-10: a local chat's second message no longer "starts the session" again

- **Why the second message showed "Initialized session" with 32 s.** A local chat's folder does not have to be a git
  repository. Coder treated any message in a folder without `.git` as a fresh start (a rule meant for cloud machines that
  had not cloned the project yet), so every message got its own "Initialized session" line, and its first step counted all
  of that message's preparation (reading instructions, the shell snapshot, the folder checks and so on), 32 s on Windows.
  The runner itself was not restarted; it stays up between messages.
- **Now** a local chat shows "Initialized session" only for the runner's first message. The step's wording is unchanged
  for now (owner: wording later).

## 2026-12-10: a local chat can start with no folder

- **"No folder" works now.** In the desktop app, with "This computer" and no folder chosen, typing a message (say "HEY")
  starts the chat, as the reference app does. The app makes a fresh, empty folder just for that chat under
  `~/.coder/chats/` (named by date and a short random code) and the chat works there. The reference's docs don't say
  which folder it uses then, so we chose an empty folder of the chat's own: safer than your home folder.
- You can still pick a folder first with Open folder…, or add one later in the chat (Add folder).
- An older desktop app without this still says to choose a folder.
- Tests: `coder/test/no-folder-1210.test.mjs`.

## 2026-12-09: four fixes from the live check of Code Mode and plugin language servers

- **Code Mode's glob() and grep() give lists.** `glob()` gives the matching paths as a list (empty when none); `grep()`
  gives the matching files, or the matching lines with `output_mode: 'content'`, or `{ path, count }` with `'count'`. Grok
  had looped over glob's text one letter at a time. The tool's description now says what each gives.
- **Language servers from a plugin installed on the Plugins page.** Those plugins load in local chats as `name@synced`,
  like their skills and connectors; now their language servers do too, including the servers an official `*-lsp` plugin
  keeps in its marketplace entry (gopls-lsp and the like). A plugin of the computer with the same name still wins.
- **The installed list counts LSP servers.** An LSP-only plugin showed "no skills or connectors"; it now shows "1 LSP server".
- **Adding our own marketplace works.** Adding `https://test.gofarther.dev/plugins/marketplace.json` (or the live one) failed
  with 522/523, because the site can't download from its own address. The site now answers its own marketplace itself.
- Tests: `coder/test/livefix-1209b.test.mjs`.

## 2026-12-09: Code Mode (the REPL tool), off by default

- **What it does.** With Code Mode on, in a local chat Coder can write a piece of JavaScript that makes several tool calls
  in one step, as the reference app's Code Mode does: run commands in parallel, use one result in the next call, and
  return only what it needs to read. In the code it has `$`command`` (as bash; `.text()`, `.lines()`, `.json()`,
  `.nothrow()`), `read`, `write`, `edit`, `grep`, `glob`, `webFetch`, `webSearch` and `tool(name, args)` for its other tools.
- **Off by default.** Turn it on with the new Settings switch "Code Mode (experimental)", or `CODER_EXPERIMENTAL_CODE_MODE=1`
  (the reference's `CLAUDE_CODE_EXPERIMENTAL_CODE_MODE` works too) in your own environment or settings. A `0` keeps it off
  even with the switch on. A project's own settings files can't turn it on, as in the reference.
- **Same checks as a direct call.** Every call the code makes goes through Coder's normal path: deny and ask rules, the
  Tools page's Ask / Always allow / Never, hooks and cards. So with Bash on Ask a command from code still shows its card;
  No stops the code (what already ran stays), No with a comment refuses only that call and the code goes on. The Tools
  page has a new REPL row (Always allow by default): Ask shows the code on a card before it starts; Never takes it away.
- **What you see.** The chat shows the calls themselves (diffs, command output), not the code. The code is a collapsed
  "Code" row above them; click to expand. An error or the time limit shows in red under it.
- **Limits.** The code runs in its own worker with no `require`, `import` or `eval`, and stops after 10 minutes.
- **Differences from the reference.** Coder has no transcript viewer (Ctrl+O), so the Code row sits in the chat. Calls the
  code makes at the same time take their turns one after another (each still with its card). Auto mode's checker looks at
  each call, not the code as a whole (stricter). Helpers don't get Code Mode, nothing carries over between two pieces of
  code, there is no background code (two-hour runs), and a hook on REPL doesn't get the reference's code/result fields; time at a card counts toward
  the 10 minutes. No "is on" line at the top of the chat and no confirm step the first time.
- **Tests.** `coder/test/code-mode-1209.test.mjs`.

## 2026-12-09: Language servers from installed code intelligence plugins

- **What it does.** In a local chat, a plugin you installed and turned on that declares language servers (its
  `.lsp.json`, its manifest's `lspServers`, or its marketplace entry, as our 13 `*-lsp` plugins do) now gives Coder
  that server for its file types, as in the reference app. The lsp tool (definitions, references, hover and the rest)
  uses it, and after Coder writes or edits one of those files it gets the server's errors and warnings, with the
  "Found N new diagnostic issues" row in the chat. Coder's own TypeScript, JavaScript and Python servers still work
  with no plugin.
- **You install the program.** The plugin only says which program to start. If it is not on your computer, the lsp
  tool answers plainly which program is missing and which plugin wants it (with the install command for the common
  ones, such as `go install golang.org/x/tools/gopls@latest`), and a warning names the server: "… wasn't found. Check
  that it's installed and on your PATH. If you don't need it, disable the plugin that provides it."
- **Rules from the reference.** A plugin's servers come first, then Coder's own; when two take the same file type the
  first is used, and one that can't start gives way to the next. A server file that is invalid is skipped whole; a
  path with `..` or an absolute path is not read. `${CLAUDE_PLUGIN_ROOT}`, `${CLAUDE_PLUGIN_DATA}`,
  `${CLAUDE_PROJECT_DIR}` and plugin options are filled in. Per-server timeouts, restarts, `workspaceFolder` and
  `diagnostics: false` are honoured. Cloud chats start no plugin servers (as the reference app's cloud sessions).
- **Plugin details.** A plugin's details now list its LSP servers too, and the installed-plugins list counts them.
- **Differences from the reference.** Turning a plugin on or off takes effect at the next lsp call or edit (the
  reference needs a restart or reload); account plugins synced from your Coder account (`name@synced`) don't bring
  their language servers yet; there is no "LSP plugin recommendation" dialog; a bad server config skips that file
  only (the reference may refuse the whole plugin).
- **Tests.** `coder/test/plugin-lsp-1209.test.mjs` (a tiny fake language server, no real program needed).

## 2026-12-09: A background command that ends right away now shows under Finished

- **The bug.** In the live test on gofarther.dev (desktop app, local chat), a background command that failed in its
  first second (job1, "command not found") never showed in the Background tasks panel. Only commands that ran a little
  longer got a "Finished" row, because only those passed through the step that writes the row.
- **The fix.** A background command that has already ended when it is listed now gets its Finished row too
  (completed or failed, with its command), as in the reference app, where finished tasks stay listed. Coder is still
  told it ended, as before.
- **Tests.** `coder/test/bg-finished-1209.test.mjs`.

## 2026-12-09: Start the app in one step, ask before a new site, and a refused Write shown as failed

- **preview_start.** In a local chat, Coder can start the project's dev server and open it in the Browser pane in
  one step: it reads `.coder/launch.json` (the named server, or the first one), starts it, waits until it answers,
  opens it and says its address. If it is already running, it just opens it. Given an address instead, it opens that.
- **request_access.** When the browser says a site is not allowed yet, Coder can ask you with a card: "Allow the
  browser to use news.example?" with Allow and Deny. Allow is remembered (saved on the Permission rules page), so it
  never asks again for that site. The old first-visit card (Allow once, Allow for this chat, Always allow, Deny), the
  browser plan card and the high-risk step checks all stay as they were; Auto mode still goes without the card.
- **Your own dev servers never ask.** localhost, `*.localhost`, 127.0.0.1 and ::1 open without a card, as the
  reference app does.
- **A refused Write no longer says "Wrote".** A Write or Edit that failed or was refused (not UTF-8, a credentials
  file, text not found) shows "Write data.bin ✕ error", like a refused Edit, instead of "Wrote … ✕ error".
- Tests: `coder/test/browser-preview-1209.test.mjs`.

## 2026-12-09: Connectors, web fetch, workflows and the task list match the reference app (batch 8)

- **The task list can be folded.** The tasks panel has a header you click (or press Ctrl+T) to hide or show it; it
  shows the first 5 tasks and "+ N more". New: `/todos` prints the list in the chat.
- **Stop one workflow agent from its card.** A running workflow's card lists its running agents, each with a Stop
  button; the stopped agent shows "stopped" and the rest carry on.
- **"Waiting for background work."** Under the last answer, a line now says how many background agents or workflows
  Coder is waiting on, and then that they finished.
- **Connectors whose tools could not be listed** now say "tools fetch failed" in /mcp, and tools whose input shape the
  model cannot use are left out and named, instead of breaking the whole connector. A connector still connecting gets
  up to 10 seconds before a call to it fails. A server can mark tools "always loaded".
- **Web fetch** gives up on a page that sends nothing for 30 seconds, and recognises PDFs and pictures by their first
  bytes even when the site names the wrong type.
- **Workflows:** run ids are now like wf_3; each agent's full transcript is saved beside the run; structured answers
  retry without a cap; a script's syntax error names the line; a schema that can never be met is refused before the
  run; the built-in workflows can be switched off.
- **Write refuses a file that is not valid UTF-8** (an old encoding or binary), whatever the new text, as the
  reference app does. It also refuses to write sign-in files (.credentials.json, .git-credentials, .netrc).
- **Checked, nothing changed:** undo after helpers' edits (it matches the reference app), helpers' task tools, tool
  search by plain name, web fetch rules per folder, page reads retrying.
- Fixed a flaky test of the schedule picker that read the panel before it redrew.

## 2026-12-09: Background tasks, stop_job and the task list match the reference app (batch 7)

- **Stopping one agent of a workflow.** stop_job can now stop a single agent of a running workflow (its id, like
  wf-3-2) while the other agents keep going.
- **A workflow agent cleans up after itself.** When a workflow's agent hands back its report, the background commands
  and monitors it started stop, and its own connectors close.
- **/clear leaves background work alone.** Clearing the conversation stops nothing that runs in the background:
  commands, helpers and workflows keep going, and the new conversation is told they are still running.
- **Clearer helper notices.** When a background helper has answered but commands it started are still running, its
  notice says it is only waiting on its own background work. A message that reached a helper after it had finished is
  now named in its notice as "arrived too late for its result".
- **Background helpers wake up for their own commands.** A background helper that answers while its own background
  commands still run now waits (up to 4 minutes) and, when the last one ends, is told and carries on.
- **Hung or on purpose.** A command moved to the background because it hit its timeout now says so: Coder did not ask
  for it to run there, and it may be stuck or just slow. A command Coder sent to the background on purpose is not
  described that way. (A cd in a background command was already said not to change the folder.)
- **No made-up results.** When Coder starts a background helper or workflow, it is now told never to guess its result
  and to wait for the real one.
- **stop_job names what it stopped.** Its answer gives the command's description ("Serve the folder"), and the command
  itself only when there is no description.
- **Old tool names in permission rules.** A rule naming TaskOutput or BashOutput (tools the reference app removed) is now
  kept quietly: no warning and no refusal. It never matches anything.
- **A TaskCompleted or Stop hook whose script can't be opened** no longer keeps the task open (the "can't open" message
  from sh now counts, as well as "No such file").
- **The Background tasks list says which helper started a command** ("started by check the API").
- **Fixes.** A background command that finishes at once keeps its output (now tested). A helper Coder stopped can be
  resumed by messaging it again (before, the old stop ended the resumed run at once), and a stop that comes while it is
  being resumed still holds. Several task updates in one step no longer lose changes (the list was read twice and one
  read replaced the other's changes); saves now go out one after another.
- The in-progress task already shows its "Running tests…" form in the task card (tested now).
- Tests: coder/test/batch7-1209.test.mjs.

## 2026-12-09: Coder has its own plugin marketplace

- Coder now serves its own plugin marketplace at /plugins/marketplace.json (on gofarther.dev, test. and jessica.). It is
  named "gofarther", owned by Go Farther, and lists 316 plugins, each still downloaded from its maker's own source.
- The Plugins page's empty-state button is now "Add the Go Farther marketplace" and adds ours from the page's own address.
  Coder's code no longer names the old default marketplace's address anywhere, and the test exception for it is gone.
- Anyone who already added the old marketplace keeps it; nothing was deleted.
- Picture: docs/screens/own-market-1209.png. Tests: coder/test/own-market-1209.test.mjs.

## 2026-12-09: The deploy's tests are green again

The deploy button had been stopped since last night by 24 failing tests. What was wrong, and what changed:

- **Two real faults, fixed in the code.** The machine's file list (its Dockerfile) was missing the two new files for
  connectors on this computer, so Coder's program could not have started there. And the styles for the folder button,
  "On this computer" connectors, /usage and the feedback drafts were not kept inside Coder's own area of the page, so
  they could leak onto other parts of it; they are now.
- **The rest were tests still checking how things worked before today's changes**, and now check the new behaviour:
  reading outside the folder runs with no card (writes still ask); a waiting step shows only its card; /add-dir asks
  "Trust this folder?" first; "Connector files" is on the Tools page; review findings carry a severity; the new
  "Reading from network drives" and "largest connector answer" settings (now also in the README); the switch for your
  account's skills in the plugin settings; the official plugin marketplace's real address, which the Plugins page
  must use; and connectors being checked before the first message.
- The tool sizes file was made again. No test was skipped or removed.

## 2026-12-09: A helper's hand-back now works like the reference app's

- **A hook can stop a hand-back:** if one of your PreToolUse hooks says no to a helper handing back its report, the helper
  is told its report was not delivered and to try again, up to three times. Refused a fourth time, the helper stops with no
  report, and Coder is told so.
- **No questions for a hand-back:** in Auto, handing back a report never shows a card and is never blocked by the checker,
  even under an "ask" rule. The report itself is still checked, and arrives with a warning if the checker flags it.
- **The report comes as its own message:** the helper's result now holds a short note, and its report reaches Coder as a
  separate message from the helper. That message is kept if the chat is compacted before Coder reads it.
- **Cleaner rows:** a background helper's "finished" line names the helper instead of its task id, and a helper's result
  on the page no longer shows the internal preamble meant only for Grok.
- **Checked, already the same:** a helper stops as soon as it hands back (no extra turns, the report arrives once), and a
  helper that hits its turn limit comes back marked partial with a hint to continue it with send_message.
- Tests: `coder/test/handback-1209.test.mjs`; older helper tests updated to read the report from its new message.

## 2026-12-09: The rest of the skill items, done

- **Run in background for a running skill:** while a skill Coder loaded is running in a local chat, its step has a "Run in
  background" button: the turn stops and a helper finishes the skill in the background, telling you when it ends. A skill
  with background: false doesn't get the button.
- **A skill's model lasts only while it runs:** helpers, forks and summaries stay on the chat's own model.
- **A skill's allowed-tools stay with its turn:** they are never saved as rules, so nothing comes back in a later turn
  (checked, and now tested).
- **After a summary:** Coder is reminded that skills run earlier were already run with their arguments, and a /name inside a
  summary never counts as you asking for an owner-only skill.
- **/context** says how many skills are in Coder's listing, and how many by name only.
- **Your own command or skill named like a built-in one** (for example /code-review) replaces it, and the / menu shows it once.
- **Plugin options:** ${user_config.KEY} in a plugin's skills and agents uses your saved value (pluginConfigs in
  ~/.coder/settings.json), else the option's default; a sensitive option shows as a placeholder.
- **/status** lists the skill files with problems.
- Tests: coder/test/skills-match2-1209.test.mjs.

## 2026-12-09: Skills now work the way the reference app's do (batch 6)

- **A /name that is neither a command nor a skill** now goes to Coder as an ordinary message, shown as you typed it, with a
  note that nothing ran for it (it used to stop with "Unknown command"). A built-in command a local chat doesn't have says
  "/x isn’t available in this environment."
- **When Coder asks for a skill it can't load**, it is told why: the full name you probably meant (a plugin skill's bare
  name, a wrong anthropic-skills: prefix); "only the owner can run this, ask them to run /name" for skills marked
  disable-model-invocation; or "the plugin could not be loaded" when the skill's plugin failed.
- **Skill files with problems are reported** once when a chat starts and on the Skills page: names with characters the
  reference refuses (zero-width, control, private-use, odd spaces, < >; a plain single space and non-English letters are
  now fine), two skills with one name (both files named, the first is used), descriptions cut at 1,536 characters, and files
  that did not load (bad frontmatter, over 256 KB). A skill folder linked from several places loads once.
- **Nested skill folders** inside folders your .gitignore ignores are no longer picked up.
- **@path imports** in a skill's text bring in those files (from the skill's folder or the project), as in CLAUDE.md.
- **A skill file changed while Coder works** is noticed before its next answer: ConfigChange hooks run with source "skills"
  (a block keeps the old skills), otherwise the skills are read again.
- **Skill ! commands**: one holding a raw control character is refused with where it is; Windows line endings in ```!
  blocks work; in Auto they follow the normal rules and one needing approval waits for Coder to run it; on a first load, in
  a helper or a fork, they run without the skill's own hooks.
- **Frontmatter**: display-name, default-enabled (false = off until turned on), fallback and metadata, in any of
  kebab-case, snake_case or camelCase; up to 64 argument names of 64 characters.
- **Smaller ones**: a skill's allowed-tools never auto-approves a question to you; a forked skill with background: false
  has no "Run in background"; a fork started by a helper returns to that helper; /skill names typed mid-message are named to
  Coder as skills; the listing budget is 8,000 characters when the model's window is unknown; a plugin may list "." as
  its skills folder; a helper's preloaded skill that is missing gets a note.
- **Not done yet:** a skill's model lasting only while it runs; allowed-tools after leaving Auto/Plan mid-turn; the
  compaction reminder; /context's skill count; a commands file replacing a bundled skill; plugin ${user_config} defaults.
- Tests: coder/test/skills-match-1209.test.mjs. Screens: docs/screens/skills-match-1209-*.png.

## 2026-12-09: Two tests fixed after the merges

- **What was wrong:** a merge put back the old line for /feedback in the / menu ("Open the newest feedback draft"), so the
  menu no longer said it lists every draft; and the check of the / list did not know about /usage.
- **What changed:** the / menu says again "See every feedback draft, from all chats, to send or discard"; the check of the
  / list now includes /usage, in its place after /subtask.

## 2026-12-09: Feedback drafts: Review edits, /feedback list, /bug, history choice, the "AI-drafted feedback" switch

- **What was wrong:** Send on a draft card sent the conversation unless you had opened Review and unticked it. Review could
  not change anything. /feedback only opened the newest draft in this chat, with no Discard. You could not write a report
  yourself. A failed send just said "could not be sent".
- **What changed:**
  - Send from the card never sends the conversation. Only Review can add it, with "Add the conversation to the report"
    and a choice: this chat only (default), this project's chats from the last 24 hours, or from the last 7 days. The
    conversation includes what came before a compaction.
  - Review lets you edit the title, area and details before sending.
  - /feedback opens a list of every draft from all chats (dismissed ones too), each with Send and Discard, plus "Write a
    report". `/feedback <text>`, `/bug` and `/share` open a form to write your own report.
  - Settings, Feedback: "AI-drafted feedback" (on by default). Off: the chat has no send_feedback tool at all (not in
    tool_search's list either). /feedback stays in the / menu and says it's off and how to turn it on.
  - A report too big to send with its conversation goes without it, and the chat says so.
  - A failed send says why (not signed in, timed out, can't reach the server, refused), what to do, and that the draft is
    still saved to send again.
  - send_feedback is told to draft less often for small slips that cost you nothing.
  - Kept private: no GitHub issue, no save-to-file.
- **Tests:** coder/test/feedback-1209.test.mjs (Chromium). Screens: docs/screens/feedback-1209-*.png.

## 2026-12-09: Helpers' messages work like the reference app's

- **Messages to the chat:** a helper can now send a message to the main chat ("main"), or to the helper that started it.
  It arrives at the chat's next step, marked as coming from a helper, never as yours.
- **Auto mode checks every message** a helper or the chat sends before it is delivered; a blocked one is not delivered. A
  helper that claims you approved something is not treated as your approval.
- **The list of other helpers** a new helper gets now shows only those still running, and comes in its first message, not
  its standing instructions.
- **A background helper's report** now runs your UserPromptSubmit hooks when it reaches the chat, so a hook can add
  context or block it.
- **Stopping a helper** keeps what it had done so far, and the chat gets it, marked as stopped part way.
- **Picking a helper up again** keeps its own worktree, model and effort. If a message reaches a helper just as it ends and
  it never reads it, the sender is told.
- **Nothing lost or doubled:** helper reports not yet read stay whole when the chat is summarized, and each report is told
  only once. After a restart, Coder is told which stopped helpers it can pick up again, by id and name.
- **A helper that runs out of turns** returns what it has, marked partial, with how to continue it.
- Messaging other chats is parked. Tests: `coder/test/sendmsg-1209.test.mjs`.

## 2026-12-09: The Suggested plugins card and its install, like the reference app

- **What was wrong:** the card's button said Install and then just "Installed"; it did not say a plugin is on for your
  whole account and stays on, and had no warning that plugins run code. A plugin from a marketplace could not be installed
  from the card at all. A failed install gave a bare error. Installing one you already had downloaded it again. A plugin
  added to a marketplace after you added the marketplace was "not found". `/plugin` did nothing in a chat. The Skills page
  hid two skills with the same name, and said nothing when a plugin failed to load.
- **What changed:** the card's button is **Add**; once added it is **Manage**, which opens the plugin on the Plugins page.
  The card says adding turns it on for your account, in every chat, and it stays on, and warns that plugins can run code
  with access to your files and shell. A marketplace plugin's Add opens its details with the trust warning; Install there
  sends your yes. A failure reads "Couldn't install: <plugin> (<reason>)" with **See details**. Installing one already
  installed downloads nothing and says to use Update (naming a newer version when the marketplace lists one). A plugin not
  found makes Coder read its marketplace again once first. An installed plugin's description is the marketplace's, else
  its plugin.json's (also shown in Discover). Typing `/plugin` opens the Plugins page; `/plugin install name@marketplace`
  opens that plugin's trust view; `/plugin install <git address>` adds the marketplace and opens its plugin. The Skills page
  warns when two skills share a name (which one is used) and when a plugin failed to load (its skills are not available).
- **Tests:** coder/test/plugins-card-1209.test.mjs (in a real browser). Screenshots: docs/screens/plugins-card-1209-*.png.

## 2026-12-09: Plugins install on your computer, with the reference app's marketplace and safety rules

- **What changed:** on the desktop app, adding a marketplace and installing, updating and removing plugins now happens on
  your computer (git and downloads from here), not through the Worker. Your account's plugins still sync as before.
- **Marketplaces** can come from GitHub, any git host, a marketplace.json link (with headers or a headersHelper, which may
  not use a plugin's options), a file or folder on your computer, or inline in settings. A trusted folder's
  extraKnownMarketplaces are added once.
- **Safety:** reserved and look-alike names (like "claude-plugins-v2") are refused when added and stop loading if one is
  already there; the same name from a different source is refused; entry paths that are absolute, use backslashes, point to
  the network or leave the marketplace are refused; symlinks that leave a plugin are skipped.
- **Dependencies:** installed and turned on for you, listed as auto-installed, can't be turned off while another plugin needs
  them, version ranges checked, and "prune" removes ones nothing needs. Also: commit pins (sha), git submodules a plugin
  needs, renames, an engines range for Coder's version, and a validate check.
- **New switch:** this computer can stop syncing your account's saved skills.
- **Still to do:** the Plugins page buttons that call these (another helper's part), archive (zip) sources on the computer,
  connector duplicates and the 15-minute retry wait.

## 2026-12-09: The Plugins page matches the reference app

- **What was wrong:** the Plugins page's install view always said the same "Will install" line, had no homepage or GitHub
  buttons, listed installed plugins in one flat list, had no Errors tab, and showed only names. Updating a marketplace did
  not update its plugins. Adding a marketplace, removing one, and uninstalling a plugin happened without asking.
- **What changed:** "Will install" lists the plugin's commands, agents, skills, hooks and MCP/LSP servers (what it holds,
  else what its marketplace says, else "Components will be discovered at installation" or "Component summary not available
  for remote plugin"). Each plugin has "Open homepage" and "View on GitHub", shows its display name, its last update and
  about how many tokens it adds to every chat. Installed has a filter, a star to pin favourites on top, a "Not used
  recently" group and the switched-off plugins folded at the bottom. A new Errors tab lists each problem with what to do.
  Discover now shows every marketplace's plugins too, marks the installed ones, pins the folder's suggestions, warns when a
  marketplace could not be refreshed, and when empty says "No plugins yet" with a button for the official marketplace.
  Update on a marketplace updates its plugins and says which it left for you. Adding a marketplace asks first ("Trust
  marketplace and continue"); removing one lists the plugins it uninstalls and says their data, options and secrets go;
  uninstalling a marketplace plugin asks whether to delete its data folder ("Keep data" keeps it).
- **Still to do:** nothing records when a plugin was last used yet, so "Not used recently" stays empty; the folder's
  suggestions need the chat to pass them in; the page itself is still off the side menu (owner, 2026-11-29).
- **Tests:** `coder/test/plugins-page-1209.test.mjs` (real Chromium). Screenshots: `docs/screens/plugins-page-1209-*.png`.

## 2026-12-09: Safer connector sign-ins, real sign-out, headersHelper per connector, folder trust

- **What was wrong:** connector sign-ins did not check which server answered, would send tokens to a plain http address or
  follow a redirect, and two refreshes at once could lose the refresh token. "Clear sign-in" only forgot the tokens on this
  computer. A web connector could not run its own headersHelper. A folder's own settings could approve its shared
  connectors before you trusted the folder.
- **What changed:** sign-ins check the answer's issuer, use https token addresses only (http only to this computer), never
  follow a redirect on a token call, and refresh one at a time (on your computer and in the Worker). A connector's `oauth`
  setting can pin `scopes` or give an `authServerMetadataUrl`. "Clear sign-in" (and Remove) now asks the server to revoke the
  tokens first when it offers that. A web connector can have its own `headersHelper` command: 10 second limit, given the
  connector's name and address, run again and tried once more on a 401 or 403, no secret variables passed to it. A shared
  (.mcp.json) connector's approvals from the folder's own settings, and its headersHelper, count only once "Trust this
  folder's settings" is on; approving it yourself in /mcp still works.
- **Tests:** coder/test/mcp-auth-1209.test.mjs.

## 2026-12-09: Self-paced /loop wake-ups: folded no-change runs, Ctrl+C, monitor hint, /usage, new label

The five gaps you approved, in a local chat's self-paced /loop:

- Wake-ups in a row that found nothing new now show as one grey line, such as "Coder resuming /loop wake-up · checked 4 times · no change". A wake-up that found something still shows in full.
- Ctrl+C at an idle message box now cancels a waiting wake-up, the same as Esc on an empty box ("Pending wakeup cancelled"). With text selected, Ctrl+C still copies.
- Each self-paced round now tells Coder it may start the monitor tool instead of polling, when a command can watch for what it is waiting on.
- New /usage command: for each loop in the chat, how many times it ran, the tokens used, about how many per run and the last run, plus a total.
- A wake-up's message now reads "Coder resuming /loop wake-up: " and then the reason.

Tests: coder/test/wakeup-1209.test.mjs (with real-browser checks). Screenshots: docs/screens/wakeup-1209-fold.png, wakeup-1209-loopline.png, wakeup-1209-usage.png.

## 2026-12-09: Connectors: reset choices, import from another app, answer size setting

- **Reset choices:** /mcp has a "Reset choices" button (when the folder has shared .mcp.json connectors), and
  `/mcp reset-project-choices` does the same. Your Approve/Reject answers for that folder's shared connectors are
  forgotten, so each asks again. Approvals written in .coder settings files stay. (Matches the reference app's
  `mcp reset-project-choices`.)
- **Import from another app's settings:** the Connectors page's "On this computer" (desktop app) has a new button. It reads
  the other desktop app's connector settings file from its usual place on a Mac or Windows, lists its connectors, and you
  tick which to add (this project just you, or all your projects). A name with spaces or odd characters can't be
  imported and says so; a name you already have gets "_1". Not on Linux, like the reference app.
- **Largest connector answer:** already capped at 25,000 tokens (bigger answers saved to a file, a note in the chat over
  10,000). New: Settings has "Largest connector answer before saving to a file" (default 25,000) to change it. The
  CODER_MAX_MCP_OUTPUT_TOKENS variable on the computer still wins if set.
- Fixed a code comment in local-mcp.mjs that named the wrong settings file (it reads ~/.coder.json).
- Tests: coder/test/mcp-small-1209.test.mjs. Screenshots: docs/screens/mcp-import-*, mcp-reset-*, mcp-output-setting-*.

## 2026-12-09: Connectors on your computer: safer retries, pictures, background, list changes, prompts

- **What was wrong:** when a web connector on your computer lost its connection in the middle of a call, Coder reconnected
  and made the call again for any tool, so something that writes (sends, creates, deletes) could happen twice. Pictures a
  connector on your computer sent back became "[image]", and its structured data was dropped when it also sent text. A
  connector that added tools or prompts while running was not noticed, and its prompts could not be used as commands.
- **What changed (as the reference app does):**
  - After a lost connection, Coder only makes the call again when it is safe: the tool says it only reads or is safe to
    repeat, or the call never reached the connector. Otherwise it reconnects and tells Coder "connection closed before
    the tool call was answered", so it checks before trying again.
  - Pictures (PNG, JPEG) from connectors on your computer are shown to Coder; other picture kinds and links are named;
    structured data is kept and added after the text.
  - A connector call still running after 2 minutes already moved to the background; now CODER_MCP_AUTO_BACKGROUND_MS
    changes that wait (0 turns it off), CODER_DISABLE_BACKGROUND_TASKS=1 turns it off, and calls from helper agents are
    never moved.
  - When a connector on your computer says its tools or prompts changed, Coder reads the list again straight away.
  - Its prompts work as commands: type `/<connector>:<prompt>` (or `/mcp__<connector>__<prompt>`) with what it asks for
    after it. /mcp lists each connector's prompts.
- **Not done yet:** the page does not yet show a computer connector's prompts in its command list (the data is there in
  /mcp's answer); waiting for your design call.
- **Tests:** `coder/test/mcp-conn-1209.test.mjs`.

## 2026-12-09: two bugs from the live test (plan "Yes, and use Auto"; the waiting edit drawn twice)

- **"Yes, and use Auto" went back to Manual.** The card said "Approved · Auto", but the switch showed Manual and the
  plan's first edit asked. Why: when Coder left Plan, the page always put a chat on your computer back to Manual and told
  Coder so, which was only right for "Yes, manually approve edits". Now Auto stays Auto and the plan's edits run with Auto's
  checks only; "Yes, manually approve edits" still lands in Manual.
- **A waiting edit was shown three times.** While an edit waited for your Yes, the chat showed the card, then a second
  "Edit app.py · waiting for you" row, then "Edited app.py 36s", as if it was already done. Now only the card shows while
  it waits; after Yes there is one "Edited app.py +3 −0" row. The running line also says "Editing", not "Edited".
- Tests: `coder/test/live-bugs-1209.test.mjs` (real browser, real local runner, scripted model). Screenshot of the waiting state: `docs/screens/edit-waiting-1209.png`.

## 2026-12-09: Add and manage connectors on your computer from the page

- **What was wrong:** a connector (MCP server) for chats on your computer could only be added by editing a settings file by hand.
- **What changed:** the Connectors page has a new "On this computer" section (desktop app). Each connector shows its type
  ("Web" for a web address, "This computer" for a command run here), where it is saved, and its status, with Reconnect,
  Sign in and Remove. "+ Add a connector" asks for a name, Web or This computer, what to save it for (this project just
  you, this project shared as the folder's .mcp.json, or all your projects, both in ~/.coder.json) and optional keys.
  Opening one shows Ask / Always allow / Never for each of its tools. Web connectors that need a sign-in open your
  browser; the sign-in is kept in ~/.coder/mcp-auth.json on your computer, and "Clear sign-in" removes it.
- **/mcp** has "+ Add a connector", Sign in, Clear sign-in and Remove, and you can type `/mcp add <name> <web address or command>`
  (with --scope, -e, -H as Claude Code's `mcp add`).
- **Shared connectors:** when a folder's .mcp.json brings connectors you haven't approved, the chat asks once before its
  first message: Use / Don't use.
- **Tests:** coder/test/local-mcp-1209.test.mjs (includes real-Chromium checks). Screenshots: docs/screens/local-connectors-1209-*.png,
  local-connectors-add-1209-*.png, local-connectors-detail-1209-light.png, local-mcp-panel-1209-*.png, local-mcp-approve-1209-*.png.
- **Follow-up (same day):** every connector's tool choices now read "Ask", "Always allow" and "Never" (they said
  "Needs approval" and "Blocked"), on your account's connectors and on this computer's. A command connector that fails to
  start now says "This computer's connector failed to start: <reason>" in plain words, not the technical transport name or
  the old cloud sandbox.
- **Not yet:** not tried live in the desktop app with Grok.

## 2026-12-09: the code review card works like Claude Code's

- **What changed:** `/code-review`'s findings card now marks each finding Important, Nit or Pre-existing, says Confirmed or
  Plausible, shows a short line per finding (click it for the full text), and its file:line opens the file in the changes
  view. It shows the effort the review really ran at, not what the AI claimed. New buttons: Walk through in changes, Fix
  this one, and Apply fixes; after fixing, Coder reports again and each finding shows fixed, skipped or no change needed.
- `/code-review --max-findings 5` (or `all`, or `default`) sets how many findings to report, at most 32, and is remembered.
- Also removed a stray "code mode" comment. Tests: `coder/test/findings-1209.test.mjs`. Screenshot:
  `docs/screens/findings-card-1209.png`.

## 2026-12-09: Reading outside the folder, /add-dir, network drives, connector files

- Coder now reads, searches and lists files outside the chat's folder without asking, as the desktop reference app does. Writing there still asks. The "block reads outside" setting still refuses them, and your Read deny rules still win.
- New: `/add-dir <path>`, and "Add another folder…" in the folder button under the message box. Only you can add folders. A folder you have not trusted asks "Trust this folder?" first. Added folders show in the side panel with ✕ to remove them, and count for this chat only.
- Fixed: the Enter that sent `/add-dir` was also answering the "Trust this folder?" box with Yes. A key pressed before a box opens no longer answers it.
- New setting: "Reading from network drives": Ask (default) or Always allow.
- The block messages now say "add the directory with /add-dir".
- Tools page: "Connector files" is shown, with Ask, Always allow or Never.
- Connector files: no more 5 MB cap. Long text (over 50,000 characters, or over the token limit, CODER_MAX_MCP_OUTPUT_TOKENS, 25,000 by default) is saved to a file and Coder is told where to read it. A response over 16 MiB is refused. Connector tool answers follow the same limit.
- Checked: a `ui://` resource reads by its address; a PDF pages list like "6,9" is refused; one failed read in a batch leaves the others.
- Screenshots: docs/screens/add-dir-1209.png, docs/screens/tools-connector-files-1209.png.

## 2026-12-09: PushNotification tells the truth about whether it showed

- **What was wrong:** when Coder used its notify tool (PushNotification) in a chat on your computer, it always told itself
  and your hooks "shown", even when nothing popped up: your notifications were off, you were looking at that chat, the
  app had no permission, or the window was closed. Its description also still talked about a phone and "at most 3 a job",
  which were the cloud's and do not apply on your computer.
- **Now, like Claude Code:** the page tells Coder what really happened. It says "shown" only when a desktop notification
  actually popped up. Otherwise it gives the reason: notifications are off (config_off), you are looking at that chat
  (user_present), or there was no way to show it (no_transport: no permission, or no window answered within 4 seconds).
  Coder's reply and the facts your PostToolUse hooks get both say the same thing.
- **The description** now only says what is true here: a desktop notification on this computer, under 200 characters,
  not shown while you look at the chat or with notifications off. The phone and the 3-a-job limit are gone (the limit
  is gone from the code too; Claude Code has none).
- **Not added (your call):** no switch to show it while you are looking at the chat.
- Tests: coder/test/pushnotif-1209.test.mjs (with a real local runner); push.test.mjs and cc-z4-parity.test.mjs updated.

## 2026-12-09: Read is always allowed; notebook edits tightened

- **Tools page: the Read row is locked at "Always allow"** (your call). It shows a small lock and has no menu. An old saved
  Ask or Never for Read is ignored. A rule you type, like `Read(.env)`, still keeps that file from Coder, and the built-in
  protections still apply. Screenshot: `docs/screens/tools-read-locked-1209.png`.
- **A typed `Read(x.ipynb)` deny rule also stops notebook edits.** This differs from Claude Code on purpose (there, a Read
  deny rule does not block NotebookEdit and you must add an Edit rule too). Now covered by a test. notebook_edit also still
  refuses a notebook Coder has not read first (tested).
- **A notebook cell with attachments (pasted pictures) can't be turned into a code cell.** Coder refuses with a plain
  message instead of saving a broken notebook. Changing a cell's type now also adds or drops the fields that type needs.
- **A rule like `NotebookEdit(notebook_path:*)` now gets a warning** that it never matches and to use `Edit(...)` for
  notebook paths, as Claude Code does. Before, a `*` in it was refused with the wrong message.
- Checked: the read-only helpers (Explore, Plan, coder-guide) do not get notebook_edit. Tests: `coder/test/notebook-1209.test.mjs`.

## 2026-12-08: a test that stopped the deploy, steadied

The test deploy stopped on one automated check (pressing Ctrl+X Ctrl+K twice to stop helpers). The check pressed the keys a second time when the page was slow to show its first hint, so it stopped the helpers too early. The check now never presses again once the hint is showing. No change to the app.

## 2026-12-09: the monitor tool now matches Claude Code's

- Plugins can bring monitors now. A plugin's `monitors/monitors.json` (or `experimental.monitors` in its plugin.json) lists
  watch commands. Ones marked `always` start when the chat starts; ones marked `on-skill-invoke:<skill>` start the first
  time that skill runs. They run outside the sandbox, never in a job from GitHub, and one whose command uses
  `${user_config.…}` is refused with an error shown in the chat. Works for this computer's plugins and the account's
  (`name@synced`).
- Checked: stopping a helper already stops the monitors it started. Added a test for it.
- Removed the old "persistent" monitor leftovers; a monitor's result always says persistent: false, as Claude Code's.
- In the chat, each monitor event is now its own row showing the line it caught (the description moved to the tooltip and the
  end row). Screenshot: docs/screens/monitor-card-1209.png.
- The "its stderr is in …" note now only comes with a watch that ran out of time with no events and wrote to stderr.

## 2026-12-09: a PowerShell test fixed (the app was right)

The test for "a Bash deny rule turns PowerShell off" on Windows was failing. The app does the right thing (as the
reference app does): with a rule like Bash(git push *), PowerShell is left out of the chat. The test looked at the wrong
message: each chat turn now sends a second, small request at its end, so "the second request" was still the first
turn's. The test now looks at each turn's own first request. Nothing in the app changed.

## 2026-12-09: PowerShell checked: its own Tools page row, and the sandbox covers it

Two things from the PowerShell review were checked, and both were already right, so no screen changed:
- The Tools page has its own PowerShell row (in Commands) with Ask / Always allow / Never, Ask to start with, and a
  line saying it is off on a Mac unless CODER_USE_POWERSHELL_TOOL=1 is set. The row is always listed, like the other
  tools.
- With the sandbox on (/sandbox), a PowerShell command runs inside it exactly like a Bash command, on Mac and Linux.
  The one difference, on purpose: the sandbox's "excluded commands" list is for Bash lines only, so it never takes a
  PowerShell line out.
New tests lock both in (coder/test/powershell-1209.test.mjs). Parked for later: a live PowerShell test on your Mac
(a Grok chat in the desktop app with CODER_USE_POWERSHELL_TOOL=1 and pwsh installed).

## 2026-12-09: a running workflow shows as a card with its phases (your option E)

A workflow run in the chat is no longer one plain line. It is a card: a spinner while it runs (a green check when done), its
name, "Workflow · N agents · time · K phases", and a chevron on the right that opens the run's detail (the same panel View
transcript opened). Below it, a faint dotted panel shows the phases left to right as small cards joined by arrows: each with
its name, "N agents · done/total" (and "· X failed" in red), and one small square per agent (dark done, blue running, red
failed). The running phase has the blue border; phases not started yet are faded. A finished run keeps its card, its final
counts and its Save buttons. Wide runs scroll sideways inside the panel; on a phone the phase cards wrap. Light and dark.
Screenshots: docs/screens/wfcard-live-1209.png, docs/screens/wfcard-live-dark-1209.png. Tests: coder/test/wfcard-1209.test.mjs.

## 2026-12-08: three test checks brought up to date

Three automated checks still expected the old typing rule for @ (before @server:resource worked) and the Settings list before the new skill-description setting. Updated; all three pass. No change to the app.

## 2026-12-09: account plugins load whole in chats on your computer, with a switch per computer

- **What was wrong:** in a chat on your computer, a plugin from your Coder account brought only its skills (and its
  web connectors). Its hooks, helpers and connectors that run a command were left out, yet `list_plugins` said they were
  there. Claude Code loads such plugins whole, named `name@synced`.
- **Now:** they load whole in local chats, as `name@synced`, with the same rules as this computer's own plugins. Their
  files are unpacked under `~/.coder/plugins/synced/`. A plugin installed on this computer with the same name wins.
- **The switch (per computer):** Settings, Plugins: "Use your account's plugins on this computer" turns them all off;
  under it, one switch per plugin. The Plugins panel has a "This computer" box on each plugin too. Saved in
  `~/.coder/settings.json` as `syncAccountPlugins: false` and `enabledPlugins: { "<name>@synced": false }`.
- **list_plugins (your choice):** lists every plugin, each marked (on) or (off); no more "(installed)" on every row.
  Claude Code lists only the ones that are on: this is a deliberate difference. In a local chat it also lists this
  computer's own plugins, and says when an account plugin is off on this computer. Its description says so.
- Screenshot: `docs/screens/plugins-1209.png`. Tests: `coder/test/plugins-1209.test.mjs`.
- Not done: unpacking a plugin's files uses `chmod`, so on Windows an account plugin's files may fail to unpack (its
  hooks and helpers that need no files still load). Not yet tried live in the desktop app.

## 2026-12-09: the skills list leaves out hidden skills, and a setting for description length

Your decision, to match Claude Code's list of skills:
- When Coder lists your skills, skills it may not use itself (marked not for Coder, or turned off in skill settings) are left out, and a skill set to "name only" shows just its name.
- Filtering the list by keywords now works in any language and with one-letter words. A filter with no real words in it finds nothing, where before it listed everything.
- A saved skill with the same name as a project skill is now caught even when the names differ only by spaces, invisible characters or full-width letters.
- New setting, "Skill description length" (skillListingMaxDescChars, Claude Code's name, default 1536): how many characters of each skill's description Coder sees. It's in Settings, and a settings.json in ~/.coder or in the project can set it too (the project's file wins, then ~/.coder, then Settings).

## 2026-12-09: Connector resources in local chats, matching Claude Code

- Local chats are no longer offered "wait for connectors", which always failed there.
- `@server:protocol://path` in a local chat's message now works: the resource is read and attached, and the message still shows as you typed it.
- Typing @ in the message box now also lists your connected connectors' resources, under the files. Signed-out or turned-off connectors are left out. Screenshot: docs/screens/mcp-at-1209.png.
- A resource list that timed out is no longer tried again (other short failures still are).
- The list, read and folder tools are offered only when a connected connector actually has resources.
- The resource list is now labelled as outside data, like a read. Stop now ends a list or read that is still waiting, at once. When a connector says its lists changed, Coder reads them again before the next local message.

## 2026-12-09: Leaving a worktree now works the way Claude Code's does (local chats)

What you approved for exit_worktree ("leave the worktree"):
- It only deletes a worktree this same chat made with enter_worktree. A worktree made by hand, or by another (older) chat, can still be left, but if Coder asks to remove it, it is kept and the chat says why.
- If you press Remove on the Keep/Remove card, Coder checks the worktree again first. If new files or commits showed up while the card was open, it does not delete; it shows the card again with the new list. If new work keeps appearing after three cards, the worktree is kept.
- If another Coder chat is still in that worktree (even one sitting idle), it is kept: "Worktree kept at <path>: another chat is using it." A chat not used for 30 days no longer counts.
- The commits it warns about are now the ones not on the branch the chat was on when it entered the worktree, whether they were pushed or not (before, pushed ones were not counted).
- After leaving, the next message reads the project's instruction files (CODER.md and the rules) and the memory again, so Coder uses the main folder's, not the worktree's. The plans folder already follows the chat's folder each message.
- The Tools page default for ExitWorktree is unchanged.
Tests: coder/test/exitwt-1209.test.mjs.

## 2026-12-09: list_agents says who "you" are, and long lists come in pages

Your decision, to match Claude Code's list of agents:
- The first line now names whoever asked. In the main chat it reads "main (you)". In a helper, the helper's own row is marked "(you)" and main shows as "the chat that started you".
- Long lists come in pages: 50 helpers at a time by default (a helper can ask for fewer or up to 200). When more are left, the answer ends with a note saying how many and the cursor to ask for the next page.
- Still to wire up: the helper's own id on its "(you)" row needs one line in the agent loop (coder-agent.mjs), which another helper is editing; until then the row reads "this subagent (you)".
- Parked for later by the owner: list_agents showing the owner's other open chats (and messaging them), and a typed command to see the list.
- Tests: coder/test/listagents-1209.test.mjs.

## 2026-12-09: Grep fixes, matching Claude Code

- Setting context to 0 no longer throws away the "lines after" and "lines before" numbers you also gave.
- The `type` setting's description no longer mentions an "include" setting that doesn't exist.
- A terminal grep of one file (for example `grep login app.js`) already counted as reading it, so Coder can edit it next without reading it again. Now it also counts when the search words come with `-e` (for example `grep -e login app.js`).
- New checks for "only the matching part" (`-o`) at the very end of a file with no last line break, and with searches across lines.

## 2026-12-08: Glob and Grep get an on/off switch on the Tools page

Your decision: the Glob and Grep rows on the Tools page now have one switch between them (flip it on either row and both change).
- Off: the chat doesn't get Glob or Grep, and Coder searches with a terminal command instead. Off is where it starts on a Mac or Linux computer.
- On: both tools are in the chat, and each row offers only Ask or Always allow (no Never, since Off is the never). On is where it starts on Windows.
- This replaces this morning's rule that an allow rule naming Glob or Grep brought them back. That no longer does anything; the switch is the way now.
- Kept: a deny rule that takes Bash away still brings Glob and Grep back, and built-in helpers only get them when the chat has them.
- A Never saved earlier on either row now reads as Ask.
- Picture: docs/screens/search-switch-1208.png (off on the left, on on the right). Tests: coder/test/search-switch-1208.test.mjs.

## 2026-12-08: Glob lists newest files first, waits longer on WSL, asks before network paths, and can be turned back on

Four Glob changes you approved, in local chats:
- Glob's list now puts the most recently changed files first (the same order as Grep's file list). It still shows at most 100 files, with the note saying how many more there are.
- Glob and Grep searches now wait up to 60 seconds on WSL (Windows' Linux), 20 seconds everywhere else. CODER_GLOB_TIMEOUT_SECONDS still sets your own limit.
- A Read, Grep or Glob on a network path (\\server\share, //server/share, or /net/... on Mac and Linux) always shows you the "outside the working folders" card first, with a line saying it is a network path. An allow rule does not skip it; "refuse instead of asking" refuses it; Bypass permissions runs it.
- On Mac and Linux, Glob and Grep come back in a chat when you list either one as allowed (a rule like `Glob` or `glob`), and a helper agent gets them when its own tools list names them and leaves out Bash. (Before, only a Bash deny brought them back.) Built-in helpers on Mac and Linux no longer get them unless the chat has them.
Tests: coder/test/glob-1208.test.mjs.

## 2026-12-08: The plan card now has Claude Code's choices and keys (local chats)

1. When Coder shows its plan, the card now offers three choices: "Yes, and use Auto" (approve, and the chat switches to Auto), "Yes, manually approve edits" (approve, and the chat is on Manual, as the only Yes did before) and "No, keep planning" (with an optional note, as before). After you answer, the card's line says which mode you chose ("Approved · Auto" or "Approved · Manual"). If Auto is switched off in Settings, there is no Auto choice.
2. New setting: "Offer to clear context when approving a plan" in Settings (showClearContextOnPlanAccept, off by default; a `settings.json` in `~/.coder` or the project's `.coder` folder can set it too, and wins over the switch). When on, the card's first choice is "Yes, clear context (planning used N%) and use Auto": it approves the plan, clears the planning conversation (as /clear does) and starts a new conversation that begins with the plan ("Implement the following plan: …").
3. Keys on the plan card: Cmd/Ctrl+Shift+M approves into Auto (like Shift+Tab at Claude Code's prompt), Esc keeps planning, the number keys pick a choice as before, and Ctrl+G opens the plan file in your editor (the same as /plan open). A small line under the card lists them.
4. A helper's plan card now has Claude Code's two choices: "Yes, and switch to Manual (ask each time) for this session" and "No".
5. A turn that was cut off while the chat was in Plan (its card waited and the job paused), and is taken up after the chat left Plan, now stops with a note instead of being carried out in the new mode, as Claude Code does.

Not touched (parked by you): using Auto's safety checker during Plan. Tests: coder/test/exitplan-1208.test.mjs. Screenshot: docs/screens/exitplan-card-1208.png.

## 2026-12-08: Five worktree fixes in local chats, to match Claude Code

1. If a project's `.coder` or `.coder/worktrees` folder is a link (or leads outside the project), Coder now refuses to make a worktree there and says so plainly, instead of following the link and writing files somewhere else.
2. The desktop Worktree switch now makes its worktree exactly the way the enter_worktree tool does, with the same code: the project's own git filter programs are switched off while files are checked out, risky git settings are refused, and the worktree settings are honoured (baseRef: from origin's main branch by default, or your local HEAD; sparsePaths; symlinkDirectories), plus `.worktreeinclude` with its `**/` rule. Your Worktree location and branch prefix still work.
3. Leaving a worktree now puts the chat back in the exact folder it was in before (for example the project's `src` folder), not the project's top folder.
4. If that folder was deleted meanwhile, it goes back to the project's top folder instead of failing.
5. A sparse worktree makes git turn on a setting (`extensions.worktreeConfig`) in the project's git config. When the last sparse worktree is removed, Coder now turns it off again, but only if Coder's worktree turned it on (never one you set yourself). Same for helpers' worktrees and the old-worktree cleanup.

Note: after a chat is reopened, Coder no longer remembers the folder from before entering, so leaving then goes to the project's top folder. Tests: coder/test/worktree-5-1208.test.mjs.

## 2026-12-08: /plan in a local chat shows the plan, and /plan open opens it in your editor

In a local chat, typing just `/plan` while the chat is already in Plan now shows the current plan (the plan file Coder writes in Plan) right in the chat, with the file's path. If no plan has been written yet, it says so plainly. Typing `/plan open` opens that plan file in your editor: the one set in VISUAL, else EDITOR, else your computer's normal opener (open on Mac, xdg-open on Linux, start on Windows). Before, "open" went to Grok as a task. Neither of these calls the model. `/plan <task>` works as before: it switches to Plan and starts the task. Same as Claude Code's /plan. Note: a plan kept in a custom plansDirectory is not found by these two yet (only the chat's default plans folder). Tests: coder/test/plan-slash-1208.test.mjs.

Parked for later by the owner: Plan items 2 (Auto safety checker during Plan vs a Yes/No card) and 3 (a Settings toggle for using Auto during Plan, today only a hidden developer switch) — to decide together.

## 2026-12-08: The mode you pick now wins over a repository's starting mode

Before, a folder whose .coder/settings.json said defaultMode "plan" put every new chat in Plan on its first message, even when you had picked Manual or Auto on the new-chat screen, or the folder remembered Auto. Now, as in the reference desktop app, your pick wins: the switch on the new-chat screen (Manual too), the mode the folder remembers, a chat's kept Plan or a scheduled task's mode. The repository's defaultMode only sets the start when you made no pick: "plan" starts in Plan, "acceptEdits" in Accept edits, "default" in Manual.

## 2026-12-08: Coder can no longer end a chat

As you said ("I dont want it"), the tool that let Coder end a conversation is gone completely. This is on purpose and a difference from Claude Code, which has one: Grok isn't trained for it, and a misfire would lock your chat. It is no longer offered to Coder, has no row on the Tools page, and nothing locks a chat any more. An old chat that was saved as ended opens and takes messages normally; its old "ended" mark is simply ignored and dropped on the next save.

## 2026-12-08: Five tests fixed after the .coder and worktree changes met

The worktree tests still looked in .claude/worktrees; they now look in .coder/worktrees. The no-vendor-name check on Coder's own skills now allows the pages' `window.claude` code name and Coder's own install path. The two checks of this repository's top files expect CLAUDE.md there again: that file is the instructions for building this repository, not one Coder reads. Nothing in Coder itself changed.

## 2026-12-08: Your own ~/.coder/settings.json can now block reads and writes, deny instead of asking, and turn off checkpoints

Your call: match Claude Code. In a local chat, these keys in your own `~/.coder/settings.json` now work, where before they were only read from the project's files or the Settings page:
- `permissions.blockReadsOutsideWorkingDirectories` and `permissions.blockWritesOutsideWorkingDirectories`: a `true` here turns the block on, and no project file can turn it off (`false` means "not set").
- `permissions.denyInsteadOfPrompting`: `true` means a step that would ask you is refused instead. Only your own file (or the Settings page) can set this; a project's file can't.
- `fileCheckpointingEnabled`: `false` turns rewind's file snapshots off. A project's own file still wins over yours, as in Claude Code, and the "turn checkpoints off" switch still can't be undone by any `true`.
The Settings page switches and the `CODER_BLOCK_*` / `CODER_DISABLE_FILE_CHECKPOINTING` variables work as before.

## 2026-12-08: A "/path" rule in your ~/.coder/settings.json now means ~/.coder/path, like Claude Code

Your call: match Claude Code. A file rule that starts with one slash, like `Edit(/secrets/**)`, now points at a place that depends on where you wrote it. In your own `~/.coder/settings.json` it means `~/.coder/secrets/**` (before, Coder wrongly read it as the project's `secrets` folder). In a project's `.coder/settings.json` or `settings.local.json` it still means the project's folder. Rules you add on Coder's own pages (Tools page, Memory page) count as the chat's own rules, which Claude Code also anchors at the project, so they mean the project's folder too. To write a rule in your own file that covers every project, use `//` (from the computer's root, e.g. `Read(//Users/you/secrets/**)`) or `~/` (from your home folder). Only file rules (Read, Edit and the like) change; a command rule like `Bash(/usr/bin/x)` is untouched. Tests: coder/test/home-anchor-1208.test.mjs.

## 2026-12-08: Coder uses only its own folder, .coder (no more .claude or CLAUDE.md)

Your call: "switch to .coder", then "Dont keep claude anywhere bro". Everything Coder keeps for a project now lives in the project's `.coder/` folder (settings, skills, helper types, commands, hooks, rules, workflows, dev-server list, loop.md, security patterns, helper memory), and everything that is yours across projects lives in `~/.coder/` on your computer. The instructions file is `CODER.md` (and `CODER.local.md` for your own notes that are not shared). New worktrees are made in `.coder/worktrees/<name>`, on the branch `worktree-<name>` as before. Nothing in the chat, the cards or Coder's messages says `.claude` or `CLAUDE.md` any more, and the "allow Coder to edit its own settings" choice and the other protections now cover `.coder`.

Important: Coder no longer reads `.claude/`, `~/.claude/`, `CLAUDE.md` or `CLAUDE.local.md` at all. A project that was set up only for Claude Code (a `CLAUDE.md`, `.claude/settings.json`, `.claude/skills`, and so on) is not read by Coder until those files are moved or copied to the Coder names (`CODER.md`, `.coder/...`). Claude Code's `CLAUDE_CODE_*` setting names (environment variables) still work beside Coder's `CODER_*` names for now: removing those touches about 400 places and is a separate job. Three things keep the old word because other people's plugins and hooks depend on them: a plugin's `.claude-plugin/plugin.json`, the `CLAUDE_PROJECT_DIR` / `CLAUDE_PLUGIN_*` / `CLAUDE_ENV_FILE` variables given to hooks and plugins, and the page runtime's `window.claude` name; none of them are shown in the chat.

## 2026-12-08: A local chat stays inside its worktree for every later message, like Claude Code

Before, once Coder entered a worktree in a local chat, only that same message was protected: from your next message on, Coder's commands started back in your main folder and Grok could edit your main checkout. Now the local chat remembers where its commands left off (saved with the chat, so a reload or reopening the app keeps it) and goes back into the worktree each message, with the same protection on: an edit or a command aimed at your main checkout is refused, the top bar shows the worktree, and a worktree that no longer checks out as a separate copy is not re-entered (Coder says so). Cloud chats work as before. Also, like Claude Code, when Coder makes a new worktree it first fetches your default branch if it hasn't been fetched in the last day (at most five seconds, never asks for a password; offline it just uses what's there). Tests: coder/test/wt-guard-local-1208.test.mjs.

## 2026-12-07: A local chat's file-edit card is just Yes, or No and tell Coder what to do differently

When Coder wants to create or change a file in a local chat and your Tools page has that tool on Ask, the card now has two choices: "Yes" (Enter) and "No, and tell Coder what to do differently" (Esc). Picking No opens a small box on the card: type what you want instead and press Enter, and Coder gets your words with the No; press Esc there to just say No. There is no "allow all edits for this session" option (your call: if you don't want to be asked, set the tool to Always allow on the Tools page). Always allow still means no card, and Never still refuses. The .claude folder's own "allow Coder to edit its own settings" option stays, as Claude Code's card has it. Screenshot: docs/screens/edit-card-1207.png.

## 2026-12-08: Old checkpoint snapshots are now cleaned up, like Claude Code

You decided to match Claude Code here. Before, a local chat's file snapshots (used by /rewind's "Restore code") were never deleted, so they piled up forever. Now, like Claude Code: a chat still keeps snapshots for its 100 most recent checkpoints, and when an older checkpoint drops off, the snapshot files no remaining checkpoint uses are deleted, except each file's very first snapshot. And when Coder starts on a folder, any chat whose snapshots were last saved more than 30 days ago loses them (set `cleanupPeriodDays` in `~/.claude/settings.json` or the project's `.claude/settings.json` to keep them longer or shorter). The chat you are opening is never swept. Rewinding such an old chat can then say the files could not be restored.

## 2026-12-08: A file rule with a broken pattern now guards the exact path it spells

A Read, Edit or Write rule whose path isn't a valid pattern, such as `Edit(/src/[a.js)` with a `[` that is never closed, used to block nothing: Coder turned it into a test no file could pass. Now, as in Claude Code ("such a deny rule now guards the literal path it spells"), a deny rule like that blocks the file literally named `src/[a.js`, and an ask rule asks before it. An allow rule like that still approves nothing. Rules with proper brackets, like `[ab]`, or an escaped `\[`, work as before.

## 2026-12-07: Scheduled tasks in local chats: three gaps with Claude Code closed

Checked the new local scheduled tasks against Claude Code's docs and fixed what was different:

- **A loop or task whose prompt is a skill now runs that skill.** `/loop 20m /review-pr 1234` used to send "/review-pr 1234" to Coder as plain words on each run. Now each run loads the skill with "1234", as Claude Code does. Only skills Coder may use on its own run this way; built-in commands, skills marked `disable-model-invocation`, skills turned off, and connector prompts still go as plain words, as in Claude Code.
- **A skill that sets allowed-tools or hooks asks first** when a scheduled task or loop runs it (Claude Code's changelog). Adding `Skill(review-pr)` to the allow rules lets it run without asking.
- **Stop hooks see all of a local chat's scheduled tasks.** Their `session_crons` list left out tasks made with "durable"; on your computer those still end when the app closes, so they are listed now. (Hooks on each scheduled run already worked; now tested.)

Tested with a scripted model (no paid calls), including a full run: a turn schedules a one-time task, the task fires as the next turn, runs its skill and hooks, and is gone afterwards.

## 2026-12-07: The Ctrl+X Ctrl+K test no longer fails on the deploy machine

The deploy check failed twice on the test for "Ctrl+X Ctrl+K twice stops every helper". The page was fine and the new scheduled-task code was not involved: the test takes a screenshot between the two presses, and on the slow deploy machine that took longer than the 3-second window, so the second press only asked again. The test now waits for the window to run out, checks that a press then asks again and stops nothing, and presses the second one straight away. It still checks the same things, plus that an expired press stops nothing.

## 2026-12-07: Local chats can schedule prompts again, the way Claude Code does

You said "we gotta match claude code", so a chat on your computer has CronCreate, CronList, CronDelete and ScheduleWakeup again. Coder can now put a prompt on a timer in the chat ("every hour, check the build"; "at 3pm, remind me to push"), list them and cancel them by their 8-character ID. They work like Claude Code's session tasks: 5-field cron in your own time, recurring or once (a one-time task deletes itself after it runs), up to 50 per chat, and they only run while the desktop app is open. They run between turns: if Coder is busy, the task waits and then runs once (missed times are not caught up). Recurring tasks end after 30 days, after one last run. Times get Claude Code's small shift (jitter) so not everything fires on the hour.

This time the timer lives in the open app itself, which is the thing that actually starts the run, so a scheduled task really runs (the Dec 4 problem was "Scheduled" with nothing running). They show in /tasks with their next run time and a Stop button. /loop now goes through these same tools, like Claude Code: `/loop 5m check the deploy` makes a cron, a bare `/loop` lets Coder pick the wait each time (1 to 60 minutes) or stop. Press Esc on an empty message box to cancel a waiting loop ("Pending wakeup cancelled"); `/loop off` still stops a loop. To turn all of this off, set `CODER_DISABLE_CRON=1` (or Claude Code's `CLAUDE_CODE_DISABLE_CRON`). The Tools page has rows for CronCreate, CronList, CronDelete and ScheduleWakeup again. CronCreate and ScheduleWakeup start at Ask, because every run is a Grok call (Claude Code doesn't ask for them; change it to Always allow on the Tools page if you like); CronList and CronDelete start at Always allow. Tasks that should start a new chat with the app closed are still on the Schedule page. Screenshot: docs/screens/local-cron-1207.png.

## 2026-12-07: A local chat Coder ended now locks, like Claude Code

When Coder ends a conversation (end_conversation, Claude Code's EndConversation) in a local chat, the chat now locks, as only cloud chats did before. New messages are refused, including queued and scheduled ones; the box turns grey and says "Coder ended this conversation. Type /clear to start again, or start a new chat." Only /clear, /resume, /help and /feedback still work (Claude Code's /exit is just leaving the chat here). The end is saved with the chat, so reloading or reopening it keeps the lock, and the history stays. /clear unlocks it. Also fixed: PostToolUse hooks no longer run for end_conversation (Claude Code runs no PreToolUse, PermissionRequest or PostToolUse hooks for it). Screenshot: docs/screens/end-lock-1207.png. Test: end-lock-local-1207.

## 2026-12-07: Your own shell aliases and functions no longer break Coder's helpers

Coder wraps each command with a few helper lines of its own (it loads your shell setup, turns off risky patterns, and notes which folder the command ended in). Those helpers used plain words like `pwd`, `printf`, `cd` and `base64`, so an alias or function of yours with that name ran instead: with `alias pwd="echo HACK"`, Coder thought the command ended in a folder called "HACK -P". Now every helper word is called as `\builtin …` (or `\builtin command …` for programs), in bash and zsh, so your aliases and functions can't stand in for them; this covers taking and loading the shell snapshot, your env file and Python environment lines, the scratch folder, the pkill/pgrep wrappers and how a local chat reads your login shell's variables. Your own commands still use your aliases and functions as before. Matches Claude Code 2.1.335 ("Fixed a user's shell alias named `hash` or `typeset` running in every Bash command"). The one name that can't be guarded is a function called `builtin` itself. Test: alias-guard-1207.

## 2026-12-07: The sandbox can hide your secrets and still let commands use them

At your word this reverses the Dec 5 decision ("not here"). As in Claude Code: put a `mask` entry in your own ~/.claude/settings.json under sandbox.credentials (a variable such as GH_TOKEN, or a file such as ~/.config/gh/hosts.yml), and add `"tlsTerminate": {}` under sandbox.network. Sandboxed commands then see a placeholder instead of the secret, and the sandbox's gatekeeper puts the real one back only on requests to your allowed sites (or just the sites the entry names in injectHosts). Other sites get the placeholder. To do that the gatekeeper opens HTTPS itself with its own certificate, made fresh each session and trusted only by sandboxed commands; its private key is never written to disk. AWS keys work too (requests are re-signed with the real keys). Masks in a project's settings files are ignored, as in Claude Code. On a Mac a masked file can't be read at all (Claude Code does the same). Only with /sandbox on; off, nothing changes. Tests: sandbox-mask-1207 (fake keys only; includes a real run inside the Linux sandbox with curl), sandbox-config-1205 updated.

## 2026-12-07: What hooks get for a command now matches Claude Code

A PostToolUse hook on Bash now gets exactly Claude Code's fields: stdout, stderr, interrupted, isImage (plus its optional ones). Coder's extra `output` and `code` are gone; `interrupted` is true when the command was stopped at its time limit; isImage is true when it printed a picture. The list of changed files now also says which were created (createdFiles) and deleted (deletedFiles), and `shared` when another command was changing the same repository at the same time. A failed command's hook already got "Exit code N" then the output (and "Command timed out after 2m 0s" for a timeout), as Claude Code's does; now tested. A hook that rewrites the result in Claude Code's shape still works. stdout still holds errors too, in the order printed (as Claude Code's one output stream does); stderr also has them on their own in local chats. Test: bash-hook-payload-1207 (HR4, CD383b, CP13 updated).

## 2026-12-07: The "Allow?" card can no longer hide part of a command

Like Claude Code's fix, every character a command will run is now visible on its approval card and its step in the chat. Invisible characters (zero-width, right-to-left tricks, a carriage return and others) show as small orange codes such as ⟨U+200B⟩ or ⟨CR⟩; long runs of blanks show as "⟨40 blanks⟩"; tabs keep their width and long lines wrap. A command whose first line is a comment (or that holds a hidden character) opens its full text on the card by itself. A finished step of several lines says "+N more lines", and opening it shows the whole command. Picture: docs/screens/perm-hidden-1207.png. Test: perm-card-hidden-1207.

## 2026-12-07: "Don't ask again" for devbox run and other runners names the inner command

Approving `devbox run npm test` used to offer the rule `devbox run *`, which would also let `devbox run rm -rf .` through. Now, as Claude Code's permissions docs say, the rule names the runner and the inner command: `devbox run npm test *` (the same shape Coder offers for `npm test` alone). The same for `mise exec … --` and `direnv exec <folder>`. `npx` keeps Claude Code's own rule (`npx prettier *` for `npx prettier --write .`), which already names the inner command. When the inner command can't be told apart from the runner's settings (`docker exec`, flags, mise without `--`), the command is offered exactly as written. Test: runner-rule-1207.

## 2026-12-07: the AI's commands carry an "AI started me" tag

Every command the AI runs now has one hidden tag saying an AI started it: GOFARTHER_CODER_CHILD_SESSION=1, our name only (owner: "only one"); Claude Code's own is CLAUDE_CODE_CHILD_SESSION. Nothing visible changes. Test: child-session-1207 (and CD293, CD340 updated).

## 2026-12-07: The sandbox stops a command making your folder a bare git repository

As in Claude Code: with /sandbox on, a sandboxed command can't write a
top-level `HEAD`, `objects` or `refs` in the chat's folder (nor a `config`
file, or `config` and `hooks` beside a `HEAD`), since those would make git
treat the folder as a bare repository. On Linux a command can still create one
where none existed, so after each sandboxed command a new top-level `HEAD`,
`objects` or `refs` is deleted (unless it is a folder with something in it).
If a `HEAD` was already there when the sandbox started, a new `objects` or
`refs` folder is instead renamed to `<name>.coder-sandbox-quarantine-<hex>`,
contents kept. Normal repositories (with a `.git` folder) are untouched. Mac
and Linux; the sandbox doesn't run on Windows. Tests:
`coder/test/sandbox-barerepo-1207.test.mjs`.

## 2026-12-07: Bash asks before touching a network path on Windows

As in Claude Code: on Windows, a Bash or Monitor command that names a network
path, such as `\\server\share\file` or `//server/share`, always asks first,
even a read-only one and even in Auto, because opening a network path can send
your Windows login to that computer. PowerShell already did this. Your deny
rules still win. Mac and Linux are not affected. Tests:
`coder/test/bash-unc-1207.test.mjs`.

## 2026-12-07: Very long commands always ask in Manual

As in Claude Code ("Commands longer than 10,000 characters always prompt
because they exceed what the analysis parses"): in Manual, a Bash or monitor
command over 10,000 characters now shows a card, even when it only reads
(a long `cat` ran with no card before). An allow rule, the Tools page's Always
allow and the sandbox's auto-allow don't skip it; a deny rule still refuses it
(before, a deny rule was not checked for such a long command at all). The card
says the command is longer than 10,000 characters, more than the permission
check reads. PowerShell is unchanged: Claude Code's docs say this for Bash.
Tests: coder/test/bash-longcmd-1207.test.mjs.

## 2026-12-07: Question cards count your answers

As in Claude Code: a waiting question card with two or more questions shows
"1 of 3 answered" (and so on) on its own line above Type my own answer, Skip
and Submit. It changes as you go: a question counts once you pick an option, or
tick Other and type something in its box. Notes alone don't count. A card with
one question shows no counter. Picture: docs/screens/ask-counter-1207.png.

## 2026-12-07: a picked choice keeps its "(Recommended)"

When you pick the AI's suggested choice, the AI now gets back its full label, for example "Postgres (Recommended)", as Claude Code sends it. One older kind of question box used to cut that word off. Tests: questions CD198 and coder CD84 updated.

## 2026-12-07: Number keys answer a question card

As in Claude Code: while one of Coder's question cards is waiting, pressing 1, 2,
3 or 4 picks that option (full-width digits work too). The number after the last
option picks Other and puts the cursor in its box. On a "choose any" question a
number ticks or unticks its option. With several questions on one card, the keys
work on the question you are in, or else the first one not answered yet. Numbers
typed in the Other or Notes box, or in the chat box, just type. Test: AC7 in
coder/test/askcard.test.mjs.

## 2026-12-07: AskUserQuestion is off the Tools page, always allowed

As you asked: the AskUserQuestion row is gone from the Tools page (under Other).
Coder may always ask you a question. If you had saved Ask or Never for it before,
that is now ignored and it counts as Always allow. A permission rule you write
yourself in settings, or a hook, still works on it as before. Gloopy's own
questions are unchanged. Screenshot: docs/screens/tools-noask-1207.png.
Tests: coder/test/ask-toolsrow-1207.test.mjs.

## 2026-12-07: The chat box is locked while a question card waits

As in Claude Code: while one of Coder's question cards is waiting, the message box
can't be used to answer it. It is greyed out and says "Answer the question above,
or press Esc to skip". The card has a new "Type my own answer" link next to Skip:
click it and the card closes, the box unlocks and gets the cursor, and your next
message goes to Grok as your answer (as before, "The user responded: ..."). Esc
and Skip still skip the question and unlock the box. The stop button still works
while the box is locked. Other chats are not affected, and Gloopy (and jobs where
no one can answer a card) keep "your next message is the answer". Tests:
askcard.test.mjs (AC6), askuser.test.mjs (AQ10). Picture:
docs/screens/ask-chatlock-1207.png.

## 2026-12-07: Question cards: a notes box on every question

Your decision, to match Claude Code's docs ("type your own text through the Other row or the notes field"). Before, the
"Notes:" box only showed on a question whose options had previews. Now every question on the card has it: one choice,
several choices, with or without previews. Whatever you type goes back with your answer, and Grok is told it as
"notes: ...". The preview box still only shows on questions with previews. Screenshot: docs/screens/ask-notes-1207.png.

## 2026-12-07: A paused (background) chat's question never goes on without you

Your decision, to match Claude Code (questions in background sessions wait until answered). When a chat paused to wait
on a question card, the card used to count down and answer itself after your "Question auto-continue" time. Now that
card just says "Needs your input" and waits for you, whatever the setting. Cards in a chat that is running in front of
you keep the setting as before. Tested in the browser test Z5-P2b.

## 2026-12-07: Question cards: nothing is picked until you pick

Your decision. When Coder asks you a question, no option starts out chosen any more (before, the first, recommended
option of a one-choice question was already ticked). The first option only gets the keyboard cursor, so Tab and the
arrow keys still start there. Submit stays on, as in Claude Code (it warns but lets you send): a question you left
unpicked goes back as no answer, the ones you did pick go back as picked. If the card closes on its own after the
auto-continue time and you picked nothing, Coder gets no answer and is told you may be away from your keyboard, so it
goes on with its own judgment; it never gets a pick you did not make.

## 2026-12-07: Esc skips Coder's questions

Your decision, as in Claude Code. Pressing Esc on a question card now does what its Skip button does: the card goes and
Grok is told you did not answer. It works wherever you are in the card, including while typing in the Other or Notes box
(the same as Esc denying on an approval card). Esc only does this on a live question card; elsewhere it still closes
menus and pages or stops a reply as before. Tested in Chromium (askcard test AC5).

## 2026-12-07: Page databases: people you share a page with only read it now

Your decision, to match Claude Code's default. Before, anyone a page was shared with (viewers, commenters, the invite
link) could add and change rows in the page's database. Now, by default, only you write; everyone else, the public link
included, only reads. Editors also only read the database (they can still edit the page itself). If you want people to
write (a sign-up sheet, a vote), the page sets database rules that say so, for example
`{ path: "signups", write: "interact" }` for anyone signed in, or `write: "view"` to let the public link write too. Each
person's own private part (`data/users/me`) is still theirs to write. Pages now send every database call through
gofarther.dev's page viewer, so it knows who is asking; a page opened on its own outside the viewer only reads.
Tests: `coder/test/pages-db-levels-1207.test.mjs`, and the older page tests updated.

## 2026-12-07: Two chat lines fixed: empty "From helper" lines, and "Started" for a published page

In the live test, the main chat showed several empty lines reading only "From helper Publish fruit data page". They came
from the helper's permission cards that were Allowed once: those cards draw nothing (the step below shows what ran), but the
"From helper" label was still added on its own. Now a card that draws nothing gets no label either. And a page published
from a type (like the Data page "Fruit prices") now says Published “Fruit prices” instead of Started; a later publish still
says Updated. Tests: `coder/test/helper-chat-lines-1207.test.mjs`. No screenshot: the fix removes lines, so there is nothing
new to see.

## 2026-12-07: Overnight: all Pages fixes and the Agent fixes are live, and tried live

Everything from the Agent and Pages reviews is on gofarther.dev: the helper fixes, comments and watching, publishing,
data and uploads, the Data, Motion and Whiteboard types, `/design-sync` limits, and invite links. Tried live in the desktop
app with Grok on Low: a chat started one helper, the helper published a Data page "Fruit prices" (apple, banana, orange),
and it opened as a searchable table with Save .csv. The share box made an invite link; opening it as the owner says "You
already have access to this page". Small fix found on the way: Ctrl+X Ctrl+K never stays on "Stopping…" (10 s cap).
Pictures: `docs/screens/live-1207-*.png`.

## 2026-12-07: Data and Motion pages, /whiteboard and /motion, and /design-sync's size limits

- New page type **Data**: a table of records you can search, sort, filter by a value, see as a bar or line chart, and save as a .csv file.
- New page type **Motion**: an animation made from code (shapes and text moving on a timeline), with Play/Pause, a scrubber and Loop. If your computer is set to reduce motion, it opens paused.
- New commands **/whiteboard** and **/motion** (in the / list), like /slides and /design: they start a whiteboard or an animation from what you type after them.
- **/design-sync** now has the same limits as Claude Code: up to 4,080 published files (two per component) and 256 MB. Over either, it stops and says so plainly, and publishes nothing. Before, it quietly stopped reading the repository after 400 files.
- Tests: `pages-d-1207` (and the / list check in `look`, `pages-c-1130`). Screenshots: `docs/screens/pages-d-1207-*.png`.

## 2026-12-07: Invite links for pages

A page's Share box now has "Create invite link", with a role next to it (Can view, Can comment, Can edit). It makes a
link like gofarther.dev/invite/..., with Copy and Turn off beside it. Whoever opens the link signed in to Coder (only
accounts on the Coder list) sees "Accept invite" for that page; clicking it adds them with that role, and the page shows
on their Pages page, the same as sharing by name. Opening the link adds nobody on its own, and a link that is turned off,
or whose page is deleted, stops working. If Coder is given an invite link (to read the page or to fetch it), it says it
is an invitation: open it, accept it, and paste the page's own link. It never accepts one. Tests: `invite-links-1207`.
Screens: `docs/screens/invite-1207-button.png`, `-link.png`, `-accept.png`, `-accepted.png`.

## 2026-12-07: Pages, group C: database rules, saved times, bigger uploads, a new Settings row

Not merged or deployed. Branch `helper-pages-c`. Seven things you approved from the Pages tool review, done as Claude Code does them.

- **Database rules (27):** a page's database can now have rules, like Claude Code's: who may read and who may write each
  part (view, interact, admin, owner). "Each person writes only their own row" works, and so does the "self" level that
  nobody holds, not even you, for things like sign-offs. Republishing a page in a way that would drop its rules is refused,
  and the refusal repeats the rules.
- **Reading a page says what it holds (28):** when Coder reads one of your pages, it is told the page's capabilities and its
  database rules.
- **Saved times (31):** every saved entry now records when it was written, and Coder is told to save the time of the entry
  itself (a dose, a feed), not the time the page was opened.
- **Marker files (5):** when Coder saves a page's data into files, each file gets a small hidden marker beside it. A file
  already there without a marker (yours, or an older export) is left alone, and Coder is told which ones.
- **Big uploads are compressed (9):** large pages and files Coder sends to the server go compressed, so they are much smaller
  on the way.
- **Uploads up to 32 MB (24):** both for Coder's uploads and for people adding files on a page (was 20 MB and 10 MB).
- **New Settings row (18):** "Pages can change things in your connected apps": Only marked pages (the default) or Any page.
  Screenshot: `docs/screens/pages-c-1207-settings.png`.
- Tests: `test/pages-c-1207.test.mjs` (12, one in the browser). A few older tests were updated for the new limits and words.

## 2026-12-07: Pages, group B (the list you approved)

- **Sort by** on the Pages page: Last opened, Last updated, Name, Newest. The choice holds while the page is open. Opening a page notes when. (Picture: docs/screens/pages-b-1207-sort.png.)
- **Public pages ask once per chat** before Coder changes them (making a page public still asks). A new chat asks again. The card now reads "on its public link, so anyone with the link can open it" (before, the page cut the line at the colon and showed only the end). (Picture: docs/screens/pages-b-1207-public-ask.png.)
- If an update was turned away because the page had a newer version, sending the **same content again unchanged** is refused: Coder must merge its change into the newer version.
- If the page's **local file is gone**, Coder puts the last published version back in that file and publishes nothing, so it can edit and publish again.
- After a **Rewind** that puts code back, Coder is told to read a file again before publishing it.
- A page's **preflight.js** also runs against the copy people have open (the live version) when Coder updates it.
- **No limit on how many pages** you have (the old "at most 100" was removed).
- A **version label over 60 characters** is shortened with "…" instead of refused.
- A publish **retried after a dropped connection** no longer makes a second version (each publish has its own key).
- A **publish rate limit** (20 a minute): when hit, nothing is published and Coder is told how many seconds to wait.
- A NUL character in a page was already warned about; now tested.
- Tests: coder/test/pages-b-1207.test.mjs (with browser checks). Not yet tried live on gofarther.dev.

## 2026-12-07: Page comments reach local chats, and page watches got their rules

What you approved from the Pages list (items 1, 3, 12 to 17):

- **A comment you send to Coder now reaches a local chat.** It used to go through the paused cloud route and get lost.
  Now it waits on Coder's server and the desktop app on that chat's computer picks it up within seconds and starts the
  chat's turn with it (or right after the turn that is running).
- **A quiet page watch stops on its own.** Settings has a new "Pages" row: stop watching a quiet page after 1 hour,
  3.5 hours (default), 8 hours or 1 day. A new version, a comment or a reply counts as activity.
- **"Comments are waiting on Page: …" shows every time** a comment arrives while the chat is in Plan (or after
  Ctrl+X Ctrl+K), and no turn starts.
- **A comment goes to whoever worked on the page last:** the chat that published it, or the helper inside it that did
  (Coder is told to hand the thread to that helper while it runs).
- **/tasks has a "Watching pages" section**, one row per page, each with its own Stop.
- **Ctrl+X Ctrl+K (twice) also stops Coder's replies to page comments** in that chat, for good. It works even with no
  helpers running.
- **A stopped watch says why:** idle, connection lost, or made room for a newer watch.
- **At most 25 watched pages per chat.** At 25, the chat asks you whether to stop watching the oldest (screenshot
  `docs/screens/pages-a-1207-limit.png`); the page is still published either way.

Screenshots: `docs/screens/pages-a-1207-settings.png`, `-tasks.png`, `-limit.png`. Tests: `pages-a-1207` (13, five in
the browser). Not yet tried live on gofarther.dev.

## 2026-12-07: Typing /artifacts no longer does anything

You said "No, I don't want this one, delete it" (Pages tool review, different on purpose 4). Typing `/artifacts` used to
open the Pages page; that typed command is gone, and it is no longer in the / list. The Pages button still opens the
page as before. Tests: `typed-cmds-1206` (TC10) and the / list check in `look`.

## 2026-12-07: Worktree helpers: background commands and the sandbox

Not merged or deployed. Three fixes you approved from the Agent tool review.

- **Background commands in the right place:** a helper working in its own worktree ran its background commands and monitors
  in the chat's folder; only its normal commands moved into the worktree. Now all of them run in the helper's worktree, as
  Claude Code's do.
- **Helpers can write with the sandbox on:** with the sandbox on and the chat in a subfolder of the repository (or in its own
  worktree), a helper's worktree was read-only, so its edits and commits failed. Now that helper's commands (and only that
  helper's) may write in its worktree and in the repository's git folder that its commits go into.
- **The same files are locked inside a helper's worktree:** the sandbox's locked files (settings, agents, skills, hooks,
  `.mcp.json`, start-up files, and git's hooks and config) were only worked out from the chat's folder. Now they are locked
  inside the helper's worktree too.
- Tested with real bubblewrap and a pretend model (`test/helper-wt-sandbox-1207.test.mjs`); each test fails without its fix.

## 2026-12-07: No more size numbers on the Tools page; Agent can't be set to Never

Not merged or deployed. Branch `helper-tools-numbers`. Your decision: the lines "Instructions N · Input N characters"
under each row of the Tools page are gone, and so are the ones under each tool name in the Browser rows.

- **What stays:** each row's name, its one-line description, the (i) tip and the Ask / Always allow / Never picker.
- **Browser rows:** they still list the tools they cover, now on one short line separated by dots, with no numbers.
- **Kept:** the file of tool sizes (`coder-toolsizes.mjs`) and its generator stay; tests and the Browser rows' names
  still use it.
- **Agent:** its picker now has only Ask and Always allow, no Never (your decision). If Agent was saved as Never, it
  shows and works as Ask; it is saved as Ask the next time the Tools page is changed. A written `Agent` deny rule in a
  settings file still blocks helpers (today's runner fix stays).
- **Tests:** `coder/test/tools-numbers-1207.test.mjs` opens the Tools page in a browser and checks no numbers are shown,
  and that Agent offers just Ask and Always allow, with a saved Never showing as Ask.

## 2026-12-07: Helpers: messages reach them mid-run, worktrees wait, forks stay in Plan, the site card names the helper

Not merged or deployed. Branch `helper-agent-d`. From your review of the Agent tool (rows 112, 113, 122, 124):

- **A message to a running helper arrives now** (as the reference's 2.1.317): Coder no longer waits for the helper to finish.
  The helper reads it at its next step; if it was waiting on a long command, that command moves to the background and keeps
  running. A message that lands just as it finishes is not lost: the helper picks it up and goes on.
- **A helper's worktree is not deleted while something still works in it** (2.1.311): helpers it started, or its own
  background commands. It is removed once they end, if it is still clean.
- **Helpers are told not to hand their whole task to another helper** (2.1.203); they may still hand off parts.
- **A fork can never leave Plan mode** (2.1.285): it never gets the "exit plan" tool, and a call is refused. Only the main chat
  leaves Plan, with your OK.
- **The "Allow this site?" card says which helper asks** ("Asked by the helper: …") when a helper's command wants the site.
- **/doctor's "two helpers with one name" is now a normal message**, not yellow (your decision).

Tests: `coder/test/helpers-agent-d-1207.test.mjs` (AD1-AD11, two in the browser).

## 2026-12-07: Blocking helpers now really blocks them

Not merged or deployed. Branch `helper-agent-deny`. A builder found that a rule blocking `Agent` did nothing: helpers still
started, in Manual, Plan and Auto.

- **Why:** Coder threw away any rule it could not read, and it had no reading for a plain `Agent` (or `Agent(*)`, or `Task`,
  the old name), nor for `SendMessage` or `ListAgents`. So the rule never reached the check. Also, a workflow's helper steps
  ignored the Tools page's Never and Ask on Agent.
- **Now, as the reference app does:** a plain `Agent` block takes the helper tool away and refuses any call; `Agent(Explore)`
  blocks only that kind of helper; Ask shows a card before a helper starts; Always allow runs it. A workflow's helper steps
  follow the same choices. Blocking SendMessage or ListAgents takes that tool away.
- Tests: `coder/test/agent-deny-1207.test.mjs`.

## 2026-12-07: helpers, five items from the review

- A helper Coder is waiting for now has "Run in background" (and Ctrl+B): Coder carries on, the helper keeps working and reports when done.
- Coder gets a reminder to check on helpers still running in the background, every 10 minutes by default. Settings → Helpers → "Check on running helpers every" picks 5 min, 10 min, 30 min or 1 hour. It never starts a turn by itself.
- /doctor warns when two helper types in one folder have the same name, and says which one is used.
- /context lists the custom helper types and where each came from (Project, Personal, Plugin).
- Ctrl+X Ctrl+K stops all running background helpers; press it twice within 3 seconds. It is in /help.

## 2026-12-07: Auto is back in local chats (Manual | Plan | Auto)

Not merged or deployed. Branch `helper-auto`. You asked today to bring Auto back the way the reference app does it. This
undoes part of the 2026-12-04 decision (one switch, Manual or Plan).

- **The switch** under the message box now has three options: Manual, Plan, Auto. Ctrl/⌘+Shift+M goes Manual → Plan →
  Auto → Manual. The new-chat screen has the same switch. If Settings turn auto mode off, Auto is not shown.
- **What Auto does:** no approval cards for routine actions. Before an action runs, a safety check (a second Grok call)
  looks at it and blocks risky ones: downloading and running scripts, force pushes, deleting things that were there before,
  sending secrets out, and the rest of the reference app's list. A blocked step shows "Blocked by auto mode" with the reason,
  and Coder carries on with other work. After 3 blocks in a row or 20 in all, you get an approval card instead.
- **Your rules still win:** a deny rule or a tool set to Never on the Tools page is refused first, with no check.
- **Helpers:** the check also looks at a helper's task before it starts, and at its report when it finishes. A flagged
  report still reaches Coder, with a security warning in front.
- **Cost:** each check is one Grok call (low effort, no tools), counted in the chat's usage. Plan and Manual make no
  checks.
- **Scheduled tasks** work as before. The sandbox's "run without asking" is separate; in Auto the check still looks at
  commands.
- **Tests:** `coder/test/auto-local-1207.test.mjs` (runner with a stand-in model and checker, and the page in a browser).

## 2026-12-07: helpers (the Agent tool), six decisions from your review

Not merged or deployed. Branch `helper-agent-a`.

1. **Agent names in any spelling.** "Code Reviewer", "code_reviewer" and "CodeReviewer" all start the `code-reviewer` helper, as in the reference. An exact name still wins; if a spelling fits two helpers equally, Coder refuses and names both.
2. **No helper type, no helper.** When Grok asks for a helper without saying which type, it is now refused ("subagent_type is required", with the list of types) and Grok tries again with one, as in the reference. Before, Coder quietly used general-purpose. To compare the two live, set `CODER_SUBAGENT_TYPE_FALLBACK=1` (your computer's variables, or `env` in a settings file) and the old way comes back.
   - **2026-12-07, corrected:** that decision rested on a wrong description of the reference. The reference actually uses general-purpose when no type is given, and refuses ("subagent_type is required: the general-purpose agent is not available in this session", with the list) only when general-purpose isn't available, e.g. the agent the chat runs as allows only certain helpers. You switched Coder to that real behaviour. The strict refusal stays as a switch for comparing: `CODER_SUBAGENT_TYPE_STRICT=1`. `CODER_SUBAGENT_TYPE_FALLBACK` is gone.
3. **Stuck helpers are stopped.** Any helper running in the background that shows no progress for 10 minutes is stopped, and the main chat is told "Agent stalled: no progress for 10 minutes". Before, only workflow helpers had this. A long command or a card waiting for you doesn't count as stuck. `CODER_ASYNC_AGENT_STALL_TIMEOUT_MS` changes the time.
4. **No limit on how many helpers.** The limit of 10 helpers per message (30 for /batch) is gone, as you decided ("switch to no limit"); the earlier note that kept it "to limit Grok spend" no longer applies. Only "20 at the same time" stays; more wait their turn.
5. **Rewind leaves helpers' changes alone,** as in the reference: going back restores only the files the main chat itself changed. A helper's changes to other files stay (use git to undo them). The main chat's own restore points are unchanged.
6. **The commit credit line names the model:** `Co-Authored-By: Coder (Grok 4.7) <coder@gofarther.dev>`, the model that actually ran (a helper's own model on a helper's commits). Your `attribution` settings still change or hide it as before.

- **Tests:** `coder/test/agent-owner-1207.test.mjs` (one test per decision), and the older tests updated.

## 2026-12-07: an "investigations" list

A new file, `docs/investigations.md`, keeps questions to look into later. First one: which jobs Claude Code hands to a
different model (helpers, Explore, code-review helpers, auto mode's checker, plan mode and so on), for when Coder has
more models than Grok.

## 2026-12-07: a "future changes" list

A new file, `docs/future-changes.md`, keeps ideas for later in plain English. First entry: Rewind could list every
change a helper made and let you pick which to undo. For now Rewind is to follow Claude Code (a helper's changes are
not undone); that is on the Agent tool's fix list, not built yet.

## 2026-12-06: Ask cards name a tool the way the Tools page does

Not merged or deployed. Branch `helper-card-names`.

- **The problem:** the live check found the Ask card for renaming a chat said "Coder asks Use rename_chat. Your Tools page says to ask before Coder uses rename_chat.", the tool's internal name, not its Tools page row "Rename chat". The same happened for every tool without its own special card (ListAgents, Page comments, Page data, Role picker, Suggest connectors and so on), and the browser's tools showed names like "get_page_text".
- **Now:** every Ask card and every "set to Never" message uses the tool's row name from the Tools page: "Use Rename chat", "Use Page data", "Use Role picker". Browser tools say their row and the action in words, such as "Browser reading: get page text" or "Browser: tabs context". Tools with their own card (Bash, Edit and others) keep their wording; Pages stays Pages.
- **Tests:** a check that no card or message for any Tools page row tool shows an internal name with underscores, plus a browser test that draws each of those cards on the real page.

## 2026-12-06: /help

Not merged or deployed. Branch `helper-help`.

- **What it does:** typing `/help` (in a chat, or on the new-chat screen before a chat starts) opens a Help window, in the same style as the /mcp and /sandbox windows. Nothing goes to the AI.
- **In it:** a search box; the commands you can type, in groups (Chat, Background work, Code and review, Settings and pages, Pages Coder makes), each with the same one line as the / list. The list is taken from the / list itself, so the two always match. In a chat, the folder's own skills and workflows are shown apart under "Skills".
- **Keyboard shortcuts:** only the ones the page really has: Enter, Shift+Enter, Ctrl/Cmd+Enter, /, @, !, Tab, Esc, Esc twice, Space for voice (when voice is on), Ctrl/Cmd+Shift+M for Plan, Ctrl+B, the approval card's keys, the feedback draft's 1/2/0, the diff's comment keys, and in the desktop app the terminal and browser keys.
- **Links** to the Tools page, the Skills page and Settings. Esc closes the window.
- **Tests:** `coder/test/help-1206.test.mjs` (the list equals the / list exactly, no turn starts, search, Esc, dark).
- **2026-12-06, later (branch `helper-help-list`):** the owner chose one list sorted A to Z, like the reference, instead of the groups. Coder's commands are now one A–Z list (each with its one line) with no group headings; in a chat the folder's skills and workflows follow under "Skills", also A to Z. Search, shortcuts and links are unchanged, and the list still equals the / list. The test now checks the single A–Z list and that no group headings are left.

## 2026-12-06: the app's own ripgrep is really used now (fix after the live test)

Not merged or deployed. Branch `helper-rg-fix`.

- **The problem:** today's change gave the desktop app its own ripgrep, but the live test found Grep and Glob never used it. Each search runs in its own small program, and only the main runner had been told where the app's ripgrep is (and whether USE_BUILTIN_RIPGREP=0 was set). So searches still looked only on the computer's PATH, and failed with "ripgrep not found" on a computer without it. The message also wrongly said "this app has no ripgrep of its own".
- **Now:** the runner hands its choice (the app's ripgrep and the USE_BUILTIN_RIPGREP switch) to every Grep and Glob search, in the main chat and in helpers. The "not found" message now says which case it is: the app's ripgrep could not start, it is missing, USE_BUILTIN_RIPGREP=0 turned it off, or there is none.
- **Tests:** a stand-in ripgrep that is not on PATH is found by the real search program; USE_BUILTIN_RIPGREP=0 is honoured there; a helper's search carries the choice too.

## 2026-12-06: Grep and Glob work on a normal computer (the app brings ripgrep), and Windows chats have them

Not merged or deployed. Branch `helper-ripgrep`.

- **The problem:** Coder's Grep and Glob need a program called ripgrep. The desktop app didn't include it, so on an ordinary Mac or Windows PC those searches would fail. And Windows chats never got Grep and Glob at all, though the reference app gives them to Windows by default.
- **Now:**
  - The desktop app brings its own ripgrep (version 14.1.1, the official files from the ripgrep project, checked against fixed checksums when the app is built). Coder uses that one first and the computer's own second. Setting `USE_BUILTIN_RIPGREP=0` (the reference app's switch) uses the computer's own.
  - With neither, a search says plainly that ripgrep is missing and how to fix it.
  - A local chat on Windows has Grep and Glob from the start, like the reference. Mac and Linux chats still search through the shell, like the reference. Set Grep or Glob to Never on the Tools page to take it away.
- **Size:** the Mac app grows about 9.5 MB unpacked (about 4 MB in the download); Windows about 5.4 MB (about 2 MB in the download).
- **Needs a new desktop build** (the build button) for the app to carry ripgrep. Until then, and in apps already installed, Coder uses the ripgrep on the computer, as before. The Windows Grep/Glob change and the clearer message arrive over the air with the agent code.

## 2026-12-06: /plan and typed names for buttons and pages (/diff, /config, /skills, /hooks, /copy, /artifacts, /fork, /feedback)

Not merged or deployed. Branch `helper-typed-cmds`.

- **The bugs (live check today):** `/plan` in a local chat said "Unknown command" and was missing from the / list; things that are only buttons or pages had no typed name; the /permissions line said "Auto or Plan"; and typing / on the new-chat screen showed no list at all.
- **Now, in a local chat** (none of these calls the AI, except `/plan` with a task, which sends the task):
  - `/plan` turns the Plan switch on. `/plan fix the login bug` turns it on and sends "fix the login bug" as your message, in Plan.
  - `/diff` opens the Changes card's diff view, or says "No changes".
  - `/config` (also `/settings`) opens Settings. Typed settings such as `/config theme=dark` are not supported: it just opens Settings.
  - `/hooks` opens Settings with Advanced open and the hooks box ready to type in.
  - `/skills` opens the Skills page. `/artifacts` opens the Pages page.
  - `/copy` copies Coder's last answer; `/copy 2` the one before it, and so on.
  - `/fork task` is `/subtask task` under the reference app's name: a background helper with this conversation (that one does use the AI, as /subtask always has).
  - `/feedback` opens the newest feedback draft Coder wrote, ready to review and send; with none, it says so. Coder has no report form of its own.
  - Not added: `/bug`. In the reference app it is no longer another name for /feedback; it opens a new bug-report form, which Coder doesn't have.
- **The /permissions line** now says "Open the permission rules: allow, ask and deny (the mode is Manual or Plan)".
- **The new-chat screen:** typing / shows the list (Coder's own commands), with arrow keys, Enter, Tab and Esc as in a chat. `/config`, `/settings`, `/skills`, `/hooks` and `/artifacts` open their page without starting a chat; `/plan` turns Plan on; `/plan task` starts the chat in Plan with the task as its first message. Other commands start the chat and run there, as before.
- Tests: `coder/test/typed-cmds-1206.test.mjs`.

## 2026-12-06: Your account's skills now work in local chats; the / list stays fresh

Not merged or deployed. Branch `helper-skills-reach`.

- **The bugs (live check today):** a skill added from Skills > Discover ("Yours") said "Unknown command" in a local chat, and never loaded by itself; the same for skills of plugins installed in your account. And a skill added during a chat (a new SKILL.md, or Add on the Skills page) was "Unknown command" until some other message had run.
- **Why:** a local chat's runner only sent this computer's own plugin skills with each message; your account's skills were only ever sent by the old cloud route. The / list only came from the last message's skills step.
- **Now:**
  - Before each message, and when the Skills page lists a chat's skills, the runner asks Coder's server for your account's skills (no AI call). If the server can't be reached, the message still runs, just without them.
  - Same names as before: a folder or personal skill with the same name wins over a "Yours" one, which then still runs as its full synced name. If a plugin on this computer and one in your account give the same skill name, this computer's wins.
  - The chat asks its runner for the skills again when it opens, when you type /, after Add or Remove on the Skills page, and when you leave that page. It never starts the runner and never calls the AI for this.
  - A /name the page doesn't know yet is checked with the runner first; if the runner knows it, it runs.
  - Skills page: a plugin skill's text no longer shows its --- header block, and the subtitle now also mentions plugins turned on for this computer.
- Tests: `coder/test/skills-reach-1206.test.mjs`.

## 2026-12-06: Tools page only tools, Skills page only skills

Not merged or deployed. Branch `helper-tools-vs-skills`.

- **Your words:** "in tool page only put tools, and on skills only skills". A tool is an action Coder can call (Read, Bash, Agent, Skill ...); a skill is a recipe Coder follows, run as /name (/batch, /simplify, /run, /verify ...).
- **The check:** every row on the Tools page is a tool a local chat really has (27 rows). The GitHub rows (push, pull request, review, auto-fix), Install plugin, Save skill, connector rows and the old cloud-only tools were already not shown. Every row on the Skills page (both tabs) is a skill; Coder's own commands like /sandbox, /memory and /mcp are never listed there.
- **Changed:** a short line under each title. Tools: "Actions Coder can take. Choose what it asks before using each." Skills: "Recipes Coder follows. Type / and a skill's name to run one." The Skill row on the Tools page now says it is "The tool that loads a skill", and its "!" points to the Skills page.
- Nothing about asking or saved choices changed: a choice you saved on a hidden row still applies.
- **Then, your answers:** the Tools page group "Skills" is now "Loading skills". And every tool a local chat really has now has its own row (41 rows), each working like the others (Ask, Always allow, Never):
  - Web: Browser reading (Always allow), Browser plan (Always allow), Browser recording (Ask). Uploading a screenshot into a page joined the Browser row.
  - Helpers: ListAgents (Always allow). Sharing: Page comments (Ask), Page data (Ask).
  - Loading skills: ListSkills, SearchSkills, SuggestSkills (all Always allow).
  - Plugins and connectors (new group): ListPlugins, SearchPlugins, Role picker, Suggest connectors (all Always allow: they only look or show a card).
  - Other: Rename chat (Ask).
  - Install plugin and Save skill stay hidden. The helper's hand-off tool has no row (only helpers use it; turning it off would break them).
  - New Ask rows (Browser recording, Page comments, Page data, Rename chat) now ask first where they ran without asking before.
- Tests: `coder/test/tools-vs-skills-1206.test.mjs`.

## 2026-12-06: Skills page: your own ~/.claude skills tagged "Personal"

Not merged or deployed. Branch `helper-skills-fix`.

- **The bug (live check):** a skill from your own `~/.claude/skills` showed the chat folder's tag ("shop4"), and opening it said "In shop4's .claude folder" with no path or text.
- **Why:** the runner never marked skills from your home folder, so the list called them the folder's own; and for a chat saved before the list said where skills come from, the page guessed "the folder" for anything unknown.
- **Now:** those skills are tagged **Personal** (on this computer, for all your folders), and opening one shows its path from `~` and its text, read-only. **Yours** still means skills saved in your Coder account with Add.
- The page never guesses the folder: an unknown source gets no tag.
- When the Skills page opens in a local chat whose runner is running, it asks the runner for its list again (no model call, never starts a runner), so old chats show the right tags, paths and text. "Its text shows here once a chat in this folder has started" only shows when the runner isn't running.

## 2026-12-05: the Skills page redone like Connectors

Not merged or deployed (pictures first). Branch `helper-skills-page`.

- **Skills now looks like Connectors:** the same title row, **Yours** and **Discover** tabs, a search box and + Add (it opens Discover).
- **Yours** lists every skill the chat can use as a row: an icon, `/name`, one line of description (cut with "…", never mid-word), and a grey tag saying where it comes from: the folder's name (e.g. "shop4") for the folder's own skills, "Yours" for your saved ones, "Plugin", "Built in". The "THIS REPOSITORY" heading is gone, and hints like `<instruction> ·` are no longer at the start of the line.
- **Click a skill** (or Enter) to see it: full description, how to run it (with its hint), where its file is, and its instructions, read-only. Your saved skills have Remove there. "All skills" goes back.
- **Discover** lists the skills you can add, each with Add; once added it moves to Yours.
- The "From your plugins … install a plugin under Plugins" line, which pointed at a page that no longer exists, is gone; the page now says plugin skills come with the plugins you install from a chat's Suggested plugins card.
- The sidebar's "!" marks next to Skills, Connectors and the More pages are now "i": they are info, not warnings.
- The Connectors page no longer shifts sideways when you switch between Yours and Discover (the scrollbar's space is kept).
- To know where each skill comes from, Coder's machine now sends each skill's source, its file and (for the folder's and plugins' skills) the start of its text with the chat's skill list. Older chats show sources worked out on the page.

## 2026-12-05: four small faults of a local chat's page, from today's live check

Not merged or deployed. Branch `helper-page-faults`. Only the page changed (`coder/public/coder.js` and its two style files), so no new desktop build is needed.

**1. The `/memory` row no longer stays above the empty message box.**
- What you saw: after `/memory` + Enter, the `/` list's `/memory` row stayed on screen, behind the Memory box and still there after "Open the Memory page" and "Back to chat".
- Why: when a command is run, the page empties the message box itself. The list above the box was only taken away by typing or by the whole chat being drawn again. `/memory` opens a small box over the chat and draws nothing again, so its row was left behind.
- Now: emptying the box takes the `/`, `@` and `!` lists away with the text, for every command. I checked the others that send nothing to the AI (`/sandbox`, `/mcp`, `/tasks`, `/status`, `/context`, `/permissions`, `/agents`, `/scheduled`): they were already fine, because each draws the chat again; they are now covered by a test too.

**2. The Changes card follows files changed outside Coder.**
- What you saw: a file edited from a terminal, and the card kept its old numbers until you switched chats, while the diff showed the new ones.
- Why: the card only asked again when a chat opened, after a turn or a command, and when the window went from hidden to shown. Typing in another window and coming back does not count as "hidden to shown".
- Now it also asks: when the window gets the keyboard back, when the diff is opened or closed, and every 5 seconds while the chat is on screen (not while a page such as Settings is over it, not while the window is hidden, not while Coder works: a turn already refreshes it when it ends).
- These looks are light: they never start the chat's runner and never wait. When the answer is the same as last time, nothing on the page is touched. When it differs, only the card is replaced: the message box is not drawn again, so your text, cursor and focus stay.
- I found nothing in the reference app's docs on how often its own diff numbers are refreshed, so the 5 seconds is my choice. Say if you want it slower or gone.

**3. The round Browser button no longer sits on the open diff.**
- It sat on the diff's top right corner, beside "File 1 of 5 ×" and over the first lines.
- The earlier fix today (the folder's path under Environment) shortened the rows under the button. The diff is a whole panel, so there is no row to shorten: while the diff is open the button stays just to its left, also if you drag it at the diff, and goes back to where it was when the diff closes. In a narrow window, where the diff takes everything, the button is hidden until the diff closes.

**4. An unsent line comment can be cancelled.**
- Escape did already drop the box, but nothing said so, there was no Cancel, and the keyboard was left on nothing afterwards.
- Now the box says "Enter to add · Ctrl+Enter to send all · Esc to cancel" and has a small grey **Cancel** at its right. After either, the diff stays open and keeps the keyboard, so Escape again closes the diff, as before. Comments you already added stay.

**Tests.** New file `coder/test/page-faults-1205.test.mjs`, in a real browser with a stand-in computer whose git answers the test changes. Each test of a fault fails on the page as it was before.

Pictures at 2x of 3 and 4 are in the session's `page-faults` folder.

**Not done.** Not tried in the desktop app yet: that needs a deploy.

## 2026-12-05: Create PR is off the Changes card, and `/memory` no longer edits a file

Not merged or deployed. Branch `helper-no-pr`. The page changed (`coder/public/coder.js`, its two style files) and the runner on your computer (`coder/container/local-git.mjs`). The desktop app's own files were not touched, so no new desktop build is needed. You decided both today.

**1. The Changes card in a local chat has no GitHub on it.**
- Gone: the **Create PR** button; the box that said "Install the GitHub command-line tool" or "Sign in to the GitHub command-line tool" (with `gh auth login` and the "Install gh" link); the pull request's row under the files (its link "#42 …", its state, "1 of 3 checks failed"); the ⋮ menu with **Auto-fix** and **Merge when ready**, and their "Auto-fix on" / "Merge when ready on" marks; the red line "Create PR stopped at the … step"; the line "Nothing changed since the pull request."
- Gone with them: Auto-fix's own messages in a local chat ("The check … failed on the pull request …", "New review comment on the pull request …") and its look at the pull request every minute. A chat that had Auto-fix switched on before sends nothing by itself now. The old saved switch on a computer (`coder.lprAutofix:<chat>`) is read by nothing.
- Kept, because none of it is GitHub and the reference app's diff view has the same: the card itself ("Changes", "+12 −1", the list of files), the diff that opens from the counts or a file, a comment on any line, "Send N comments" and Cmd/Ctrl+Enter. **Line comments go to Coder as a message, never to a pull request**, so they stay; sent while Coder works they still wait with "Your comments will be sent when Coder finishes."
- The card is still asked for again after each turn, when a chat opens and when you come back to the window. It asks only for the folder's changes now, never about a pull request.
- A folder with no changes shows no Changes card, also when its branch has an open pull request (before, the card stayed up for the pull request alone).
- The card has no commit or discard button and never had one; nothing was added.
- On your computer, the runner's three parts for this are deleted: creating the pull request (make a branch, commit, push, `gh pr create`), reading its status and review comments, and "merge when ready". What is left only reads (`git diff`), and never runs `gh`. **The desktop app's own list still names those three addresses** until its next build; the runner refuses them, so they lead nowhere.
- Not touched: Coder itself can still run `git` and `gh` in a command when you ask it to, and its credit line on commits is as it was.

**2. `/memory` in a chat opens nothing to edit.**
- Before: it listed the files on your computer (`~/.claude/CLAUDE.md`, `CLAUDE.md`, `MEMORY.md` …), and picking one opened a big text box with Save.
- Now: a small box, "What Coder remembers is view only here. To add, change or remove a memory, ask Coder in a chat.", with two choices: **Auto memory: on / off** (as before) and **Open the Memory page** (the view-only page from More, Memory).
- **Why a box and not straight to the Memory page:** `/memory` was the only place to turn auto memory on or off for a folder. Going straight to the page would have left a folder with it off stuck that way. Say if you want the switch somewhere else and `/memory` to open the page at once.
- **One thing you can no longer see from `/memory`:** the instruction files on your computer (`~/.claude/CLAUDE.md`, the folder's `CLAUDE.md`, `CODER.md`). The Memory page shows your personal instructions, your rules and the folder's memories, not those files. `/context` still lists the instruction and memory files Coder loaded.
- The `/` list now says "See what Coder remembers and turn auto memory on or off" (it said "Edit memory files …").
- Gone from the page: the edit box and its styles, and the page's call that wrote a memory file.
- Kept: the runner can still write a memory file when asked (nothing on the page asks; I left it because the desktop app's list and older tests name it), and the desktop app's "save a memory" part is still there, uncalled. Coder's own memory tools are as they were.

**Tests.** `coder/test/local-pr-1203.test.mjs` is rewritten: the tests that pressed Create PR, the menu and Auto-fix now check they are gone, in a real browser where the stand-in computer has an open pull request with a failing check and a review comment waiting (so only the page keeps them away), and on the runner with a stand-in `gh` that must never be run. `LD4` (`local-cmds-1203`) and `LO3` (`leftovers-1205`) now pin `/memory` as view only. Two tests that compared the runner's list of addresses with the desktop app's now allow for the three removed ones.

Before and after pictures at 2x are in the session's `no-pr` folder.

**Still on the page that mentions GitHub (not touched, outside what you asked):** the GitHub card under Plugins, Connectors (with Disconnect) and its tools' step names ("GitHub · Create pull request"); the repository menu and "Saved by repository" on the Memory page; an old cloud chat's "Pull request #N" link in the chat's bar and its messages ("The push to GitHub failed.", "Its branch and pull request stay on GitHub." when one is removed), which a local chat never shows; an empty chat's introduction line "Ask it for a pull request when you're ready"; the Schedule page's "GitHub event (no longer runs)" marks and its webhook help; the share box's "Your GitHub name shows on it".

**Not done.** Not tried in the desktop app yet: that needs a deploy.

## 2026-12-05: the server's every-minute timer is removed

Not merged or deployed. Branch `helper-no-cron`. Only the server's settings changed, so no new desktop build is needed. You said yes to this today ("that is what we had for cloud").

**What was removed.** Cloudflare woke the server once a minute. Everything that wake-up used to do was cloud work, and all of it was stopped on 2026-12-03 and earlier today, so each wake-up did nothing. The settings (`coder/wrangler.jsonc`) no longer ask for it.

**How it is removed, and why it is written this way.** The settings now say `"triggers": { "crons": [] }`: an empty list. That is on purpose. Cloudflare's own page says a deploy with an empty list takes every timer off, and a deploy with the line simply missing leaves the old timer running. So the line must stay, empty. (Cloudflare, Workers, "Cron Triggers": "If the crons property is an empty array then all the Cron Triggers are removed." The Wrangler configuration page says the same: "To disable a Cron Trigger, set crons = []. Commenting out the crons key will not disable a Cron Trigger.") I also read the deploy tool's own code at the version the deploy button uses (Wrangler 4.107.0): it sends the list to Cloudflare whenever the list is there, empty or not.

**All three addresses.** gofarther.dev, test.gofarther.dev and jessica.gofarther.dev all get the same empty list: the two copies' settings are made from the live ones. Each loses its timer the next time it is deployed, not before.

**Kept.** No stored data was touched and no stopped code was deleted. The server's `scheduled` function is still there and does nothing, so a wake-up that arrives while a deploy is going out, or after going back to an older version, is answered quietly and cannot fail.

**The first live deploy is the real test.** I could not try this against Cloudflare from here. What to look for:
- In the deploy log, the end of the "Deploy Coder" step lists what the Worker answers to. Before, it had a line `schedule: * * * * *`. After, that line should be gone and only the three addresses listed.
- In Cloudflare's dashboard: the Worker `gofarther-coder`, Settings, Trigger Events: no Cron Trigger listed.
- If the deploy step fails with "Some triggers failed to deploy for gofarther-coder", the Worker's code has already gone out and only the timer change did not; the old timer then keeps ticking and doing nothing, which is harmless. Run the deploy again, or remove the timer by hand on that dashboard page.

**To bring the timer back.** Put `"crons": ["* * * * *"]` back in that line of `coder/wrangler.jsonc` and deploy. It would still do nothing until the stopped work is switched on again in `coder/worker.js`.

**Tests.** `coder/test/no-cron-1205.test.mjs` (5): the settings have the empty list and not a missing line; both copies get it; the deploy button uses one Wrangler version and no flag that would put a timer back; `scheduled` still exists and touches no storage, makes no call and never fails; the stopped code and the "how to bring it back" notes are there. Three older tests that expected the timer were updated.

## 2026-12-05: the server's code review, @coder replies, auto-fix and page wake-ups are stopped (not deleted)

Not merged or deployed. Branch `helper-stop-review`. Only the server changed, so no new desktop build is needed. The deploy button applies it by itself: no setting, no secret, nothing to press after. You said yes to all of this today.

**What was still running on the server, and what it does now.**

1. **Code review on the server.** It ran two ways: GitHub told the server about a pull request (or someone wrote `@coder review`, or pressed Re-run on the check), and the every-minute timer then ran the review. It called Grok with the server's key, so each review could cost money, and it posted on GitHub as Coder's app.
   - Now: GitHub's news is answered and dropped. No review is queued. The timer does nothing at all on each tick. A review that was already waiting in the queue is left exactly where it is: not run, not marked failed, not removed.
   - The server's "turn Code Review on for a repository" route now answers "Code review on Coder's server no longer runs. Type /review in a chat in the desktop app: it reviews the code on this computer." The page has had no button for it since 2026-12-04. Reading the stored settings still works.
2. **`@coder` in a GitHub comment.** Coder's app used to answer in public: "Coder could not open ...: Cloud chats are paused". Now it stays quiet: no chat, no reply.
3. **Auto-fix from GitHub.** A failed check or a review on one of Coder's old branches still made the server read stored records and call its own paused routes. Now it is skipped before anything is read, written or called.
4. **Page wake-ups.** Each new version of a page that another chat watches wrote a small "wake this chat" record. Nothing has picked those up since 2026-12-03. Now none is written. The notice itself ("this page has a new version") is still kept for the watching chat. When Coder lists the pages a chat watches, it no longer says a new version "wakes this chat".

**Kept, untouched.** Nothing was deleted and no stored record was changed.
- Each repository's Code Review setting, each pull request's review state, and any review waiting in the queue.
- The records of old @coder jobs and their GitHub threads, the branch records, the auto-fix watch records.
- Old page wake-up records already written.
- **`/review`, `/code-review` and `/security-review` in a local chat work as before.** They run in your own chat on your computer and never used the server's review. Tested.
- The local Auto-fix switch on a local chat's pull request is the desktop app's own (your own `gh`) and is not touched.

**The every-minute timer.** Nothing needs it any more. I left it in the settings on purpose: a tick that does nothing costs nothing, and removing it is a change to the deploy that I could not try for real from here. Say the word and it can be taken out.

**Still running on the server, on purpose, and what it costs.**
- **Local chats' Grok calls.** The desktop app sends each of your chat's model calls through the server so the key stays there. That is the product; it costs what you use.
- **`/btw`** in a local chat: one Grok call, only when you ask.
- **"Ask Coder" from inside a published page**: one small Grok call per question, only for signed-in people the page is shared with, at most 20 an hour per page.
- Sign-in, your settings, Recents, pages, connectors. No model calls.
- The door a cloud machine used for its own model calls is still in the code, but it only opens with a pass made when a cloud job starts, and none can start. Not changed.

**How to turn each back on** (all in code, then a deploy; none needs stored data fixed, because nothing was changed):
- Code review: in `coder/worker.js`, `scheduled` passes `cloudPaused: true` to `everyMinute`; change it to `false`. And in `coder/src/coder-routes.mjs`, the GitHub webhook route passes `cloudPaused` to `handleWebhook`; stop passing it. Reviews then run again with the stored settings. The settings route follows the same flag.
- `@coder` replies and auto-fix from GitHub: the same webhook line. They also need cloud chats back to do anything useful.
- Page wake-ups: they need cloud chats back and the timer running `runPageWakes` again; the records are written again as soon as the pause flag is off.

**No button on the page to decide about.** I looked for any control whose only job is one of the stopped things. There is none: the Code Review setting left the page on 2026-12-04, and the Auto-fix switch that is left belongs to local chats.

**Found on the way, not changed (outside this job).** A notice about a watched page is stored for the watching chat, but only a cloud chat's next message ever picked notices up. A local chat never receives them, so they wait in storage (capped per chat). Coder's "this chat now watches the page ... leaves a notice with the next message" is therefore not true for a local chat yet. Tell me if you want notices handed to local chats.

**What I could not tell from the code.** How many repositories have Code Review switched on, whether a review is waiting in the queue, and whether GitHub is still sending news. That is in the live storage and on GitHub, which I did not read. GitHub will keep sending its news to the server until the app's events are unticked on GitHub; each one is now answered and dropped.

**Tests.** `coder/test/stop-review-1205.test.mjs`, 8 checks. Each compares the whole storage before and after and counts every call that leaves the server (none to the model, none to GitHub): the timer with a review waiting; eight kinds of signed GitHub news through the Worker; the same news without the stop, to show what it did until today (a check posted, the public "could not open" reply, the paused routes called); each part refusing on its own; the settings route; a watched page's new version (notice kept, no wake record); `/review` in a local chat; and that a deploy applies it with the timer still in the settings. `stop-cloud-tasks-1205` and `local-everything-1204` were updated where they pinned the old timer.

## 2026-12-05: three leftovers taken off the page (bypass switch, Connect GitHub, Memory's Edit)

Not merged or deployed. Branch `helper-leftovers`. Only the page changed (`coder/public/coder.js`), so no new desktop build is needed. You said yes to all three today.

**1. Settings: the "Allow bypass permissions mode" switch is gone.**
- A local chat has one switch, Manual or Plan, and what Coder asks before using is set per tool on the Tools page (Ask, Always allow, Never). The switch added a mode that no menu offers any more.
- Gone with it: the "Use Bypass permissions in this chat?" box, the mode itself in the page, and the flag the page sent with every message.
- "Show files commands change" said "Off, only in Bypass permissions". It now says: "On, the files a command changed show under its step, in Manual and in Plan. Off, they are not shown."
- **One thing the switch did still do:** a scheduled task saved with "Bypass permissions" before 2026-12-04 ran in that mode when the switch was on. Such a task now runs in Manual, and its form shows Manual. If you have one, set the tools it needs to Always allow on the Tools page.
- Kept: the runner on your computer still knows the mode and still refuses it unless a message carries the flag. The page never sends the flag now, so it can't be reached from the app. I left the runner alone because about 20 tests use that mode to run commands without cards. The old saved choice on a computer (`coder.allowBypass`) is read by nothing.

**2. Connect GitHub: nothing on the page asks for it.**
- What I found: on `main` the button was already unreachable. Since 2026-12-04 the page never switches to the "Connect your GitHub" screen, and after Disconnect the app carries on with no button. I checked it in a browser before changing anything. If you saw the button today, it was in a copy from before that deploy.
- Removed all the same, so it can't come back: the "Connect your GitHub" screen and its button, the wiring of the old "Connect GitHub again" button, and the page's call that starts GitHub's sign-in.
- Kept: Disconnect on the GitHub card (Plugins, Connectors, GitHub). It is the only way to disconnect.
- Two lines of words changed, because they promised a way back that isn't there. The "Disconnect GitHub?" box said "chats lose GitHub access until you connect again"; it now says "Chats on your computer don't use it, and it can't be connected again from here." The card said "it can't be removed, only disconnected"; it now says "Once disconnected it leaves this list."
- **So Disconnect is one-way on the page now.** Nothing on the server was touched: the sign-in routes, the stored tokens and the return from GitHub's sign-in are all still there, so a button can come back later.
- Kept, and not the same thing: Create PR in a local chat still says "Sign in to the GitHub command-line tool" when `gh` on your computer isn't signed in. That only shows after you press Create PR. Say if you want that gone too.

**3. Memory page: the Edit button is gone. The page is view only**, as you decided on 2026-12-02. The button came back on 2026-12-04 for a folder's memories. Nothing else on the page changed (the two tabs, search, the Folder menu, "Saved by repository"). There were no delete or forget buttons to keep.
- Kept: `/memory` typed in a local chat still opens a file to edit, and Coder still changes memories when you ask in a chat. Say if `/memory`'s editing should go too.
- The desktop app still has its "save a memory" part. Nothing calls it now. Taking it out needs a new desktop build, so I left it.

**Tests.** New: `coder/test/leftovers-1205.test.mjs` (8 checks; 5 in a real browser, and they fail on the page as it was): Settings on a computer that had the switch on, a message with no bypass flag, Disconnect and then every place a button could be, and the Memory page with the app's reader and through the chat's runner. Updated for the new page: AX5 and AX5b (`auditfix-1204`), NC8 (`no-cloud-1204b`), L-ops-20 (`m10-page`), `batch19`, LE11 and LE12 (`local-everything-1204`), MP1 (`memory-page-1201`).

Before and after pictures at 2x are in the session's `leftovers` folder.

**Not done.** Not tried in the desktop app yet: that needs a deploy. Three small style rules for the removed GitHub screen are still in `coder.css` and draw nothing.

## 2026-12-05: The sandbox's words, four small fixes from the live test

- **Strict mode.** When Coder asked to run a command outside the sandbox and Strict was on, the step showed a line written for the AI, in amber under "The sandbox blocked:" (it named an internal setting, said "the owner" and "Do not ask again"). Now the person sees one plain grey line under the command: "Strict sandbox mode is on, so this ran inside the sandbox." Nothing is listed as blocked, because nothing was. The AI still reads its own instruction in the command's result, word for word as before. Older chats that saved the old line show the new one in its place.
- **One name for the third mode.** Settings said "On, run without asking"; the /sandbox panel said "On, run sandboxed commands without asking". Both now use the panel's words. It fits in the Settings dropdown.
- **Settings no longer contradicts itself.** The top line said "For all your chats" above a Sandbox section that is for one folder. In the desktop app the top line is now "For all your chats, except the Sandbox section, which is for this chat's folder only. Changes save on their own." and the section's heading is "Sandbox, for this chat's folder only".
- **No empty leftovers in the settings file.** Removing the last allowed site left an empty `"network": {"allowedDomains": []}` in `.claude/settings.local.json`. The empty list is now dropped, and `network` with it when that was all it held. Anything else in the file stays as written.
- Looked at the other sandbox lines a person sees (the cards, the panel, the mark, the "Saved: …" lines, the settings problems): none speaks to the AI or names an internal input. One thing left as it is, for the owner to decide: a blocked site reads "The sandbox blocked: The connection to example.org:443 was blocked: …", which says "blocked" twice.
- Tests: SF3d and SF7b (runner, scripted model), SC11c (the file), SP5b and SP6 (browser). Not deployed, not tried live yet.

## 2026-12-05: Coder's credit line on the commits it makes on your computer

Not merged, not deployed, not tried in the desktop app yet. Branch `helper-credit`. Only the agent's code changed (`coder/container/server.mjs`, `coder/container/coder-agent.mjs`); the page did not, so there is no screenshot.

**What you said yes to.** When Coder makes a commit for you in a local chat, the commit says Coder helped, the way Claude Code's commits name it as co-author.

**The exact default.** Every commit Coder makes now ends with these two lines:

```
Co-Authored-By: Coder <coder@gofarther.dev>
Coder-Chat: https://gofarther.dev/?chat=<the chat>
```

The first line is new today. The second (the chat's link) was already there since 2026-12-04. A pull request Coder opens ends with `Made with Coder: <the chat's link>`, as before. To change the wording of the first line for everyone, it is one line in `coder/container/server.mjs`: `CODER_CO_AUTHOR`. The address is the one Coder's cloud commits were made with; say if you want another (for example `noreply@gofarther.dev`).

**How a person changes it or turns it off** (the same setting names as Claude Code, in `~/.claude/settings.json`, or the project's `.claude/settings.json` or `.claude/settings.local.json`; the project's files win over the person's own):
- `"attribution": false` turns everything off: no lines on commits, none on pull requests.
- `"attribution": { "commit": "" }` removes the co-author line. `"pr": ""` removes the pull request line. Their own text in place of the empty one replaces it.
- `"attribution": { "sessionUrl": false }` removes the chat link.
- `"includeCoAuthoredBy": false` (the older switch) turns both off, unless `commit` or `pr` is set.
The file is read again with every message, so a change works in a chat that is already open.

**What it does not touch.** Commits you make yourself with `!` get nothing added. The line is added once, never a second time, and Coder is told not to rewrite your commits to add it. If your CODER.md, CLAUDE.md, AGENTS.md or memory says something else about credit lines, that wins (Claude Code tells its model the same).

**Fixed on the way.** `includeCoAuthoredBy: false` together with only `attribution.pr` set used to hide the commit lines; Claude Code ignores the old switch once `commit` or `pr` is set, and Coder now does too.

**Different from Claude Code, for you to decide.**
- Claude Code's line names the model ("Claude Sonnet 5"). Coder's says "Coder", not Grok.
- Claude Code adds the session link only in cloud and Remote Control sessions, not in a plain local one. Coder adds the chat link in a local chat (since 2026-12-04). Say if you want it gone by default.
- Claude Code's pull request line is "Generated with [name](link)". Coder's stays "Made with Coder: <chat link>".
- The Create PR button on the Changes card makes its own commit ("Changes from Coder") when there are uncommitted changes. That commit gets no credit line: you press that button, the AI does not write it. Say if you want the line there too.
- No Settings control. Claude Code has none for this either (it is a settings file key), so I added none.
- Claude Code also reads the setting from an organization's managed settings. Coder has no managed settings on a computer, so that part is not there.

**Tests.** `coder/test/credit-local-1205.test.mjs`, 5 checks through the real local runner with a made-up model (no paid call) that commits with exactly the lines it was told: the default and a real commit's trailers; every way to change it or switch it off, from each of the three files; a `!` commit; a helper's commit; the wording. Yesterday's check (`bash-local-1204.test.mjs`, BL5) was updated for the new default.

## 2026-12-05: the old cloud scheduled tasks are stopped (not deleted)

Not merged or deployed. Branch `helper-stop-cloud-tasks`. Only the server changed, so no new desktop build is needed; the deploy button applies it by itself (no setting, no secret, nothing to press after).

You said yes to stopping the scheduled tasks made for cloud chats before 2026-12-03, the ones an earlier check called "still ticking on the server".

**What "ticking" really was.** I read the code before changing it.
- The server's every-minute timer had already stopped running these tasks on 2026-12-03, the day the cloud machines went. Since then it only looks for code reviews GitHub asked for. So no task was being started every minute, no chat was opened, the model was not called and nothing was spent.
- Three side doors were still open, though. Each one tried to start an old task, failed because there is no machine, and then wrote a "failed" run into the task's stored record:
  1. **The task's web address.** A task could have a web address with a token. Any outside service still calling it got "The run could not start", and a failed run was added to the record each time.
  2. **A GitHub event.** Old tasks set to run on a pull request or a push were still looked up on every piece of GitHub news for their repository, tried and marked failed.
  3. **The server's own Schedule route.** "Run now", make, copy, turn on, edit and "make a token" still worked for anyone calling the server directly. The page has had no buttons for them since 2026-12-03.
- Gloopy's old web addresses had the same fault: a call was answered "queued" and added to Gloopy's stored waiting list, which nothing ever runs.
- The stored tasks also still say "on" with a next run time. That is only what is written down; nothing reads it to run them.

**Now.**
- All four doors answer at once that cloud tasks no longer run ("Cloud scheduled tasks no longer run. Use Schedule in the desktop app: its tasks run on this computer."). They do it before reading or writing anything.
- The every-minute timer is as before: it never reads the old tasks. A test now holds that in place.

**Kept, untouched.** Nothing was deleted and no record was changed.
- Your old cloud tasks, with their names, instructions, times and run history. Schedule → "Old cloud tasks (N): they no longer run →" still lists them.
- Their web addresses and tokens, their GitHub event lists, the "next run" markers.
- Each cloud chat's scheduled prompts and loop wake-ups, and Gloopy's schedules and web addresses.
- Turning an old task off and Delete in that list still work, because those are your own clicks.

**Still running on the server, on purpose.**
- The every-minute timer stays for code review: when GitHub says a pull request was opened on a repository with review switched on, the review runs on the server. It needs no machine. It does call Grok. Tell me if you want that stopped too.
- "Scheduled on this computer" is the desktop app's own. Its tasks are kept in a file on your computer and never on the server, so this change cannot touch them. Each run is a new local chat, which works as before (tested).

**Found on the way, not changed (outside this job).** A comment with @coder on GitHub is still answered by Coder's app with "Coder could not open … Cloud chats are paused". Say the word and I'll make it stay quiet.

**If you ever want the old records deleted.** Not built and not run; it needs your word. Two ways:
- One task at a time: Schedule → Old cloud tasks → Delete. That removes the task and its web addresses.
- Everything at once: a button like "delete cloud chats" would have to be made for it. It would remove, for each account, `triggers.json` (the tasks and their run history), and the small markers under `coder/trigger-due/`, `coder/trigger-hooks/`, `coder/trigger-gh/` and `coder/cron-due/`. The scheduled prompts inside cloud chats (`crons.json`) go when those chats are deleted with the existing "delete cloud chats" button.

**What I could not tell from the code.** How many old tasks there are, whether any has a web address or a GitHub event, and whether anything outside was still calling them. That is in the live storage, which I did not read.

**Tests.** `coder/test/stop-cloud-tasks-1205.test.mjs`, 8 checks. Each one compares the whole storage before and after: the every-minute timer with an overdue task, a call to a web address with its right token, a signed GitHub event, every refused action on the Schedule route, Gloopy's web address, that listing, turning off and Delete still work, and that a local chat is still made. Three of them also show the old behaviour on a copy first (the task would have run, or a failed run would have been written).

## 2026-12-05: the `/` list no longer pushes the whole window up

Not merged or deployed. Branch `helper-slash-height`. Only the page changed (`coder/public/coder.css`, `coder/public/coder.js`), so no new desktop build is needed.

**What was wrong.** Type a bare `/` in a chat's box and the list of commands was drawn at its full height: 46 commands, 2066 px, in an 860 px window. The page itself scrolled 1415 px to keep the box in view, so the sidebar, the title bar and the chat went off the top, and the first 30 or so commands could not be seen. It came back as soon as a letter made the list shorter.

**Why, and since when.** The list sits above the box as an ordinary part of the page, and it never had a height limit (the rule is from 2026-11-05, the day the `@` list was made). Nobody saw it while the list was short. It grew: 3 commands on 2026-11-17, 18 on 2026-11-24, 24 on 2026-12-01, 34 today, plus the folder's skills. Past about 15 rows it is taller than the room above the box in an 860 px window, so this has been there since around 2026-11-24. It is not the desktop app's doing: a plain browser does the same.

**The `@` list has the same rule.** It holds at most 13 rows (8 files and 5 helper types), about 450 px, so it only overflowed in a small window. It is fixed by the same change. The `!` popup is one line and was never affected.

**Now.**
- The list is at most 45% of the window's height, and never more than the room there is above the box (the page measures that, for a short window).
- The rest scrolls inside the list. The page behind never scrolls for it, and the mouse wheel at the end of the list does not move the page either.
- Up and Down keep the picked row in view: the list moves just enough to show it, round from the last row to the first and back. Tab, Enter, Esc and a click work as before.
- When the page redraws itself while the list is open, the list stays where you scrolled it.

**The small arrows at the right of the box with `! npm test` in it.** They were the box's own scrollbar. In shell mode the text is 13.5 px and each line came to 20.25 px; the box is sized in whole pixels (28), so a quarter of a pixel was left over to "scroll", and Linux draws that as two little arrows. The line is 21 px now, the same as the plain box, so there is nothing to scroll and the box no longer shrinks by a pixel when `!` is typed. I could not make the arrows show on my side (my test browser hides scrollbars), so this one is fixed from its measurements and wants a look in the desktop app.

**Tests.** `coder/test/slash-height-1205.test.mjs`, 7 checks in a real browser (they fail on the page as it was): `/` at 1280 x 860, arrowing to the last row and round again, the wheel, `@`, a 640 x 520 window, an empty chat, a 340 px high window, and the `!` box. Before and after pictures are in the session's `slash-height` folder.

**Not done.** Not tried in the desktop app yet. In a window under about 330 px high the page is already a little taller than the window with no list open; that is a different thing and I left it.

## 2026-12-05: the `!` popup goes away once you type the command

Not merged or deployed. Branch `helper-bang-popup`. Only the page (`coder/public/coder.js`) changed, so no new desktop build is needed. You said "Ok fix" to the fault written at the end of the entry below.

**What was wrong.** Type `!` and the popup shows ("Runs a command on this computer yourself; Coder then answers what it printed. For example: ! npm test"). Go on typing ` npm test` and the popup stayed over the box until the page was next drawn.

**Why.** After each key the box asks "was a popup showing just now?" to decide whether to redraw. It asked that question about the new text, not about what was on screen. With `! n` in the box the answer was "no popup", so nothing was redrawn and the old popup stayed.

**Now.**
- The popup shows for a bare `!` (a space after it still counts).
- It goes with the first letter of the command, and comes back if you delete back to the bare `!`.
- The line under the box ("Shell mode: runs this command on this computer, then Coder answers what it printed · Tab completes") stays the whole time, as before.
- The popup is put in and taken out on its own. The message box is not redrawn while you type after a `!`, so the cursor, the focus and every typed letter stay where they are. (Before, typing the bare `!` redrew the whole box.)

This is how Claude Code's `!` mode does it: its hint is for the bare `!`.

**The same fault in the `/` list, fixed by the same line.** Type `/compact` and then ` now`: the list of commands stayed over the box. It was the same question asked the same wrong way, so the one fix covers it. Now the list goes. The `@` file list was not affected. This goes a little past the `!` popup; say so if you want it taken back out.

Tests (`coder/test/bang-local-1205.test.mjs`): BL11 types in the real page in a browser: `!`, a command, the cursor in the middle, deleting back, pasting, and `/compact now`. It fails on the page as it was. BL12 holds the fix in the page's code.

Pictures: the bare `!` with its popup, and `! npm test` with no popup and the line under the box still there.

## 2026-12-05: the two hints for `!` now say the same thing

Not merged or deployed. Branch `helper-bang-hint`. Only the page (`coder/public/coder.js`) changed, so no new desktop build is needed.

With `!` typed in the message box, two hints disagreed:
- The popup above the box said "Runs a command on this computer yourself, without the AI."
- The line under the box said "Shell mode: runs this command on this computer, then Coder answers what it printed".

The second is what happens: your command runs with no Allow card and outside the sandbox, and then Coder answers with what it printed in front of it.

Now the popup says: **"Runs a command on this computer yourself; Coder then answers what it printed. For example: ! npm test"**. The line under the box is unchanged. The sandbox panel's line ("A command you type yourself with ! runs outside the sandbox") is unchanged too. The old words were nowhere else: not in the README, not in the paused cloud path.

Tests (`coder/test/bang-local-1205.test.mjs`): BL9 holds the popup's new words in the page's code, and BL10 types `!` in the real page in a browser and reads both hints off the screen.

**Seen while testing, not fixed (outside this wording fix): the popup stays on screen after you go on typing.** Type `!` and the popup shows; type ` npm test` after it and the popup should go away, but it stays until the page is next drawn. It is an older fault in how the box decides to redraw. Say the word and I will fix it. (Fixed the same day: the entry above.)

## 2026-12-05: the "Sandboxed" mark now tells the truth, and four smaller things from the live test

Not merged or deployed. Branch `helper-sbx-polish`. Nothing under `coder/desktop/` changed, so no new desktop build is needed: the page (`coder/public/`) and the agent's code (`coder/container/`) carry all of it.

**1. The "Sandboxed" mark (the main one).** An older chat on a folder still said "Sandboxed" after you turned the sandbox off for that folder in another chat. It showed at launch and after switching chats.

Two causes:
- The page remembered the sandbox per chat. The setting belongs to the folder, so a change made in one chat never reached the folder's other chats.
- A chat the page knew nothing about read the last sandbox step saved in its conversation. That step says how things were at its last message, not how they are now.

Now:
- The page keeps one answer per folder. Turn it on or off in one chat and every chat on that folder follows.
- When you open a local chat, the page asks that chat's runner how the folder is set right now. A change made by hand in the settings file shows the next time a chat is opened.
- The mark is never drawn from a saved step. Until the runner has answered there is no mark.
- A sandbox that is switched on but cannot start is not marked, as before.

Nothing new is started for this: when a chat's runner is not running, the Changes card starts it as it always did on opening a chat, and the mark is asked for right after.

**2. Deny on "Run outside the sandbox?" ends the turn with no closing words. Not changed; it already matches an ordinary Deny.** I checked both with the real runner. That card is the ordinary Bash card with "outside the sandbox" on it. A Deny on any Bash card ends the turn at "not run, you said no." and the model is not asked again. That is your decision of 2026-11-14 ("do what claude code does": its No interrupts the turn). A test now holds the two endings equal. If you want closing words after a Deny, it is a change to every Bash card, and it moves away from Claude Code: say so and I will do it.

(In the live test the model did answer after the *site* card's Deny. That one is different: the command runs and fails, so the model sees a failed command and carries on.)

**3. A denied site was said twice.** The runner keeps the refusal you gave on the card, and the sandbox engine reports the same refused connection again in its own words. Both went into the result. Now the engine's line is left out when the site is already named, and the same line is never said twice. The page does the same for results saved before today.

**4. The red line "Write a command after !" stayed.** It was an ordinary error line, and only the next turn cleared it, so it stayed after the box was emptied and showed behind the `/sandbox` panel. Now it goes when you change or empty the box, when you send the next message or command, and when you click anything outside the message box.

**5. `!echo x` showed as `! echo x`.** The page and the runner both rebuilt the bubble as "! " plus the command. Now the bubble shows what you typed, with or without the space. A command that waits while Coder works shows as typed too, and comes back as typed when you take it back with the ✕.

Tests: `coder/test/sandbox-polish-1205.test.mjs` (8 tests: the runner with a made-up model, no paid call; the page in the browser with three chats on two folders). Two older tests were updated for the new behaviour: the `!` bubble as typed, and the mark showing as a chat opens.

Not tried live on gofarther.dev yet: that needs a deploy.

## 2026-12-05: a `!` command now runs in a local chat, and three smaller fixes from the live test

Not merged or deployed. Branch `helper-bang`. Nothing under `coder/desktop/` changed, so no new desktop build is needed: the page (`coder/public/`) carries all of it.

**1. `! command` in a local chat (the main one).** Typing `! touch x && echo ok` in a local chat sent the words to Grok as an ordinary message. Nothing ran, and it cost a model turn each time.

- The cause: only the old cloud route turned a leading `!` into the turn's "run this yourself" field (`shell`, in `coder/src/coder-routes.mjs`). The local path in the page (`localSend`) never set it, and the runner on your computer runs an own command only when that field is there. The runner's side was already right; the page never asked it.
- It never worked in a local chat: the very first local send (2026-12-01) already left the field out. The sandbox self-test's line 18 passed because it calls the engine directly.
- Now: a message you type that starts with `!` (with or without a space after it) runs on your computer without the AI: no Allow card, outside the sandbox, shown as "You ran" with what it printed, and Coder then answers with the output in front of it, as a cloud chat did.
- A bare `!` says "Write a command after !" and keeps the box.
- Typed while Coder works: it is not handed to the running turn. It waits as a grey "Runs when Coder is done" line (✕ takes it back into an empty box) and runs by itself when the turn ends; two of them run one after the other.
- Plan: it still runs (Plan limits what Coder may do, not what you type yourself).
- Never taken for a command: anything sent for you (a pull request's failing checks and comments, a /loop round, a scheduled prompt, a slash command) and a message with a picture or file.

**2. The "Allow this site?" card** said its reason twice, with loose dots around "Allow is for this chat". Now two plain lines: "A sandboxed command wants to reach it: …" and "It is not on your allowed sites. Allow is for this chat."

**3. `/sandbox`, Config tab.** "Locked" listed about a hundred full paths (the same settings names again for every folder above the chat's). Now each name shows once, as small tags under "In this folder and the folders above it" and "In this folder", and the few other places ("Elsewhere", such as `~/.coder`) keep their full path. Hovering a tag says in how many folders it is locked. The panel now keeps one height on every tab and its body scrolls inside it, so the page behind no longer scrolls and the panel no longer shifts sideways.

**4. The round Browser button** covered the end of the folder path under Environment. Where the button sits over that section, the rows now end before it (a long path is cut with …); dragged away, the rows get their width back.

Tests: `coder/test/bang-local-1205.test.mjs` (the real runner given the field the page now sends, in Manual with Bash on Ask and in Plan; the page in a browser for the typed, bare, queued, taken-back and Plan cases; the card; the panel; the button). Two lines of `sandbox-page-1205.test.mjs` follow the new card words and the short Locked list. Before and after screenshots were taken at 2x.

Not yet tried live in the desktop app with Grok: that is the next step after a deploy.

## 2026-12-05: the sandbox is written up in coder/README.md (piece E of five)

Not merged or deployed. Branch `helper-sbx-e`. Words only: no code was changed, so nothing behaves differently.

`coder/README.md` has a new section, "The sandbox", that says in one place:

- what it is (a fence around the commands Coder runs on your computer: Bash, PowerShell on Mac and Linux, Monitor) and what is outside it (file and web tools, hooks, connectors, your `!` commands);
- how to turn it on: `/sandbox`, the three modes, Strict, the Config tab, and that the choice is saved in the folder's `.claude/settings.local.json`;
- the two cards (allow a site; run outside the sandbox);
- `/sandbox test` and its 18 lines;
- what each system uses: Mac built in, Linux needs bubblewrap, Windows has none;
- every setting it reads, from which file, what a project's file may not set, and what the trust tick changes;
- the known gaps.

`CLAUDE.md`'s table got a few words pointing to it.

Each claim was checked against the code. Four things in the code are not as the earlier notes or the plan say, and the README says what the code does:

1. **Linux does not need socat.** The plan lists it; the engine uses a few lines of Node as the relay, and its start-up check looks for bubblewrap only.
2. **Wildcards do not work on a Mac today.** Piece A's note says they work in all four folder lists on Mac. That is true only in the new Mac fence, which is still off. With the first fence, the one in use, a wildcard entry is skipped with nothing said. So `"denyRead": ["~/secrets/*.pem"]` hides nothing on a Mac until the switch-over.
3. **Six Mac-only settings do nothing today**, for the same reason: `allowLocalBinding`, `allowUnixSockets`, `allowAllUnixSockets`, `allowMachLookup`, `allowAppleEvents`, `enableWeakerNetworkIsolation`. With the first fence, Apple Events and opening apps are open, and all of localhost is reachable once any site can be reached. And what the Mac's own log says was blocked is read back only with the new fence.
4. **"Commands run without it" on Windows has one exception.** If a settings file written by hand has both `enabled` and `failIfUnavailable`, Coder's commands are refused on Windows, because the sandbox can never start there. The panel cannot make this happen (it will not turn the sandbox on there).

Also worth knowing: the self-test does use the internet (example.com, example.org, github.com) and tries to make a file in your home folder and in `/etc` (it removes one that was wrongly made). It does not read or change your project or settings.

Tests: none added (no code changed). No test reads the README or `CLAUDE.md`. `coder/test/look.test.mjs` was run.

## 2026-12-05: sandbox, piece C: how commands, cards and the AI behave with the sandbox on

Not merged or deployed. Branch `helper-sbx-c`. The sandbox is still off unless you turn it on. This piece is the "flows": what happens around a command when the sandbox is on. The settings (piece A), the engine (piece B) and the page (piece D) are separate pieces.

**Your five decisions, as built.**

1. **A command wants a site that is not on your list.** The command waits and a card asks you: Allow (for this chat) or Deny. No third button. Allow lasts for that chat; the lasting list is edited in the `/sandbox` panel. Deny makes that one connection fail, and the command's result names the site so Coder can tell you. The card shows in every mode a local chat has, and waits at most 5 minutes (then the connection is refused). With `strictAllowlist` in your own settings, other sites are refused with no card. Reference docs: "the command stays in the sandbox and waits for a decision".
2. **"Run without asking when sandboxed"** (`sandbox.autoAllowBashIfSandboxed`), off by default. With it on and Bash on Ask on the Tools page, a command that will run inside the sandbox runs with no card. It never covers a command that runs outside the sandbox (an excluded command, a retry, a computer where the sandbox cannot start). Always allow and Never are unchanged. A permission rule that names the command still asks or denies. Plan still only plans. These still ask too, as the reference docs list them: a variable set in front of the command (`FOO=bar npm test`), `make CC=clang`, `eval`, a Monitor command.
3. **"Try again outside the sandbox"** is real now. When a command fails because of the sandbox, Coder may ask to run it once outside (the `dangerouslyDisableSandbox` input, which did nothing before). That retry goes through the normal permission path: Bash on Ask shows the card, marked as running outside; Always allow, or a rule that approves the command, runs it with no card (the reference docs: "it also approves the retry"); Never refuses it. Strict mode (`allowUnsandboxedCommands: false`) turns the retry off: the command stays inside the sandbox and Coder is told so.
4. **Commands you type yourself with `!`** now run outside the sandbox, as in the reference app. Before, they were put inside it.
5. **Off by default; no secret masking.** Nothing changes for a chat with the sandbox off.

**Also in this piece.**

- What is inside the sandbox: Coder's bash, PowerShell (Mac and Linux) and monitor commands. What is outside: Coder's file and web tools, hooks, MCP servers and your `!` commands. Same as the reference docs.
- Coder is told about the sandbox when it is on: what its commands may change, read and reach, to use `$TMPDIR` for temporary files, and when it may ask for a run outside (or that it may not, in strict mode).
- What the sandbox blocked is added to the command's result (sites refused, and the engine's own reports), minus anything listed in `sandbox.ignoreViolations`.
- The chat is told once when the sandbox is on but cannot start. When your settings require it (`failIfUnavailable`), Coder's commands are refused with the reference app's words: "Sandbox is required but failed to initialize: …".
- Three routes for the page's `/sandbox` panel: read the state, save a choice, run the self-test. Saving and the self-test need pieces A and B; without them the routes say so.
- The Tools page's tip for Bash gained one sentence about "run without asking".

**Where I chose the safer behaviour (the docs say nothing).**

- A PowerShell command is never run without a card by auto-allow (the setting's name and docs say Bash only).
- A command the checker cannot read through, or over 10,000 characters, is never auto-allowed. `env X=1 program` counts as a variable set in front.
- A retry of a command that only reads (like `ls`) still asks when no rule approves it.
- A site card that nobody can answer (the turn ended, a background command) is treated as Deny.
- A Deny is remembered while that chat's commands are still running, so a program that retries does not ask again and again.
- Hooks do not answer the site card.
- Coder's safety cards (protected files, risky deletes, a hook's ask) still show with auto-allow on.

**Differences from the reference app, on purpose.**

- The site card has two buttons, not three (your card rule). No "don't ask again" on the card.
- The site card always asks. In the reference app's bypass mode new sites pass with no card.
- Allow is kept per chat. Two chats in one folder are asked separately.

**Tests.** `coder/test/sandbox-flows-1205.test.mjs`, 22 tests, through the real local runner with a made-up model (no paid call). Three of them use the real bubblewrap on Linux: auto-allow with no card and the write held inside the folder; the retry asking first and then landing outside, and strict mode holding it inside; your `!` command not held. The site card is tested with a stand-in engine, because the real engine that holds a connection is piece B.

**Not done here.** Nothing was tried on a Mac. Nothing was tried in the browser yet: that needs pieces A, B and D merged.

## 2026-12-05: The sandbox on the page (piece D of the sandbox job; not live yet)

What you will see once the other pieces are merged and it is deployed. Nothing is live: this is on its own branch, waiting for your look at the screenshots.

- **`/sandbox`** opens a panel, built from the windows you already have (the /mcp window, the Memory page's tabs, Settings' switches, the Permission rules lists). Three tabs:
  - **Mode**: Off (the default), "On, ask as usual", or "On, run sandboxed commands without asking".
  - **Overrides**: one switch, "Strict sandbox mode". On means Coder may not retry a failed command outside the sandbox.
  - **Config**: the "Allowed sites" list (add and remove here; this is the lasting list), and, read-only, where commands can change files, what is locked, what is hidden, what your settings run outside, and which variables are removed.
  - A fourth tab, "What is missing", shows only when something is. If the sandbox cannot start it is the only tab.
- **A small "Sandboxed" mark** beside the model and the Manual / Plan switch while the chat's commands run inside the sandbox. Click it to open the panel.
- **"outside the sandbox"** on a "Ran a command" line that ran outside it.
- **What the sandbox blocked** is said under the command that was blocked.
- **Two new cards**, in the look of your other cards, with Allow and Deny only: "Allow this site?" (Allow is for this chat) and "Run outside the sandbox?".
- **Settings** has a Sandbox section with the same two switches, for the open chat's folder.
- **Tools page**: the Bash row says "Sandboxed commands run without asking" while that is on for the open chat's folder.
- **`/sandbox test`** shows the self-test's PASS / FAIL lines in one plain block. No AI call.
- **On Windows** the panel and Settings say "The sandbox is not available on Windows. Commands run without it." and the switches cannot be turned on. In a plain browser the panel says the sandbox works in the desktop app.
- Dark mode is done. Nothing on the page names the reference app.

Different from the reference app, on purpose (your decisions today): the site card has no "don't ask again" button (the lasting list is in the panel), and the retry card has Allow and Deny only.

Still needed from the other pieces before this works for real: the runner's three routes and its events. The page is built and tested against a stand-in runner that follows the plan's contract. Two small things the page needs that the plan did not spell out are in the helper's report (the self-test's lines in the route's answer; the blocked things as a list on a command's result).

Tests: `coder/test/sandbox-page-1205.test.mjs` (8, in the browser). Screenshots for you: 26 in the session's `sandbox-shots` folder.

## 2026-12-05: the sandbox's engine is finished (piece B of five); the new Mac fence waits for your Mac

Not merged or deployed. Nothing changes for anyone yet: the sandbox is still off unless switched on in a settings file, and on a Mac the first fence is still the one that runs.

This is the engine only: the part that builds the fence around a command. The `/sandbox` panel, the two new cards and the rest are other pieces.

**What was built**

- **A new Mac fence, block-everything-first.** The first one said "allow everything, then block some things". The new one says "block everything, then allow what is needed", with the rules copied from the reference app's open-source engine (its licence notice is kept beside them). Opening other apps is blocked. Only the gatekeeper's own door is open on the network; the rest of this Mac's local servers are closed, and names cannot be looked up around the gatekeeper.
- **The new Mac fence is not switched on.** It has never run on a Mac, and a small mistake in it would refuse every command. So the first fence stays the one in use. The switch-over is one word in the code (`MAC_PROFILE_DEFAULT`, from `legacy` to `strict`), done after your Mac passes the self-test.
- **The self-test: `/sandbox test`.** 18 numbered PASS / FAIL lines. It makes its own throwaway folder, never touches your project or settings, makes no AI call and costs nothing. On a Mac it always tries the NEW fence. (The button for it in the chat comes with the next piece; the test itself is ready.)
- **Linux (for our own tests):** a locked file that does not exist yet (`.bashrc`, `.mcp.json`, `.claude/`) can no longer be created. A command can no longer start a second sandbox inside to undo the locks; this was checked as a normal user too, not only as admin. `"denyRead": ["~/"]` with `"allowRead": ["."]` now leaves the project readable and writable (before, the project was hidden or read-only).
- **Folders you added to a chat are writable inside the fence.** They were not passed in before.
- **A site not on your list can wait for an answer.** The gatekeeper holds the connection, asks, and then lets it through or refuses it. No answer in 5 minutes is a refusal. "Strict" refuses at once without asking. The card that asks is the next piece; until it exists the site is refused, as before.
- **What the fence blocked is given back after a command** (the site that was refused, and on a Mac what the system logged), so Coder can be told why something failed.
- **A real start-up check.** The fence is really started once, and what is wrong is named: missing program, Ubuntu's AppArmor rule, WSL1, or a Mac fence the system refuses.

**A bug the self-test found and I fixed:** with allowed sites set, any command that used a bare `wait` hung for ever (it was waiting for the sandbox's own network helper). Line 17 of the self-test is the check.

**What was run for real here (Linux, the real bubblewrap, as admin and as a normal user):** every Linux item above, and the self-test: 18 of 18 passed.

**What only your Mac can show.** All of the Mac side. Nothing Mac was run. The profile's text was checked rule by rule against the reference engine's, and that is all. Things I expect might show up there, because the reference app's rules do the same:
- `git init` or `git clone` inside the project may be refused (the rules lock `.git/hooks` and `.git/config` anywhere under the folder).
- A package that ships its own `.vscode` folder may fail to install.
- The network helper runs with the desktop app's own program; that has never been tried inside the new fence.

**Differences from the reference app, said plainly**
- On a Mac the sandbox's network helper listens on one local port (127.0.0.1) inside the fence while a command runs. That was already so. The gatekeeper itself still listens on no port. Tell me if you want this changed.
- Line 15 of the self-test opens a local server for a second, to prove a fenced command cannot reach it.
- Not built: hiding secrets (your decision), a SOCKS gatekeeper for `ssh`, a company proxy upstream, the bare-repository and worktree rules, wildcards on Linux.

Tests: `coder/test/sandbox-engine-1205.test.mjs` (28 tests; the real-bubblewrap ones skip with a printed reason where bubblewrap is missing or cannot start), and SB3, SB4, SB6, SB7 in `coder/test/local-safe-1202.test.mjs`. On GitHub's test machine the real-bubblewrap tests will skip: bubblewrap is not installed in that job.

## 2026-12-05: the sandbox, piece A: its settings are all read now (nothing to see on the page yet)

Not merged or deployed. This is the settings part of the sandbox job (piece A of five). The fence itself, the cards and the `/sandbox` panel are other pieces. Nothing changes for a chat with the sandbox off, which is still the default.

What Coder does now, following Claude Code's docs:

- **Every sandbox setting is read**, with Claude Code's defaults: on or off, "run fenced commands without asking", "may retry outside the fence", the lists of folders and sites, the Mac-only and Linux-only switches. Before, only about half were read.
- **Three files, in Claude Code's order.** The project's `.claude/settings.local.json` wins, then the project's `.claude/settings.json`, then your own `~/.claude/settings.json`. Lists from all three are joined.
- **A project cannot loosen what only you may loosen.** A project's file cannot turn the file fence off, cannot switch off "refuse unknown sites", cannot allow Apple Events or nested namespaces. If you set "no retry outside the fence" in your own file, a project cannot turn the retry back on.
- **An untrusted folder can only tighten.** Until you tick "Trust this folder's settings", the folder's shared settings file can add blocks and turn the sandbox on, but cannot turn it off, open folders or sites, or take commands out of it. Your own local file (`settings.local.json`) counts without the tick, unless git tracks it. This is new: before, any project file could switch the sandbox off.
- **Paths are spelled Claude Code's way**: `/tmp/build`, `//tmp/build`, `~/.kube`, `./out`. Wildcards (`*`, `?`, `**`) work in all four folder lists on Mac. On Linux they work only where Claude Code's do, and Coder says so when one does nothing.
- **Your permission rules join in.** An `Edit(...)` allow rule makes that folder writable inside the fence, an `Edit(...)` or `Read(...)` deny rule blocks it, and `WebFetch(domain:...)` rules add to the allowed and blocked sites. Folders you add to a chat are writable inside the fence too (before, they were not).
- **Site lists are tidied**: capitals, a trailing dot, ports, IPv6 addresses. An unclear entry never opens more than you wrote.
- **A wrong value is said once in the chat**, in plain words, for example: `Sandbox settings: sandbox.autoAllowBashIfSandboxed is set to "yes" in your ~/.claude/settings.json, which is neither true nor false, so it is ignored.` Only while the sandbox is on.
- **Saving a switch** (for the panel that comes later) writes the project's `.claude/settings.local.json`, keeps the rest of that file, and adds the file to your global git ignore list, as Claude Code does. If the file is broken or cannot be written, nothing is changed and the reason is given.

Not done here, on purpose (your decisions): company-managed settings, and hiding secrets while still letting commands use them ("mask"). A `mask` entry is not applied, and the chat says so, so you are not left thinking a secret is hidden.

Different from Claude Code, to confirm: the "only tightens until trusted" rule follows Coder's own trust tick. Claude Code asks about trust once, when the folder is opened, and then reads all of the project's settings.

Not tried in the browser: there is nothing on the page for this piece. Tried through the real local runner (a real chat turn with a made-up model answer): an `Edit` rule's folder and an added folder reached the fenced command, the project's own entry waited for the trust tick, and the note was said once.

Code: new `coder/container/coder-sandbox-config.mjs`; `coder/container/coder-local-sandbox.mjs` (the old reader now passes through); `coder/container/server.mjs` (three lines). Tests: `coder/test/sandbox-config-1205.test.mjs` (14), `coder/test/local-safe-1202.test.mjs` (SB1).

## 2026-12-05: the deploy's tests that failed now and then: 30 steadied, and 3 real bugs in the page found behind them

Not merged or deployed. On the branch `helper-deflake`.

Why the deploy failed about every other time: GitHub's machine is slow and uneven, and many tests counted on things happening within a fixed time or in a fixed order. Most of the time the code was fine and the test was the one in a hurry. But three of the failures were the page really losing something, which you could hit yourself:

1. **A message typed into a local chat right after clicking it was lost.** The box is there at once, the chat arrives a moment later. Enter pressed in between kept the words in the box and sent nothing. (This is the "NW8 waited 30 seconds for an answer" failure, seen three times on the deploy.) Now it goes out once the chat has loaded, once.
2. **A click in the sidebar could do nothing.** If the sidebar was redrawn between pressing and releasing the mouse (it is redrawn when a chat loads or a turn starts or ends), the click on New chat, More, Pages or a chat's row was dropped. The chat's own buttons have had a fix for this since November; the sidebar now has the same.
3. **Pages, Schedule or Settings opened in the first second closed again by itself.** Since yesterday the sidebar works before the chats have loaded; a page opened in that moment was closed when the first chat opened by itself. Now it stays open, with the chat under it.

Each has its own test (`coder/test/deflake-1205.test.mjs`), tried in a real browser with the timing forced. Not tried in the desktop app by hand.

The tests that were steadied (nothing skipped, nothing checked less; each now waits for the thing itself where it waited a fixed time):
- Waited a fixed time, too short on a slow machine: the monitor's "ready" line (CD39), a stop's leftovers (CD345), the Working counter, a background command's end (LLF3, LB2c-B2b: the command now ends when the test says so), the language server's report (CD259, LS12), a card's answer reaching the server (R2-8), a plugin install's request (P9), a scheduled run's saved steps and its unanswered card (AX6, AX6b), the chat redrawing under a card, the question card's countdown (Z5-P1), "/context" right after "/compact" (LC8), "Connected" on the new-chat screen, the helper group's card (PA17), the hooks' order (F4H7), a quiet download (batch 14), a timed-out command's answer (L-machine-39).
- Counted on an order that is not fixed: the rules saved at the same moment (AX1), which of two starts gets there first (SF1a), a scheduled run's row that came and went too fast to see (SF3).
- Read something from a part of the page just as it was redrawn (32 places in 13 test files): now read in one step from what is on the page.
- By chance, not timing: the saved cards' check looked for "777" anywhere in scrambled text, which holds it about once in a few hundred runs (GL140); the "in 1 day" check read "in 24 h" when half a second late (RT4); two tests used a process name any other run on the same machine also uses (CD354).
- **One could hang the whole deploy for hours** (GL117): when its check failed it left a timer running and the test file never ended. Fixed, and the deploy's test step now stops by itself after 30 minutes (it takes about 10).

How many test files run at once on the deploy's machine: left as it is (3). Measured here, the whole suite: 2 at once 851 seconds, 3 at once 582, 4 at once 462, all with no failure. Fewer at once would add 4 to 5 minutes to every deploy and did not make anything pass that failed before.

How it was tried: the whole suite under load (two copies at once plus programs that keep the processor busy), and separately with a tool that keeps pausing one random process of the tests for up to a second, which is harsher than GitHub's machine.

The result:
- Under the load that failed 4 runs out of 4 before the fixes: 6 whole runs in a row, 3,194 tests each, no failure.
- With no load: 2 whole runs, no failure. The desktop app's own tests: 79 of 80, the one being the terminal test that cannot run on this machine (as before).
- Under the pausing tool, tests still fail: a few each run, different ones each time. Nine were left as they are, as leads for next time, not fixed: CT6 (clone-tools), NW5 (waits for "Connected"), BG7 and R2-8 (browser cards), MISS-62 (/context, a 5 second wait), LE1a (an 8 second wait), the plugins cards page, the workflows' restart test, and SF2b. So a failed deploy from a hurried test can still happen, but much less often; when it does, the log says which test, and it is fixed the same way.

## 2026-12-05: sandbox security fix: an "excluded" command can no longer carry a second command out with it

Not merged or deployed. This is the first piece of the bigger sandbox job.

**The hole.** The sandbox lets you list commands that run outside it (`sandbox.excludedCommands`, for tools like `docker` that can't work inside). Coder checked the whole line against the entry. So with `docker *` listed, `docker ps && rm -rf ~` counted as "a docker command" and the whole line ran outside the sandbox, with your full access. The same for `;`, a pipe, a second line, `> file`, `$(…)`, backticks, `&`, a variable in front, and more. Confirmed by running it: the second command made a file in the home folder.

**The fix, the reference app's rule.** A line leaves the sandbox only when every command in it matches an entry. Its docs: "Your entries take a Bash call out of the sandbox only when they cover every command in it", and "A `docker *` entry alone doesn't take `npm ci && docker build .` out of the sandbox". Some lines always stay inside, whatever is listed. Its list: a command starting with `sudo`, `eval` or `xargs`; a `cd`, `pushd` or `popd` anywhere; a `$(…)`, a subshell, an `if` or `for` block; a redirect to a file or a heredoc (`2>&1` is fine); a command name that comes from a variable; `git clone`/`init`/`worktree add`/`worktree move`/`bundle create` to a path that is absolute, starts with `~` or has `..`; anything starting with `unshare`.

Coder now reads the line with the same reader the permission rules use (no second reader), so an entry matches the way an allow rule does: `docker ps`, `docker compose up -d`, `docker ps && docker images`, `timeout 30 docker ps` and `NODE_ENV=test docker ps` still run outside. `FOO=1 docker ps` stays inside (an allow rule does not look past an unknown variable; `PATH=… docker ps` would otherwise run any program).

**Where Coder is stricter than what the docs spell out.** Their list ends "among others", so for these I chose inside: a `&` that sends part of the line to the background, `<(…)`, a function, a `{ … }` group, an expansion that is more than a plain `$NAME` (some of them run code, like `${X@P}`), a line that can't be read or is over 10,000 characters. And a PowerShell line is never excluded: the docs say the list is checked "against each Bash and Monitor call", and before this Coder matched the entry against the PowerShell text. Say if you want any of these changed.

Nothing changes on the page. The entry format is the same (`docker *`, or an exact command).

Tests: `coder/test/sandbox-excluded-1205.test.mjs` (7 tests, all failed on the old code): the rule with 59 ways around it; a real local chat with a stand-in sandbox program that records whether the line was wrapped; and one with **real bubblewrap on this Linux machine**: `docker ps && touch ~/escaped` does not make the file ("Read-only file system"), while `docker ps` alone still runs outside. Not tried on a Mac, and not in the browser (there is nothing on the page for the sandbox yet).

## 2026-12-05: the first run on real Windows: the commands worked, two tests were wrong

Not merged or deployed. The fixes below were not run on Windows yet: press "Test on Windows" again.

"Test on Windows" was run on a real Windows machine (Windows Server 2025, Node 22). All four jobs went red. What the logs show:

- **Coder's Windows support worked.** In all three set-ups (Git Bash present; Git Bash hidden with PowerShell 7; Windows PowerShell 5.1 only) the real commands ran: echo, a pipeline, a file written and read back, a file named in another alphabet, exit code 7, the folder carrying over, the project's and your own settings, `&&` in 7 and its 5.1 form, `>` writing UTF-8. The file tools, a background command stopped with what it started, the hook that blocks, your own `!` command, bash in Git Bash and the time-limit stop all passed too.
- **The three command jobs failed on one check, and the check was wrong, not Coder.** The test read "the last message" to find a command's result. After nine commands Coder's app adds a reminder note there, so the test read the note. Fixed in the test: a result is now found by its own command.
- **The desktop job failed on one test (MM3), and the test was wrong, not the app.** It built a file path from a web-style address, which on Windows gave `D:\D:\a\...`. Fixed in the test (and in one more desktop test written the same way).

Nothing in Coder itself was changed in this round.

Also checked, because two changes met here: `CODER_USE_POWERSHELL_TOOL` from your own environment or your own `~/.claude/settings.json` works with the Windows rules. `0` turns PowerShell off. `1` keeps it on beside a Bash deny rule. New test W21.

The Windows button now prints more, so one press is enough to read a failure: every PowerShell, git and bash on the machine, their versions, the PATH, and for a failed test every command with its whole result, the chat's notes and how the turn ended. The real-command step now runs even when the step before it failed.

What I expect from the next press: all four jobs green. If the one command the wrong check hid (PowerShell reading an empty input) really fails, that single check will be red and its output will say why.

Tests: `coder/test/win-real-1205.wintest.mjs`, `coder/test/win-powershell-1205.test.mjs` (W21), `coder/desktop/test/memory-1204.test.mjs`, `coder/desktop/test/desk.test.mjs`.

## 2026-12-05: Windows: Coder finds Git Bash and PowerShell, and runs PowerShell by itself

Not merged or deployed. **Not tried on a real Windows PC yet.** It was written on Linux. What was run for real here: PowerShell 7 for Linux, started the new way (no bash in between), through the real local runner. Everything Windows-only was tried with stand-ins (a made-up Program Files folder, pretend `pwsh.exe` and `powershell.exe` files). The new button "Test on Windows" (`.github/workflows/test-windows.yml`) runs it on a real Windows machine. It has not been pressed.

Before: on a Windows PC without Git for Windows, Coder had no working shell at all. It switched PowerShell on, looked for it in Linux folders, found nothing, and still offered a bash that was not there. Every command failed.

What a Windows user gets now (as the reference app's docs describe it, read today):
- **With Git for Windows installed:** the bash tool (Git Bash) and the PowerShell tool, PowerShell first.
- **Without Git for Windows:** PowerShell alone. There is no bash tool. PowerShell runs everything that needs a shell: Coder's commands, your own `!` commands, your hooks, and skills' commands.
- **PowerShell is started directly on Windows**, never through bash, with or without Git for Windows.
- **Neither found:** no command runs, and the chat says to install Git for Windows or PowerShell, with the links.
- **PowerShell 7 or Windows PowerShell 5.1:** `pwsh.exe` (7) is used when installed. Otherwise the Windows PowerShell 5.1 every PC has. Coder is told which one it has, because 5.1 has no `&&`.
- **Finding Git Bash:** the path you set (`CODER_GIT_BASH_PATH`, or `CLAUDE_CODE_GIT_BASH_PATH`), then `C:\Program Files\Git` and `C:\Program Files (x86)\Git`, then the `git` on your PATH. A path that does not exist, or a file not named `bash.exe` or `sh.exe`, is passed over with a note in the chat.
- **Finding PowerShell:** `pwsh.exe` on your PATH, then PowerShell 7's usual folders (the installer's, the Microsoft Store's, the .NET tool's), then Windows' own `powershell.exe` in System32, then one on your PATH.
- **Turning it off:** `CODER_USE_POWERSHELL_TOOL=0` in the project's settings turns the PowerShell tool off.
- **A Bash deny rule** (Windows with Git Bash): denying Bash also turns PowerShell off for that chat, as in the reference app. Denying all of Bash shows "Denying Bash also turns off the PowerShell tool, so Coder has neither." Setting the switch to 1, or adding a PowerShell rule such as `PowerShell(git push *)`, keeps PowerShell on.
- **Hooks without Git Bash:** a hook with no `shell` set runs in PowerShell. If such a hook on PreToolUse, PermissionRequest or PreSkillShellCommand fails, the step is blocked, with the reference app's words ("blocking because Git Bash wasn't found, so only exit code 0 or 2 counts as this hook's verdict.").
- **`cmd /c rd`, `rmdir`, `del`, `erase` on a system folder** (a drive, `C:\Users`, your home) is refused in the PowerShell tool. `CODER_DISABLE_POWERSHELL_CMD_RM_DENY=1`, set where the app is started, turns that off.
- **Stopping a command** on Windows ends everything it started (`taskkill`). Before, a stop did nothing there.
- **Other alphabets:** what PowerShell prints comes back as UTF-8, and `>` writes UTF-8 files in 5.1.
- **Windows paths:** the project's `.claude/settings.json`, your own `~/.claude` files, Coder's file tools (read, write, edit) and the folder a `cd` ends in now work with `C:\...` paths. Before, the project's settings were never read on Windows.

What changes on a Mac or Linux computer:
- The opt-in PowerShell tool finds `pwsh` anywhere on your PATH and in `/opt/homebrew/bin`, not only in three fixed folders.
- With the sandbox on, a PowerShell command now runs inside it. Before it ran outside. (Tried with real PowerShell and a stand-in for the sandbox program, not with the real one.)
- The PowerShell tool's text no longer says "30 minutes, 2 hours" or names glob and grep tools a local chat does not have.
- Nothing else. Bash and zsh are picked and started as before.

Different from the reference app, on purpose or not built:
- **The `cmd.exe` launcher.** The reference app starts PowerShell through `cmd.exe` so a background command survives when its window is put in the background. Coder has no such background sessions, so it always starts PowerShell directly. The switch `CODER_DISABLE_WINDOWS_SHELL_LAUNCHER` is not read: it would change nothing. Your call if you want the launcher anyway.
- **The 5.1 tool text** is the reference app's as I know it from its program, not from its docs (the docs do not print it). I could not compare it with today's version.
- **`%LOCALAPPDATA%\Programs\Git`** (Git installed for one user) is still looked at, last. The reference app's docs do not list it. Coder always looked there.
- **One line is Coder's own:** on Windows it tells PowerShell to print UTF-8. Without it other alphabets came back as question marks.
- **The Tools page's PowerShell tip and the docs page's line** were reworded (one sentence each). No layout change, so no pictures.

What a Windows user would still hit:
- **Without Git Bash, Coder's own helper steps written in bash do not run:** the list of changed files after a turn, finding your custom agents and saved workflows on disk, worktrees, code lookups (the language servers' keeper), the setup script, the Monitor tool. They are skipped there, without a message to you. Commands, the file tools, hooks and `!` work.
- **Long commands in Git Bash** (the reference app splits them; setting `disableWindowsBashCommandSplit`): not built, untested.
- **A PowerShell 5.1 command that only writes to its error stream** may be reported as failed when it worked. Untested.
- **Errors come back with colour codes** in PowerShell 7 (the same on Linux today, not new).
- **The scratch folder** is `/tmp/coder-scratch`, which on Windows is `C:\tmp\coder-scratch` for Coder's file tools and Git Bash's own `/tmp` for commands. Untested.
- **Read and Edit rules, and many of Coder's own path checks, only know `/`.** The ones needed to run a command, use the file tools and read settings were fixed. The rest (permission rules on paths, worktrees, plugins, the git snapshot's edges) were not looked at one by one.
- **The switch in your own settings or environment** (`CODER_USE_POWERSHELL_TOOL` outside the project's settings) is another piece of work, not in this change.
- **No sandbox on Windows**, as in the reference app. If you switch the sandbox on, the chat says once that commands run outside it.

How to try it on real Windows: Actions, "Test on Windows", Run workflow, type the branch (`helper-winps`). It runs three set-ups (Git Bash present; Git Bash hidden with PowerShell 7; Windows PowerShell 5.1 only) and the desktop app's unit tests. It deploys nothing and makes no AI call.

Tests: `coder/test/win-powershell-1205.test.mjs` (W1 to W20; W14, W15, W16, W19 and W20 need a real `pwsh` and are skipped without one), and `coder/test/win-real-1205.wintest.mjs` (R0 to R7, real Windows only). Seven older tests that matched changed lines of the code word for word were updated (bash-pass3, bash-sweep, file-rules, local-safe-1202, plugins-1128, pass6, pass7).

## 2026-12-05: Your own settings now reach Coder's switches for commands

Not merged or deployed. Not tried in the real desktop app yet: tested here through the real local runner with a pretend AI, on Linux.

The problem: a switch such as `BASH_DEFAULT_TIMEOUT_MS` only worked when it was written in the project's `.claude/settings.json`. The same line in your own environment, or in your own `~/.claude/settings.json`, did nothing and said nothing.

What Claude Code's docs say (read today):
- You can set a variable "before launching", or "under the `env` key in a `settings.json` file", and `~/.claude/settings.json` is for "You, in every project".
- Between files, highest first: project local, shared project, user. "An `env` block inside a settings file is an ordinary key and follows the levels above."
- In the desktop app, what the app started with wins over every file: "Claude Code ignores an `env` value from a settings file for a variable that environment already sets."

What Coder does now, in a local chat. Highest first:
1. What the chat started with: the desktop app's environment, your login shell's variables, a saved environment's variables.
2. The project's `.claude/settings.local.json`.
3. The project's `.claude/settings.json`.
4. Your own `~/.claude/settings.json` (its `env` block, and the keys `bashOutputMaxChars`, `defaultShell`, `respondToBashCommands`). Read again with every message.

Each switch works under Claude Code's name and under Coder's own name. Where both are set in the same place, Coder's name wins.

The switches, before and after ("project only" means only the project's settings files worked):

| Switch | Before | Now |
|---|---|---|
| `BASH_DEFAULT_TIMEOUT_MS`, `BASH_MAX_TIMEOUT_MS` | project only | all three places |
| `BASH_MAX_OUTPUT_LENGTH` | project only | all three places |
| `bashOutputMaxChars` (a settings key) | project only | the project and your own file |
| `BASH_DEFAULT_BACKGROUND_TIMEOUT_MS` | not read at all | read from all three places. It changes nothing in a local chat, because a background command has no time limit there. |
| `CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR` | project only | all three places |
| `CLAUDE_ENV_FILE` | your environment and the project; your own file only as it was when the app started | all three places, your file read again each message |
| `CLAUDE_CODE_USE_POWERSHELL_TOOL` | project only | all three places |
| `CLAUDE_CODE_SHELL` | all three already, but the project beat your environment | all three; your environment now beats the project |
| `CLAUDE_CODE_SHELL_PREFIX` | project only | all three places |
| `defaultShell`, `respondToBashCommands` (settings keys) | project only | the project and your own file |
| `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS`, `CLAUDE_AUTO_BACKGROUND_TASKS`, `CLAUDE_CODE_DISABLE_BG_SHELL_PRESSURE_REAP` | project only | all three places |
| `CLAUDE_CODE_TOOL_MEMORY_LIMIT`, `CLAUDE_CODE_TOOL_MEMORY_CGROUP_EXCLUDE` | project only | all three places. The cap itself is Linux only, as in Claude Code. |
| `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB`, `CLAUDE_CODE_SCRIPT_CAPS` | project only | all three places |
| `CLAUDE_CODE_SESSIONEND_HOOKS_TIMEOUT_MS` | project only | all three places |
| The four "dangerous rm" switches, `CLAUDE_CODE_POWERSHELL_RESPECT_EXECUTION_POLICY`, `CLAUDE_CODE_BASH_EDIT_DIFF`, `CLAUDE_CODE_DISABLE_WORKFLOWS`, `CLAUDE_CODE_LOOP_KEEPALIVE`, `CLAUDE_CODE_DISABLE_PERMISSION_PROMPT_NOTIFY_HOOKS` | nowhere in a local chat (they were read only from the cloud's Environment window) | your environment and your own file. Still not from a project's file. |
| The other tools' switches in the same list (search, web search, web fetch, read size, task list, tool search, auto-compact, retries, file checkpoints) | project only | all three places. Same code path; only the command switches were tried one by one. |
| The git instructions switch, the commit credit setting | all three already | unchanged |
| `CLAUDE_CODE_DISABLE_CLAUDE_MDS`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY`, `autoMemoryEnabled` | project only | NOT changed. Still project only. They are read on a different path, and are not about commands. |
| `CLAUDE_CODE_TMPDIR` | not read | your environment and your own file (never a project's file, as in Claude Code) |

Also in this change:
- **A value Coder can't use is said in the chat, once.** For example `BASH_DEFAULT_TIMEOUT_MS is set to "soon" in your ~/.claude/settings.json, which is not a number of milliseconds above 0, so it is ignored`. It names the place: your computer's environment, your own file, or the project's file. Covered: the two timeouts, the two output sizes, on/off switches set to something else, `defaultShell`, the command wrapper, the env file, the memory cap (bad size, not Linux, or could not be set up), the temp folder. The note comes back only if the value changes.
- **The Tools page tip for PowerShell** now reads: "Off unless CODER_USE_POWERSHELL_TOOL=1 is set on your computer: in its environment, or in the env block of your own settings file or the project's. Needs PowerShell 7 installed." It does not spell out the file's path, because the path has the word "claude" in it and nothing on the page may.
- **`$TMPDIR` is never empty in a command.** When your shell has none, a command gets your `CLAUDE_CODE_TMPDIR` (or `CODER_TMPDIR`) folder if it exists, else the system's temp folder. When your shell has one, it is left alone.
- **`CLAUDE_PID`** is given to every command in a local chat (the runner's process number), also as `GOFARTHER_CODER_PID`.
- **The PowerShell tool's text** in a local chat no longer says "30 minutes, max 2 hours". It says a background command has no time limit there.

Still different from Claude Code:
- Claude Code lists bad values in its `doctor` command. Coder has no such command, so it says them in the chat.
- Coder keeps a foreground command to 40 minutes at most. Claude Code has no such cap. A bigger value now gets a note.
- Your own file is read again at each message, not the moment you save it.
- Company-managed settings and the `--settings` command line flag are not levels in Coder.
- The memory and instruction-file switches still work only from the project's file.
- Claude Code skips a `CLAUDE_CODE_TMPDIR` that is "a long path". Coder does not check the length.
- `CLAUDE_PID` in hook commands: not checked.
- On Windows, `CLAUDE_CODE_USE_POWERSHELL_TOOL=0` in your environment does not yet turn PowerShell off where Coder switched it on by itself. That belongs to the Windows PowerShell work going on now.

Tests: `coder/test/own-settings-1205.test.mjs` (OS1 to OS9).

## 2026-12-05: Coder picks the shell for its commands the way Claude Code does

Not merged or deployed. Not tried in the real desktop app yet: tested here with pretend shells (files named zsh, bash and fish in temp folders) through the real local runner.

Claude Code's rule (its environment variables page, read today): you can set a path to a bash or a zsh; if that is not a working bash or zsh it is ignored. Otherwise it uses your `$SHELL` when that is bash or zsh, and otherwise the first working zsh, then bash, it finds on your PATH and in the usual folders. fish and other shells are not supported.

What Coder did before, on your own computer:
- `$SHELL` is zsh or bash (any path): used, as long as the file was there. It was never tried first. Same as now when it works.
- `$SHELL` is fish: plain `bash`, even on a Mac that has zsh. Wrong: Claude Code uses zsh there.
- `$SHELL` not set: `/bin/bash` (the runner filled it in). Wrong: Claude Code looks for zsh first.
- A zsh or bash that is there but broken: used anyway, and every command failed.
- `CODER_SHELL` could only be set in a project's settings in a local chat, not in your own environment. Set to fish or to a missing path: plain `bash`, without looking at `$SHELL`.
- Looked for zsh only in /usr/bin, /bin and /usr/local/bin: not on your PATH, not in /opt/homebrew/bin.
- `bash` was sometimes run by its bare name, so whichever `bash` came first on the PATH ran.

What Coder does now (Mac and Linux; Windows is untouched):
- `CODER_SHELL` (or `CLAUDE_CODE_SHELL`), from your environment, your settings or the project's settings: a full path to a bash or zsh that works is used. The bare names `bash` and `zsh` still work. Anything else (fish, a missing file, a file that can't run) is passed over, with a note in the chat saying which shell is used instead.
- Then `$SHELL`, when it is a bash or zsh that works.
- Then the first zsh that works, then the first bash that works: your PATH first, then /bin, /usr/bin, /usr/local/bin, /opt/homebrew/bin.
- "Works" means: the file can be run, runs one tiny command, and ends without an error.
- The exact file found is the one that runs, by its full path. It also reads your startup file (`~/.zshrc` for zsh, `~/.bashrc` for bash).
- No working zsh or bash at all: the command is not started, and the message lists everything that was tried.

Still different from Claude Code:
- Coder reads your startup file by starting the shell as an interactive one. Claude Code starts a non-interactive shell and reads the file into it. A startup file that behaves differently when interactive could differ.
- A shell whose path has a space or a quote in it is passed over.
- Windows: not looked at here (Git Bash, else PowerShell, as before).

Tests: `coder/test/shell-order-1205.test.mjs` (SO0–SO18).

## 2026-12-05: no more worktree choices on the page

You said: "I don't think we should have the worktree at the frontend."
Not merged or deployed. Not tried in the real desktop app yet: tried here in a real browser with a pretend desktop app, with before and after pictures.

What is gone from the page:
- The "Worktree" chip under the new-chat box.
- The "Worktree" box in the New environment and Edit environment form.
- The "Worktrees" part of Settings (Worktree location and Branch prefix).
- The scheduled-task form had no worktree option, so nothing changed there.

What happens now:
- A new chat always starts in the folder you chose, never in a copy made by the app.
- An environment you saved earlier with its Worktree box ticked still works. The tick is still stored, but it is ignored: its chats start in the folder itself.
- Nothing stored was deleted. The desktop app's own parts are all still there, so the app you have installed keeps working.

What stays:
- The AI can still make worktrees itself (its own tools, its helpers and /batch).
- When a chat IS in a worktree (the AI went into one, or it is an older chat that was started in one), the top bar still shows the branch with the small "worktree" tag, so you can see it. Older worktree chats open and work as before.

Two fixes that go with it:
- Coder's worktree folders no longer show up as new files in your git. When Coder makes a worktree inside a project, it adds that folder (`.coder/worktrees/` or `.claude/worktrees/`) to the project's own private ignore list inside `.git`. Your `.gitignore` is not touched. Only the worktrees folder is hidden, so a `.coder/settings.json` you want to commit still shows.
- Removing a chat that is in a worktree now says so: "This chat worked in a worktree: its copy at (folder) on branch (name) stays on disk." Nothing is deleted automatically. For a chat you have not opened since starting the app, this line needs the next desktop app build (the installed one cannot tell the page where the copy is); once the chat has run in this session it shows either way.

Tests: `coder/test/no-worktree-ui-1205.test.mjs` (new), and the new-chat and environment tests updated.

## 2026-12-05: the cloud environment code is deleted

You said: "delete the cloud stuff. Delete it." (cloud as in cloud machines.) Until now the AI's cloud environment tools were only switched off in local chats. Now their code is gone.
Code only. No stored data was deleted: saved cloud environments, old cloud chats and everything else in storage are untouched, and no button was pressed.
Not merged or deployed. Not tried in the real desktop app: tried here with the tests, the real local runner with a pretend AI, and the page's own code run on old steps.

What was deleted:
- The AI's five cloud environment tools (look up, list, change, create and switch environment), their instructions, their checks and their approval cards. Coder no longer has them in any chat, is no longer told about them, and they are off the tool list, the "find a tool" list and the sizes for the Tools page.
- The server's environment routes: listing, making, renaming and archiving an environment, the Environment window's save, picking one for a chat, and approving an environment card. Asking for any of them now answers like a route that does not exist, and changes nothing.
- On the page: the "Create new environment?", "Change the environment", "Move this chat", "Allow Coder to reach ..." and "Update the setup script" cards with their buttons, their styles, and the table view of an environment lookup.
- Two reminders that told Coder to propose a setup script through those tools, and the code for a chat that was "moved" to another environment.

Old cloud chats still open. Where one had an environment card, it now shows one quiet line, for example: "Environment change (cloud, no longer available): allowing registry.example.com". No buttons. An old environment lookup shows its plain text.

What was kept, and why:
- The "needs a key" card and its tool (request_secret). Gloopy uses it.
- The store where a cloud chat's settings and Gloopy's own keys are kept sealed. Gloopy's keys, the key card and the paused cloud chats' code still read it. Only the parts that listed and edited environments were cut from it.
- The way a chat's runner asks Coder's server for things. A local chat publishes a page through it. A test proves it still does.
- The server part that adds keys to requests outside the machine. Gloopy uses its pass.
- Local environments in the desktop app (This computer, your saved ones): not touched.

Still there for a later job (cloud-only, but not environment code): the paused cloud chat's own turn (machines, setup script, network list, wake, saving to a branch), the server calls for a cloud chat's pull requests, the scheduled cloud tasks' environment pick, and the sealed room and admin sandbox.

- Tests: `coder/test/no-cloud-env-1205.test.mjs` (NC1 to NC5). The old tools' own test file was deleted with them, and tests that used the deleted routes now set what they need straight in the store.

## 2026-12-05: saved environment variables are now encrypted, and a project's own `env` knows its place

Two small gaps from the local-versus-cloud comparison. Not merged or deployed.

**1. The variables you save in an environment are now kept encrypted on your computer.**

- Before, the desktop app wrote them as plain text in its file `local-envs.json`. Claude Code's docs say its saved variables are "stored encrypted on your machine".
- Now the app locks them with your computer's own keychain (Keychain on a Mac, Windows' built-in protection, the secret store on Linux). They are unlocked only inside the app, at the moment a chat starts, and when you open the variables box to edit them.
- A file from before is converted the first time the app reads it. Nothing is lost and nothing stays in plain text.
- The page now gets only the variables' names with the list. Their values go to the page only for the box where you edit them, as before.
- If your computer has no keychain the app can use (some Linux setups), they stay as plain text as before and the variables box says so in one line. When a keychain appears later, they are encrypted on the next read.
- If the keychain can no longer unlock them (it was reset, or the file was copied from another computer), they are not thrown away, a chat from that environment says so plainly and does not start without them, and typing them again replaces them.
- Editing an environment's name or folders without opening the variables leaves the variables exactly as they are.
- Values are never written to a log.
- **This needs a new desktop build.** It is app code. Until you install one, the page works with the installed app exactly as it did.
- Test: `coder/desktop/test/envs-encrypted-1205.test.mjs` (EN1 to EN7), with a stand-in keychain and made-up values.

**2. A project's own `env` (in its `.claude/settings.json` or `.claude/settings.local.json`).**

- The comparison said these never reach a local chat's commands. I tried it with the real local runner before changing anything: they already do, in Claude Code's order (your project-local file over the shared project file over your own `~/.claude/settings.json`), and the names a project may not set (HOME, PATH, proxies, Coder's own) are already refused. So that part of the report was wrong.
- What was really different: a project's value replaced a variable the chat had already started with, such as one from your shell or from the saved environment you picked. Claude Code's desktop docs say a settings file's value is ignored "if that variable is already in the environment Desktop starts the session with". Coder now does the same, so your saved environment and your shell win over a project's file.
- The trust rule is the same one the project's hooks have: a chat only starts in a folder you trusted in the "Trust this folder?" window, so an untrusted folder's `env` never applies. The separate "Trust this folder's settings" tick still only holds back allow rules and extra folders, as before.
- This is agent code, so it reaches the app over the air. No desktop build needed for it.
- Test: `coder/test/project-env-1205.test.mjs` (PE1 to PE4), the real local runner with a pretend AI.

## 2026-12-05: Stop in the first seconds of a chat now really stops it, and three small Schedule things

The second re-test in the desktop app (live-retest2-1204.md) passed all 5 checks and found one real bug and three small things. Each is fixed and has a test that fails on the old code (coder/test/stopfix-1205.test.mjs, SF1 to SF4).
Not tried in the real desktop app yet: tried here in a browser with the app's bridge stood in, and Stop on the real local runner with a pretend AI. Not merged or deployed.
Almost all of it is in the page, so it goes out with a deploy. One part needs a new desktop build: the app's once-a-minute schedule check now runs on the whole minute (see the second line).

- Stop pressed right after sending a message now stops it. Before, in the first seconds of a new chat the chat said "Stopped." but Coder kept going, the next message got a red "busy", and after leaving and coming back the two messages were in the wrong order. Why it happened: a message takes a few seconds to reach Coder on your computer (Coder is started, then the chat's settings are fetched, then the message is handed over). Stop in that time ended Coder, and the message, still on its way, took that for a crash, started Coder again and ran. Now a message you stopped is never handed over and never starts Coder again. The message stays in the chat with "Stopped." under it, the next message is answered normally, and the saved chat keeps the order you sent them in. It covers Stop while Coder is still being started (also the first time, or while a new version of it is being fetched), while the settings are fetched, and while the message is being handed over. And if Coder ever does answer "busy", the page now follows the turn it is busy with and sends your message after it, with no red line.
- The Schedule page now shows the time a run really starts. A task set for 12:40 AM said "starts about 3 min after its time" and "Next run 12:42 AM", and started at 12:43:03. Its own delay was 2 min 35 s, and the app only looks once a minute. The page now counts both up to the whole minute: "about 3 min" and "Next run 12:43 AM". In the desktop app the check now runs exactly on the minute, so the run starts at 12:43:00 and not some seconds later. The page part works with the app you have installed (the start can still be off by some seconds there); the exact start needs a new desktop build.
- A scheduled run is in the sidebar the moment it starts, with its working dot and the task's name. Before, the Schedule page said "Running" a few seconds before the chat showed up, because the page waited for Coder's server to make the chat first. The row opens nothing for that moment; then the chat's own row takes its place. If the run could not start, the row goes away.
- Deleting a task no longer asks to archive a chat you already removed (that gave a harmless 404 in the console). Only chats that are still there are archived, and they move to Archived in the sidebar at once.
- One older test changed with this: it expected "about 3 min" and "11:11 PM" for a delay of 3 min 7 s; the right answer is now "about 4 min" and "11:12 PM", the minute it starts.

## 2026-12-04: what the re-test found, fixed

The re-test in the desktop app (live-retest-1204.md) passed all 8 fixes and saw six new small things. Each is fixed and has a test that fails on the old code (coder/test/retestfix-1204.test.mjs).
Not tried in the real desktop app yet: tried here in a browser with the app's bridge stood in, and the cards and the plan on the real local runner with a pretend AI.
All of it is in the page, so it goes out with a deploy. No new desktop build is needed.

- A card left waiting when you press Stop now says "Stopped" and has no buttons. Before, it kept Allow and Deny and "Waiting for your approval" as soon as the next turn ran, and clicking Allow did nothing. Same for question cards and plan cards, and when Coder's runner dies in the middle. It stays that way after leaving the chat and coming back, and it is saved with the chat. Old chats with such a card are fixed the same way.
- Approving a plan no longer renames a chat you named yourself. Claude Code does the same: a plan gives the chat a title "unless you've already named the session". A chat you never named still takes its plan's title, and the header and the sidebar always show the same name. Why it happened: Rename did record "named by hand", but a local turn never told Coder.
- Scheduled tasks start a few minutes after their time on purpose, as Claude Code's do ("a small delay of a few minutes after the scheduled time", always the same for a task; the app looks once a minute). That is why 11:08 PM started at 11:11. The timing is unchanged; the page now says it: "starts about 3 min after its time" in the list, under the next run (with why), and in the form.
- The open Schedule page keeps itself up to date. When a run starts, History shows it as "Running now" with its chat; when it ends, the finished run and the new next run show. It also looks again every 15 seconds. It does not redraw while you type in the form.
- Description is optional in the new-task form and says so. Left empty, it is filled in from the first line of the instructions (Claude Code's dialog fills it in from the instructions too). "Write a description." is gone.
- No more 404 in the console for a deleted page: the chat no longer asks for a page's preview before it knows the page is still there.

## 2026-12-04: the Terminal button in the top bar is now just its icon

You asked to drop the word and keep only the logo. In a local chat in the desktop app, the button between "Open in" and the three dots is now the small ">_" icon (the same one the page already uses for the "Local" line and for command steps), with no word.

- It is the same size as the side-panel button next to it, so it is as easy to hit as before.
- Hovering shows "Terminal (Ctrl+`)". Screen readers still read it as "Terminal".
- It still opens and closes the terminal, and it still gets the grey pressed look while the terminal is open. Works in dark mode.
- Nothing else moved: "Open in", the three dots and the Panes list (where the word Terminal stays) are as they were.
- One thing outside the button, fixed with it because this change made it show: the bar is shorter now, so the three-dots menu opens a little further left. When the terminal was minimized and floating in the top-left corner, it covered that menu. The menu now opens on top of it.
- Not tried in the real desktop app yet: tried here in a browser with the app's bridge stood in. Not merged or deployed.
- Test: `coder/test/term-icon-1204.test.mjs` (TI1 to TI3).

## 2026-12-04: what the live test found on the page, fixed

The live test of the desktop app (live-test-1204.md) listed these. Each is fixed and has a test that fails on the old code.
Not tried in the real desktop app yet: tried here in a browser with the app's bridge stood in, and the plan card on the real local runner with a pretend AI.

- "Keep planning" on a plan card no longer ends the turn in silence. Coder is told the plan was not approved, stays in Plan, and either improves the plan or asks you what to change. The card now says "Kept planning · still in Plan".
- The Plan switch stays where you put it. It used to go back to Manual a few seconds after each turn. It is now kept for each chat on this computer: after the turn, after leaving the chat and coming back, after restarting the app.
- Approving a plan turns Plan off and the chat is in Manual, on the switch and for real. Before, the switch said Manual but Coder was in "Accept edits" for the rest of that turn and wrote files without asking. Now it asks, as your Tools page says. The card says "Approved · Manual".
- The Schedule form offers Manual or Plan only (it listed five modes). Under the box it says what happens when nobody is there: a card not answered in 5 minutes stops the run and History says "Needs your answer"; to let a task run by itself, set the tools it needs to Always allow on the Tools page. A task you saved earlier with another mode keeps it and still runs in it.
- The Schedule form has an effort picker (the same efforts a chat has). The effort is saved with the task and used by its runs. The desktop app keeps it from its next build; until then the page keeps it on this computer, so it works today.
- A scheduled run no longer pulls the screen to its new chat. It starts in the background: the chat appears in the sidebar with its working dot, you stay where you are, and you are notified when it finishes or needs an answer. It also no longer waits for the chat on screen to finish its turn.
- A deleted page is gone from its chat: no "1 running task" (Watching page), no pill under the box, and the page's card in the chat says "Deleted · its link no longer works". Also after a restart.
- A running /loop shows whenever its chat is open: a grey line over the box says what loops, how often, when the next round is, and "Type /loop off to stop it". The loop is also in the running tasks, with a Stop.
- Tools page words: "In Manual, each tool does what this page says" (it said Auto), "Your Permission rules come first" (it named the repository's rules). The SendUserFile row is gone (a local chat has no such tool). The notification row now says "Send you a notification" (it said "Notify your phone"); it stays because Coder can still notify you on this computer.
- Settings in the desktop app no longer shows "Longest one may run: 2 hours". It says a background command has no time limit on this computer.
- The Trust window says the full text for every folder: hooks run once you trust it; allow rules and extra folders stay off until you tick the box on the Permission rules page. Why the short one showed: the fuller words only appeared for a folder whose settings ask for something, and the Schedule form had its own copy of the short text. Both places now use one text. Nothing in the desktop app's own code had a copy.
- The small preview on a page's card now loads. It was framed in a way that made the browser refuse its one request, which printed about 40 CORS errors. It is also no longer loaded again and again while Coder works.
- New chat no longer asks GitHub for repositories while GitHub is not connected (a 409 each time).
- Gloopy's tab mark is no longer asked when nobody is signed in, or again once Gloopy is known to be paused; and Coder's server now answers that question with a plain "no" while Gloopy is paused (it answered 503).
- Different from Claude Code, on purpose: its schedule form has no effort picker (mode and model only), and its plan card has two Yes choices; Coder has one Approve, which goes to Manual.
- Needs a new desktop build: only the effort kept by the app itself (coder/desktop/scheduled.js). Everything else is the page, Coder's server, or the agent's code, which reaches the app by itself.
- Tests: `coder/test/livefix-page-1204.test.mjs`. Older tests that expected a scheduled run to open its chat were updated to open it from the sidebar.

## 2026-12-04: fixes from the live test, the agent's side

The live test in the desktop app found four things in how Coder itself behaves. Each was compared with Claude Code first (its docs and the real program, version 2.1.336).

- **No more yellow "Language server couldn't start" warning.** After Coder edited a .js file on a computer with no language server installed, a yellow warning showed. In Claude Code, code intelligence comes from a plugin you install; with none installed an edit shows nothing. Now a local chat is quiet when the server is simply not installed. If the AI asks for code intelligence anyway, it is told plainly: no language server is installed for that kind of file, and the command that installs one (`npm install -g typescript-language-server typescript`, or `npm install -g pyright` for Python). When a server is installed, its problems after an edit still show, as before. A server that is installed but broken still warns.
- **Sleep.** `sleep 25; echo done` was refused in the test. Claude Code refuses exactly that too, with the same words ("Blocked: sleep 25 followed by: echo done. To wait for a condition, use Monitor with an until-loop…"): its rule is a command that starts with a sleep of 25 seconds or more. That stays. But Coder was stricter in one place: it also refused a lone short sleep (`sleep 3`, `sleep 20`). Claude Code runs those now, so Coder does too. The Bash tool's own text was updated to say the one rule.
- **"What branch am I on".** The AI ran `git branch` although Coder now gives it the git status at the start. Checked: the snapshot (branch, main branch, changed files, recent commits) really is in the first message, also when the agent runs from the downloaded folder with a space in its name, and for a folder opened a moment ago. Nothing was missing; the model simply chose to check. No change.
- **Names in the / menu.** The skill that named Claude Code belonged to the test machine. Coder's own built-in skills name no vendor; a test now keeps it that way.
- Different from Claude Code, said plainly: Coder knows two language servers (TypeScript/JavaScript and Python) and finds them on your computer; Claude Code takes any language from a plugin. Language servers from plugins are still not started by Coder.
- Tests: `coder/test/livefix-agent-1204.test.mjs` (the real local runner, a made-up model). Two older sleep tests were updated to the new rule.
- Not tried live in the desktop app yet.

## 2026-12-04: today's local work put together (the merge)

- Three pieces of work were made side by side today: pictures and files in a local chat, the turn that keeps going when you leave the chat (with your Settings and Memory pages, /autocompact and /loop), and the Bash tool on your own computer. They are now one.
- A local message with a pasted picture and an attached file now also carries your Settings page's hooks and your Memory page's instructions. Before the merge each piece built the message its own way.
- Leave a chat while Coder works and come back: the message still shows its picture. One thing was fixed here: after a few seconds away the small picture over your message was gone when you came back. It stays now.
- What is saved on Coder's server while the turn runs never holds a picture, the same as at the end.
- A message sent for you (a /loop round, a queued message, line comments that waited) does not take a picture that is sitting in the box.
- No command says "isn't available in a local chat yet" any more: /autocompact works locally, and the effort Grok never had is gone.
- A helper in a local chat is told once that it is on your computer, and runs your own gh.
- The code check's fixes were merged third, into the new way a local turn is followed: "Always allow" is saved as each card is clicked (also when the chat is not on screen), a runner that dies mid-turn ends the turn with a plain message (not when you press Stop), and a scheduled task's chat keeps the task's mode, on screen or not.
- One thing added while merging: a scheduled run that waits five minutes on a card is now also stopped when its chat is not the one on screen. Before the merge that check only looked at the chat on screen.
- Tests: `coder/test/merged-1204.test.mjs` runs all of it together, on the real local runner with the page. Older tests were updated to the merged code (the PDF over-the-air check, the image's file list in two tests, a line or two in the local commands, Bash and local-everything tests).
- Not tried live in the desktop app yet.

## 2026-12-04: PDFs read with nothing installed

- Before: Coder's read needed poppler for every PDF. Without it you got "pdftoppm is not installed".
- Now: with no poppler, Coder reads the PDF anyway, as text, page by page. A PDF reader (Mozilla's pdf.js, free,
  Apache licence) now comes with Coder's own code, in coder/container/vendor/pdfjs. Nothing to install, nothing
  downloaded when it runs. It arrives with the agent's code over the air, so no new desktop build is needed.
- Scanned pages: a page with little or no text is named in the answer ("likely scanned or drawn"), with how to get
  poppler (on a Mac: brew install poppler). When that page is a stored picture (a scan, a photo), Coder shows that
  picture to Grok, made smaller if needed, with no other program.
- What still needs poppler: seeing a page as it is drawn (charts made of lines, the layout, a page with text and
  pictures together). Without poppler those pages come as text only. With poppler nothing changed: every page is
  still drawn as a picture too.
- On a Mac, page 1 only is also tried with the Mac's own tool (sips). No Mac program draws a later page without
  something installed. NOT tried on a real Mac: tested with a stand-in. If sips gives nothing, the read goes on.
- Same rules as Claude Code's Read (its tools reference): short PDFs read whole, past 10 pages you give pages
  (like "1-5"), at most 20 pages at a time. The 20 MB size limit stays (its docs give no number for PDFs).
- Where Coder differs from Claude Code: Claude Code sends a short PDF itself to its model, so its model sees every
  page; Grok here takes text and pictures only, so without poppler Coder gives text (and scans). And Claude Code
  refuses a page range without poppler; Coder reads the range as text instead.
- A PDF locked with a password, or a file that is not really a PDF, gives a clear message.
- Safety: the PDF is opened in a separate small process that gets none of Coder's keys and is stopped if it takes
  too long.
- Attached PDFs in a local chat read the same way.
- Size: the agent's code sent over the air goes from 2.2 MB to 4.1 MB (the app allows 30 MB). About 1.1 MB of that
  is the tables for Chinese, Japanese and Korean PDFs.
- Seen while testing, not changed here: started as a script from a folder with a space in its name, coder-tools.mjs
  does not notice it is the script and answers nothing (its last lines compare the path as text).
- Tests: coder/test/pdf-nopoppler-1204.test.mjs. Needs the live test in the desktop app on a Mac without poppler.

## 2026-12-04: local bugs found by the tool check, fixed

Three read-only checks went through every tool in a local chat. These are the bugs from them that are now fixed.
Not yet tried in the desktop app on a Mac: all of it was tried here with the real local runner and a pretend AI.

- The space in the app's name, "Go Farther", broke every file tool in the installed app (read, edit, write, notebooks,
  search, web fetch, lsp): the path to Coder's own tools was cut at the space. Fixed, and tested from a folder named
  "Go Farther".
- The file tools needed Node installed on your computer. They now use the app's own, like the rest of Coder.
- lsp (code lookups) was stopped after 1 millisecond in every local chat. Fixed.
- Publishing a page from a local chat still failed ("Coder's server could not be reached"): the server side was opened
  earlier today, but the chat on your computer never made the call. It does now. The same fix makes page data, page
  comments, connector resources and the plugin list work in a local chat.
- /mcp typed in a local chat was sent to the AI as text. It now opens the MCP window, where a project's `.mcp.json`
  servers can be approved. The window also used to vanish after a few seconds; it now stays until you close it.
- /resume typed in a local chat was sent to the AI as text. It now says your chats are in the list on the left.
  (Claude Code opens a chat picker; Coder has no picker, the list on the left is it.)
- send_user_file was offered in a local chat and always failed. It is off there now (the file is already on your computer).
- Helpers did not know the chat is local: a helper's `gh pr create` was refused, and it was not told it works on your
  computer. Fixed. (A helper's step and time limits are untouched here: the /batch work changes those.)
- Two things only worked on Linux: a plan file when the project sets `plansDirectory`, and the check for commands still
  running in a worktree before removing it. Both now work on a Mac. When the computer cannot tell whether something
  still runs in a worktree, nothing is removed.
- /review and /security-review sent the AI the word "BASE_BRANCH" instead of a branch. They now review what Claude Code
  reviews on your computer: your branch's commits ahead of its upstream plus uncommitted changes (/security-review:
  against origin's default branch), found with git. `/review --comment` uses your own gh.
- A folder with a CODER.md no longer loses its CLAUDE.md and CLAUDE.local.md: all are loaded (CODER.md first,
  CLAUDE.local.md last), as Claude Code loads all of its files. /memory now lists CODER.md too.
- Tests: coder/test/local-bugs-1204.test.mjs (with coder/test/local-bugs-harness.mjs).

## 2026-12-04: pictures, files and the @ list in a local chat

- Pictures: a picture you paste, drop on the box or attach now goes with your message in a local chat (before, it
  stayed in the box and was never sent). It shows small over your message, as in a cloud chat.
- Files: attaching a file works in a local chat (it said "Not available in a local chat yet"). The file never goes to
  Coder's storage: the page hands it to the chat on your computer, through the desktop app, and Coder can read it.
- Where they are saved: on your computer, outside the project folder (in Coder's own folder for the chat, under
  ~/.coder/projects/). So your git never sees them, and nothing is added to your project. This is what Claude Code
  does on your own computer (its pictures go to a folder of the session, not the project). Coder is told the path.
- The @ list: typing @ in a local chat now lists the folder's files (it was empty). It leaves out what .gitignore
  names, as Claude Code's @ picker does by default.
- You can also drop files on the box now (Claude Code's desktop app: "drag and drop files directly into the prompt").
- Reading pictures: on a Mac with no ImageMagick, Coder now uses the Mac's own picture tool (sips), so big
  screenshots, GIF and WebP show. On Windows only "magick" is tried ("convert" there is a disk tool). When nothing can
  shrink a picture, the message says how to install ImageMagick.
- Reading PDFs: still needs poppler. Without it the message now says so and how to install it (on a Mac:
  brew install poppler). Claude Code reads a short PDF with nothing installed because it sends the PDF itself to its
  model; Grok's path here takes pictures and text only, so this part is not matched yet.
- Limits kept: 4 pictures and 20 files a message (as before), 25 MB a file (it passes through the app's memory).
  Pictures and files go with a message that starts a turn, not with one typed while Coder is working.
- No new desktop build needed: it works with the installed app once the agent's code updates itself. The saved chat on
  Coder's server never holds a picture, only how many there were and the files' names.
- Not tried on a real Mac yet: the sips step is tested with a stand-in. Needs the live browser test in the app.
- Tests: coder/test/local-attach-1204.test.mjs.

## 2026-12-04: the code check's problems fixed (local chats, scheduled tasks, the deploy's tests)

- Updates of the agent's code: a chat that was already open lost its file tools after two deploys. The app now keeps every version a running chat was started from, and removes old ones only when nothing runs from them. If a chat's version is gone anyway, its next message starts it again on the current version. A version named "." or ".." (it could have wiped the app's data folder) is refused.
- Scheduled tasks: a run now goes in the mode saved with the task (Accept edits, Auto, Plan; Bypass permissions only when Settings allows it). Before, every run went as Manual. The chat's switch names the task's mode.
- A scheduled run that asks for something and gets no answer for 5 minutes ends by itself: the chat says so and keeps its steps, the task's History says "Needs your answer" with what it asked, and the other tasks go on. Before, it held up every other task and its own next runs for hours.
- "Always allow": each rule is saved the moment its card is clicked, one after the other, and the server takes one change at a time. Before, three clicks in one turn kept one rule, and Stop kept none.
- If Coder's process on your computer dies in the middle of a turn, the turn ends and says what happened; the steps so far stay. Before, the chat said "working" forever.
- Memory: a chat in its own worktree keeps its memory with the project, where the Memory page and other chats look. Memories it saved under the worktree's own name are brought over. Two folders whose names differ only by punctuation (my-app, my/app) no longer share one memory; what they shared before is kept by both.
- /permissions opens the Permission rules page in a local chat (it did nothing); the docs say where that page is. /rename with no name opens the name box with no error.
- The "Trust this folder?" window now says what really happens: hooks run once trusted; the folder's allow rules and extra folders stay off until you tick "Trust this folder's settings" on the Permission rules page. (The reference app applies them at once on trust. I kept the safer way and changed the words; say if you want it the other way.)
- The deploy now installs Chromium and runs the browser tests; without a browser the test step fails instead of skipping quietly. This adds a few minutes to a deploy, and a deploy stops if the browser can't be installed.
- Tests that had been failing unseen, fixed: L-ops-20 (Disconnect GitHub is on the GitHub card under Connectors now), WF1201-8 (new "Save as command" words and its two buttons), the workflow mirror test (its fake machine listed no running workflow), SR15 (the test's own helper missed a file when run as the admin user), and the pull request test's timing.
- Tests: new `coder/test/auditfix-1204.test.mjs` and `coder/desktop/test/auditfix-1204.test.mjs`; LE4, LL7 and OTA4 made stronger.
- Needs a new desktop build to take effect: keeping a running chat's version, the "." and ".." check, "Needs your answer" in the History, and the Memory page reading a worktree's and a same-named folder's memory. The rest arrives with a deploy.
- Not changed, waiting on you: the "Allow bypass permissions mode" switch, and a Connect GitHub button. Seen and left alone: in a local chat the Plan switch goes back to off after each turn.
- Not tried live in the browser yet: this is a helper's branch, not deployed.

## 2026-12-04: ultracode removed (Grok doesn't have it)

- You said "forget about ultracode cuz Grok doesn't have it", so it is gone from Coder everywhere you or the AI could meet it.
- Gone: `/effort ultracode` and `/effort ultracode off` (typing it now gets the ordinary "Unknown effort ... Choose one of"
  answer with the real levels, in a local chat too, instead of "isn't available in a local chat yet"); the word "ultracode"
  in a message no longer asks for a workflow; the Worker no longer has the address that switched it on, and no longer sends
  the flag with a chat's jobs; the agent no longer reads the flag and its two notes to the AI about it are deleted.
- Kept: Low, Medium and High effort, and the workflow tool itself (/workflows, saved workflows as /<name>, the "Large
  workflow" warning, which now always follows the normal rule).
- A chat that was saved with ultracode on just runs at its normal effort: the old flag is ignored, no error.
- Tests: new `coder/test/no-ultracode-1204.test.mjs` (the word is nowhere in the page, the Worker or the agent's code; a turn
  that still carries the old flag sends the same requests as one without it). The workflow and local-command tests were
  updated to expect it gone. WF1201-8 still fails where it failed before (its "Save as command" step), which is not part of
  this change. The docs page text and the README never mentioned it, so they did not change.
- Not tried live in the browser yet: this is a helper's branch, not deployed.

## 2026-12-04: /batch brought up to the reference app's, for local chats

You approved building every gap found in the /batch comparison. All eleven are in, for chats on your own computer.

1. Pull requests: each helper now commits, pushes with your own git and opens its pull request with `gh pr create`. Helpers get the same git and pull request steps the chat gets. No remote, no gh, or gh not signed in: the helper keeps its branch and says "PR: none" with the reason.
2. Number of helpers: a /batch run may start up to 30 helpers (it was 10). Ordinary messages still stop at 10. The setting CODER_MAX_SUBAGENTS_TOTAL still decides when you set it. The refusal now says the real numbers.
3. Helper time limit: on your computer a helper no longer stops at 10 minutes or 40 steps. (A helper type you made yourself keeps its own step limit.)
4. Status table: right after starting the helpers, /batch shows a table (unit, status, PR) and shows it again each time a helper finishes. The last table has every pull request link.
5. Plan approval: /batch now goes into Plan mode and shows you the plan card to approve, instead of a question.
6. /simplify: a new built-in command in the / menu. It reviews the changed code for reuse, simpler code and speed, and fixes what it finds. Quality only, not bug hunting. Each /batch helper runs it before testing.
7. One real check: while planning, /batch works out one way to prove the change works (the test command, a dev server check and so on), puts it in the plan and gives it to every helper. If it finds none, it asks you.
8. Cleanup: at the start of a message, old helper worktrees and their branches are removed (30 days by default, or your cleanupPeriodDays). One with uncommitted work, unpushed commits, your own lock or a running helper is never removed.
9. Fresh start: before helper worktrees are made, the default branch is fetched if the last fetch was over a day ago. No remote or no internet: skipped quietly.
10. Fixed last line: every helper ends with `PR: <link>` or `PR: none, <reason>`. /batch reads that line for its table.
11. Unit size: units must be about the same size, each mergeable on its own, no two touching the same file, 5 to 30 of them.

- Found on the way and fixed: a helper's `gh pr create` was refused in a local chat ("use Coder's GitHub tool"), because only the chat itself was treated as local. Helpers are now treated as local too.
- Not changed, for you to decide: the chat itself still stops at 60 steps a message, also on your computer. Helpers now have no step limit there, so a helper can run longer than the chat that started it. Each step is a paid Grok call.
- Approving the plan card moves the chat to Accept edits, as every plan card does today.
- Not tried on a real Mac or with real Grok yet. The tests use real git in temp folders, a stand-in `gh` and a fake model.
- Tests: coder/test/batch-local-1204.test.mjs.

## 2026-12-04: local chats: notifications, turns that survive leaving, your settings, /autocompact, no step stop, /loop

Each part was checked against Claude Code's docs first (scheduled-tasks, settings, memory, model-config, permissions,
desktop) and copies what it does on your own computer. Nothing here needs a new desktop build: the page and the agent
both arrive with a deploy.

- Notifications: a local chat now shows a desktop notification when Coder finishes, needs your approval or answer, or
  uses its notify tool, whenever you are not looking at that chat (another chat is open, or the window is not in
  front). Before, that code was only in the cloud chats. The notify tool tells Coder the truth locally (shown on this
  computer, nothing sent to a phone), and the 3-per-job limit, which was for phone pushes, is gone locally.
- Leaving mid-turn: a turn is now followed by the app, not by the chat on screen. Its steps are saved every few
  seconds as they come. Switch to another chat, come back, or reload the page: the turn is still running, shown once,
  and saved at its end. A turn that ended while nothing watched is saved when you open the chat. A helper or
  background command that ends in a chat that is not on screen now wakes Coder there.
  Not done: if you quit the whole app mid-turn, the runner stops with it. The steps so far are kept, but the turn does
  not resume by itself when you open the app again (Claude Code resumes it).
- Your settings reach local chats: personal instructions and rules from the Memory page, hooks typed on the Settings
  page, "Show files commands change", the instruction-files choice, auto memory and prompt suggestions. They apply
  together with the files on the computer. Order, lowest first: Coder's pages, then ~/.claude on the computer, then
  the project. Instructions all apply (page first, files after). Hooks from both run. For a single on/off value
  (disableAllHooks) or a rule file with the same name, the computer's file wins. The trust note in a local chat now
  says "folder"; the safety is unchanged (the project's allow rules still wait for the switch).
- /autocompact works in a local chat (it said "isn't available"). The window is kept for the chat. The cloud's "compact
  at 92%" is no longer applied locally: a local chat compacts at the model's limit (467,000 of Grok's 500,000 tokens),
  as Claude Code does when no window is set.
- The 60-steps-per-turn stop no longer applies to a local chat's own turn. Helpers keep their own limits.
- /loop: runs while the app is open, also when its chat is not on screen. `/loop 5m check the deploy` runs on a fixed
  clock. `/loop check the deploy` is self-paced: after each round Coder picks the next wait (1 to 60 minutes) or ends
  the loop. Bare `/loop` runs the folder's .claude/loop.md, else ~/.claude/loop.md, else the built-in upkeep prompt, as
  the menu says. A loop ends by itself after 30 days. `/loop off` stops it. A loop is forgotten when the page reloads
  or the app closes.
- Tests: coder/test/local-run-1204.test.mjs (the real runner with a scripted AI, and the page in a browser with the
  desktop app stubbed). Still to do: try each part live in the desktop app.

## 2026-12-04: the Bash tool on your own computer, and cloud words Coder was still told

Not merged, not deployed, not tried in the desktop app yet (branch `helper-bashlocal`). Needs a new desktop build for
the quit fix and the per-chat scratch folder.

- Background commands have no time limit in a local chat. They were stopped after 30 minutes (2 hours at most), a
  cloud rule. A dev server now runs until it ends or you stop it. Monitors keep their own deadline.
- Coder sees your git status when a local chat starts: branch, main branch, changed files, last five commits. It uses
  your own git and only reads.
- Quitting the app ends the commands Coder started. Before, a dev server could go on after the app closed. The app now
  asks the runner to end first, the runner ends every command it started, and it does the same if the app crashes.
- The switch that drops the git instructions (`CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS`, or `includeGitInstructions: false`
  in settings) now also drops the commit and pull request steps in a local chat, not only the git status.
- Commit credit: in a local chat Coder is told to end its commit messages with `Coder-Chat: <the chat's link>` and its
  pull requests with "Made with Coder: <link>", the same lines its cloud commits had. The `attribution` setting in
  `~/.claude/settings.json` or the project's settings changes or hides them. Your call if you want a different default.
- Ctrl+B moves the running command to the background (the same as the "Run in background" button, whose tooltip now
  says the key). No screenshot: nothing else on the page changed.
- Low memory on a Mac: the low-memory warning and the low-memory stop read Linux files only, so on a Mac they never did
  anything. They now read the Mac's own figures. The memory cap for commands is Linux only (as in the reference app) and
  is skipped with a plain reason.
- Hooks get a command's real error output (`stderr`) in a local chat. It was always empty.
- "Yes, and don't ask again": checked, nothing changed. A local chat's rule is saved on your account for that folder on
  that computer and comes back with every message. The reference app writes it into the project's
  `.claude/settings.local.json` instead; Coder does not. Say if you want that.
- Each local chat has its own scratch folder (`/tmp/coder-scratch/<chat>`). Before, every chat and project shared one.
- Writing in a project's `.git` folder now asks you first in a local chat. It was refused outright.
- A workflow saved as "personal" is found again: Coder reads `~/.claude/workflows/` on each message.
- Wording in a local chat: no more "30 minutes", "no secrets in their environment", "never try to read secrets or the
  machine's environment", "never saved to the branch", "a cloud Chrome", "screenshot with Playwright or Chrome", "the
  chat's sandbox", "kept on their account". Search is "find and grep, rg when installed". The two browser tools the
  Browser pane cannot do (new tab, resize) are no longer offered. The / menu's lines for /permissions, /status,
  /doctor, /design-sync, /review, /security-review and /team-onboarding say what is true on your computer.
- Also removed "as in Claude Code" from what the AI is told in a local chat (one sentence about gh).
- Skipped on purpose: the sandbox, Windows (PowerShell, Git Bash path), and the parts other helpers have.
- Not known without a real Mac: the Mac memory figures (tested with made-up `vm_stat` output), quitting the real app,
  Ctrl+B in the real window, and `/tmp` being `/private/tmp` on a Mac.
- Tests: coder/test/bash-local-1204.test.mjs (16, with real processes and real git).

## 2026-12-04: GitHub and cloud leftovers made local

- Schedule: the sidebar's Schedule is now the tasks on this computer (pick a folder and a time; it starts a new local
  chat). The page says plainly that tasks run only while the desktop app is open and the computer is awake. The cloud
  form with its GitHub Repository picker is gone. Old cloud tasks are still listed ("Old cloud tasks") to read and
  delete: they could not run any more, because they started cloud chats. In a browser the page says to open the app.
- A local chat no longer has the scheduling tools: Coder used to say "Scheduled" and nothing ran. It now sends you to
  the Schedule page (or /loop). /scheduled opens the Schedule page.
- Memory: shows what Coder remembers about a folder on this computer: pick the folder, open a memory, Edit it. Needs
  the next desktop build to list any folder; until then it shows the open chat's folder. Memories saved by repository
  before are still there to read under "Saved by repository".
- Permission rules: the page works in a local chat (it said "which repository?"). Rules are kept per folder per
  computer, shared by that folder's chats, and "Always allow" on a card now lasts into the next chat.
- Tools page: the cloud-only rows (scheduling tools, Undo) are hidden. The GitHub card on Connectors says chats on your
  computer use your own git and gh.
- Pages: publishing a page from a local chat was refused by the server ("not a job's call"). The server now accepts it.
  (Correction, same day: it still did not work, because the chat on your computer never made the call. Fixed in "local
  bugs found by the tool check, fixed", above.)
- Wording: "repository" became "project" or "folder" in Settings, Skills, helpers and the docs page.
- Checked and already fine: a local chat's header (folder, no branch, no See changes), share, rename, archive, delete
  with GitHub disconnected.
- Tests: coder/test/local-everything-1204.test.mjs, coder/desktop/test/memory-1204.test.mjs.

## 2026-12-04: second sweep: more cloud parts removed

- The old cloud chats' browser window (Asleep, Wake, "this chat's machine") is gone. The Browser bubble and Watch now
  show only in a local chat in the desktop app.
- Wording that talked about Coder's cloud machine now talks about your computer: Settings (hooks), the Tools page (Bash,
  PowerShell), Permission rules help, Connectors, the "not answering" error, the sign-in tagline ("on your own computer").
- The Docs page's "Where commands run" says commands run on your own computer, not on a cloud computer that sleeps.
- /review in the / menu no longer promises pull request comments. Every other / command works locally or may come
  to local chats later (/autocompact, /scheduled), so they stay.
- Settings' "Show files commands change" now names the local modes (Manual, Plan, Bypass), not Auto.
- Tests: coder/test/no-cloud-1204b.test.mjs.

## 2026-12-04: Schedule: GitHub-event tasks removed (time only)

- The Schedule page now says "Tasks that start a new Coder chat on a time." The New task form's Trigger picker offers
  Schedule and Webhook only; the GitHub event choice, its event list and the "needs a repository" rule are gone.
- An old GitHub-event task still shows in the list as "GitHub event (no longer runs)", so you can delete it.
- The server refuses any new GitHub event source with a clear message. Time tasks and loop wake-ups work as before.
- Tests: coder/test/schedule-no-ghevent-1204.test.mjs (code checks, server refusal, browser check of the page and form).

## 2026-12-04: the last cloud parts removed from the page

- Coder is local only, so these cloud-chat pieces are gone from gofarther.dev:
  - In a chat's top bar: Push, Create PR / Create draft PR, the Auto-fix switch, the Read-only badge, and Download patch
    (under See changes). The pull request link and See changes stay.
  - The /autofix-pr command.
  - In a plain browser, New chat's repository list and "Or open any public repository" form. It now just says to open
    the desktop app.
  - The Cloud environment picker on a scheduled task's form, and the environment name under "Runs with".
- The "!" shell hints now say "on this computer" instead of "on Coder's machine".
- Old chats, Schedule, Memory, Pages, Tools, Settings, Plugins/Connectors and Gloopy are unchanged. The Worker's routes for
  these buttons are still there (nothing on the page calls them now).

## 2026-12-04: nothing waits for GitHub any more

- New chat no longer swaps to a "Connect your GitHub" screen when GitHub is disconnected: the new-chat screen opens and you pick a folder on your computer.
- A message the server refuses with "connect GitHub" now shows that as a line under the box, instead of covering the whole app with the Connect GitHub screen.
- Memory's repository menu only asks GitHub when it is connected; otherwise it lists the repositories your chats already name. With none, it says your personal instructions and rules work without one (it used to say "Connect GitHub first").
- Already fine without GitHub: Pages, Schedule, Tools, Permission rules, Settings, Plugins, Connectors (the GitHub card there just stays hidden until GitHub is connected).
- The server's "connect GitHub first" answers are only on GitHub-only things (repository list, code review, cloud chats, branches, cloud files and changes); local chats never reach them.
- Tested in the browser with GitHub disconnected: `coder/test/no-github-1204.test.mjs`.

## 2026-12-04: the sidebar no longer greys out without GitHub

- After Disconnect GitHub, the left sidebar went grey (an old rule from the cloud days). Coder is local now, so the sidebar works whether GitHub is connected or not.

## 2026-12-04: Repositories removed from the sidebar (Coder is local now)

- The Repositories item is gone from the left sidebar, and so is the Repositories page it opened (its repository list,
  Code review settings per repository, and its Disconnect button; Disconnect is still in Settings).
- The old address gofarther.dev/repositories now just goes back to the chat. Pages and Schedule sit right under New chat.
- The Memory page's repository picker, New chat and local chats are unchanged.

## 2026-12-04: to test later

- Pages from a local chat: ask Coder "make me a page that says hi". It should appear under Pages with a link that opens.

## 2026-12-04: local chats: one switch, Manual or Plan

- The four-option mode menu (Manual, Accept edits, Plan, Auto) is gone from local chats. There's one switch again, Manual or Plan, as before. The new-chat page has the same switch.

## 2026-12-04: question cards wait in local chats; "Allowed once" no longer stays

- Local chats: a question or permission card now waits until you answer, like Claude Code. Before, after 5 minutes the chat paused and your answer did nothing. (Reaches the desktop app on its own: restart it after the deploy.)
- When you click Allow once, the card goes away and only the step that ran stays, like Claude Code.
- Memory page: the repository list no longer cuts off "No memories yet".

## 2026-12-04: desktop-23 wouldn't open ("Cannot find module './scheduled'"): fixed

- `scheduled.js` (scheduled tasks on this computer) was never in the list of files packed into the app, so the app stopped
  at launch. Added, and a new test (DK13) fails the build whenever a file the app loads isn't packed.

## 2026-12-04: Why the Mac build kept dying: a test killed every process on the build machine

- A desktop test used a pretend dev server with process id 1. Stopping it ran `kill -1`, which on a Mac ends every process
  the user owns, GitHub's build runner included ("lost communication"). Windows uses another kill, so it built fine.
- Fixed in the test, and in the app itself: it never sends a kill to process id 1 or lower (`desk.js`, `local.js`).
- Test: DK11.
- **Then the Mac terminal itself:** on a Mac it couldn't start a shell ("posix_spawnp failed") because node-pty's
  `spawn-helper` had lost its run permission. Now made runnable after install, after the Electron rebuild, and by the app
  before a terminal starts (`fix-pty.js`). Test: DK12.

## 2026-12-03: Cloud parts deleted from the screen

Owner: "delete everything from the frontend related to the cloud". Deleted from the page (`coder/public`), as code, not hidden:
- **Environments:** the environment chips by the message box, the Environment button and its window (network access,
  secrets, setup script editor, variables, repositories, name, description, archive), and the Cloud group in the new-chat
  environment menu. Local saved environments (This computer, + New environment) stay.
- **Start-up steps:** "Setting up a cloud container", "Cloning repository" and the rest while a cloud chat started.
- **The old Cloud | Local switch** and its folder list, and the cloud chats' starting-branch and "+ Repository" chips.
- **The cloud chats' right panel** (switched off since 16 November) and dead styles for all of the above.
- About 450 lines of the page's code and 80 style rules.

Kept: Gloopy (it moves to local later), old cloud chats (still readable in Recents, with their cards), schedules, memory,
and everything that works in local chats. Tests updated to match; the full test run passes.

## 2026-12-03: The desktop app gets new agent code without a new build (over the air)

- Each deploy now also puts Coder's agent code (what runs local chats) on the site. The desktop app checks for it when it
  opens and every hour, downloads a new version, checks its size and fingerprint (SHA-256), and new chats use it. If
  anything is off (offline, wrong fingerprint), it keeps the version it has, or the one packed in the app.
- So fixes to the agent need only the deploy button, not a new desktop build. A new build is only for the app's own frame
  (windows, terminal, updater). This needs one more desktop build to turn on, then it's automatic.
- Tests: `coder/desktop/test/agent-ota.test.mjs` (OTA1-5).

## 2026-12-03: Local chats do GitHub like Claude Code: your own gh, through bash

- On your computer, Coder now opens pull requests, comments and pushes with **your own `git` and `gh`** in bash, exactly
  like Claude Code on your computer (`gh pr create`, `gh api -X POST …`). Before, bash refused those (a cloud leftover)
  and local chats have no GitHub tools, so there was no way to make a PR from a local chat.
- Cloud chats (paused) keep their GitHub tools, as before.
- **Claude Code's commit and PR steps** are now in local chats' instructions: look at status, diff and log first, write the
  message about the why, add files by name, never skip hooks or amend after a failed hook; for a PR, read every commit on
  the branch, push, `gh pr create` with a Summary and a Test plan, then give you the PR link. Asking before a command stays
  with Coder's permission modes.
- Tests: LL7 and LL8 in `coder/test/local-like-local-1203.test.mjs`.

## 2026-12-03: The desktop Terminal can move, and the side panel lists the panes

- **Move it:** drag the Terminal by its tab or its top row and drop it on the left, the right or the bottom of the chat.
- **Side panel:** in a desktop local chat, the side panel now has a **Panes** card: Terminal and Browser (with Open or
  Minimized beside them) and a **+** menu to open one.
- **⋮ beside the Terminal button:** Terminal, Browser, and Show / Hide side panel.
- **Minimized with the side panel showing:** the terminal sits below the panel's cards and can't be moved there; hide the
  panel and it floats in a chat corner again.
- Fixed tests the earlier chat left out of date when it removed the Cloud | Local switch and the Cloud badge.

## 2026-12-03: The desktop Terminal works like a full terminal (beyond the docs)

Owner: "go against the docs entirely". The reference app's docs only describe the pane, so the terminal itself now does
what VS Code's and the Mac's own terminals do:
- **Links:** Cmd-click (Ctrl-click on Windows) a web address in the terminal to open it in your browser.
- **Copy / paste:** Mac: Cmd+C, Cmd+V. Windows and Linux: Ctrl+Shift+C / Ctrl+Shift+V; Ctrl+C copies when text is selected
  (otherwise it stops what's running), Ctrl+V pastes.
- **Find:** Cmd+F (Ctrl+Shift+F): a small box at the top right shows "1 of 3"; Enter for next, Shift+Enter for previous, Esc
  closes it.
- **Clear:** Cmd+K (Ctrl+Shift+K). **Select all:** Cmd+A (Ctrl+Shift+A).
- **Right-click menu:** Copy, Paste, Select all, Find, Clear.
- **Windows:** the terminal starts PowerShell 7 when it's installed, else Windows PowerShell (it used to start cmd.exe).
- The popped-out terminal window gets links, copy, paste, clear and select all too.
Tested in a browser with the desktop app faked. Not tried in the real desktop app yet.

## 2026-12-03: The desktop Terminal gets the docs' pane controls (resize, Minimize, Ctrl+\\)

Picked up from the "coder" chat, whose machine died before it saved its last terminal work. Checked the Terminal against the
reference app's desktop docs and added what was missing:
- **Resize:** drag the terminal's left edge to make it wider or narrower.
- **Minimize** (– in its top row): it shrinks to a small box in a corner of the chat and keeps running; the chat gets its room
  back. Hover it to see its top row; drag that to move it to another corner; drag its inner corner to resize it; ⤢ Expand
  brings it back. Ctrl+` also brings it back.
- **Ctrl+\\ (Cmd+\\ on Mac)** closes the pane that has the focus (the terminal or the browser).
- Not copied: dragging panes around into any layout. Coder's desktop app has one terminal panel and the floating browser,
  not a free pane grid, so there is nothing to rearrange yet.
Tested in a browser with the desktop app's bridge faked (the page test). Not yet tried in the real desktop app.

## 2026-12-03: The desktop Terminal is a panel on the right, like the reference app's

- The Terminal now opens as a white panel down the right side, full height, instead of a dark strip at the bottom.
- Its top row: >_ Terminal, + for another terminal, ⋯ (holds "Pop out into its own window"), ⤢ to make it wider, ✕ to close.
- With one terminal the tab just says "Terminal"; with more they are numbered and each gets its own ×.
- The Browser bubble moves left so it stays beside the chat, not on top of the terminal.
- Tests: LD2 and NC6. Not built into a new desktop app yet.

## 2026-12-03: The desktop Browser is the cloud browser's window again

- In a local chat in the desktop app, the browser now opens from the same 🌐 bubble, in the same floating window as the cloud one had: "🌐 Browser" title bar with its status (Closed / Live), ⤢ to fill the chat (or double-click the bar), ✕, ‹ › ↻ and the address. You drag it by its bar.
- Your app's page shows inside that window (the desktop app's own browser view). Coder's browser tools drive the same view.
- Dev servers (Start, Open, Stop, Stop all) and Clear browsing data moved into its ⋮ menu. The "Browser" word button in the top bar is gone; ⌘⇧B / Ctrl+Shift+B still opens it.
- The chat no longer narrows when the browser opens; the window floats over it.
- Also: removed a leftover "☁ Cloud" tag from a chat's top bar.
- Tests: `coder/test/local-desk-1202.test.mjs` (LD2 opens it from the bubble).

## 2026-12-03: No GitHub wall, and nothing from the cloud on the page

- The home screen no longer stops at "Connect your GitHub". You go straight to a new chat. GitHub is optional (for your repositories list and pull requests).
- Repositories: no Cloud/Local switch, no "paused" note. Not connected yet? A Connect GitHub button shows in that page.
- Recents no longer says "Connect GitHub to start."
- Everything cloud is gone from the page: the Cloud group in the environment menu, the Cloud/Local badge on chats, the cloud environment pickers and rows, "Cloud scheduled tasks", and Gloopy's tab (Gloopy ran on a cloud computer).
- In a browser (not the desktop app), new chat says to open the desktop app.
- Tests: `coder/test/no-cloud-1203.test.mjs`.

## 2026-12-03: The saved-workflow note no longer shows a hidden folder name

After you save a workflow to a repository, the note now says "Saved to this repository's workflows" instead of showing the folder's path, because that path has a name we never show you.

## 2026-12-03: GitHub part of the desktop app done; line comments wait for Coder

- The Changes card sits in the right panel: changed files, the diff, comments on single lines, Create PR, the pull request's checks and its menu, and an Auto-fix switch. Old chats show it too.
- Comments you send (Ctrl/Cmd+Enter) while Coder is still working are now held, with the note "Your comments will be sent when Coder finishes.", and sent as one message when it finishes, as the reference app does. Before, nothing was sent.
- Tests: `coder/test/local-pr-1203.test.mjs` (9 pass).
- The first deploy stopped on 10 tests the day's merges had broken. Fixed: Coder's machine image now copies `coder-preview.mjs`; a rule naming the remote environment server (`mcp__Claude_Code_Remote`) matches exactly again (other connector rules still ignore capitals); the new style rule sits under `#gfApp`; six tests updated for the new desk and settings code.

## 2026-12-03: Desktop extras in (Open in, terminal, browser pane, notifications)

In a chat that runs on your computer, the desktop app now has:
- **Open in:** opens the chat's folder in Terminal, Finder or Explorer, VS Code, Cursor and other editors it finds.
- **Terminal** (Ctrl+`): real terminals at the bottom, a tab each, and each can pop out into its own window.
- **Browser** (Cmd/Ctrl+Shift+B): a pane beside the chat with back, forward, reload and an address bar. Its Dev servers menu starts and stops the servers listed in the project's `.claude/launch.json`, and a running server shows a card in the chat with an Open button. A web page, PDF or video Coder mentions opens in it, but only from inside the folder. Coder can use it to check its own work.
- **Notifications:** one when a chat finishes while you're looking at another window.

Neither pane ever covers the message box. The page's tests were updated to the new panes and pass. Not tried yet: the real terminal (node-pty) and starting real servers. Building node-pty is heavy and kept the work machine restarting, so those get tried in the real desktop app.

## 2026-12-02: Local chats get Open in, a Terminal, Preview and "finished" notifications (desktop app)

- **Open in ▾** at the top of a local chat opens its folder in Terminal, in Finder (Explorer on Windows), or in an editor the app finds on your computer (VS Code, Cursor, Zed, Windsurf, Sublime Text). Only editors that are installed are listed.
- **Terminal** (or Ctrl+`) opens a terminal pane at the bottom, in the chat's folder. Type a command, press Enter, see what it prints. Restart starts the shell again. It is a simple line terminal: full-screen programs (vim, top) don't work in it yet.
- **Preview ▾** lists the dev servers in the folder's `.claude/launch.json` (same file and fields as the reference app: name, runtimeExecutable, runtimeArgs, port, cwd, env, autoPort, program, args, url). Start runs one (on the next free port if its port is busy, unless autoPort is false), and opens it in its own preview window; Open, Stop and Stop all are there too. A non-localhost address asks you first.
- **Notifications:** when a local chat finishes its turn and you aren't looking at it, the app shows a system notification. On by default; turn it off in Notifications ("Turn off here").
- Not done yet: Coder creating launch.json itself, Coder checking its own changes in the preview (screenshots, auto-verify), and the preview as a pane inside the window (it is a separate window for now).

## 2026-12-03: Local chats started with almost no settings (fixed)

When a chat started on your computer, the desktop app handed Coder the name of the saved environment instead of the computer's settings (the list of where programs live, your home folder and so on). It came from two of today's pieces landing together. Coder now gets the full settings again. The end-to-end test that runs a real chat on the computer caught it, and it passes now.

## 2026-12-03: Local chats get Auto's checker, an optional sandbox, and scheduled tasks on your computer

- **Auto mode's checker now works in local chats.** In Auto, a command that changes things is judged by the second AI check first, through Coder's Worker like the chat's own AI calls. The check is told it is your own computer, so your files outside the folder count as your real data. Manual mode never asks it.
- **Optional sandbox for commands (off by default).** Turn it on with `"sandbox": { "enabled": true }` in `~/.claude/settings.json` or the project's `.claude/settings.json` / `.claude/settings.local.json`. On a Mac it uses Seatbelt; on Linux it uses bubblewrap (`bwrap`). Commands can write only to the folder, a temp folder, added folders and `allowWrite`. Settings files and `.git/hooks` stay locked. `denyRead`, `allowRead`, credential deny entries and `excludedCommands` work. There's no network unless `allowedDomains` lists hosts. Then a proxy on a private file socket checks each host (nothing listens on the network). If the computer can't sandbox, commands run as before, unless `failIfUnavailable` is true; then they are not started.
- **Not done yet (sandbox):** asking you about a host that isn't on the list (it's refused for now), auto-allow mode, the "retry outside the sandbox" step, masking credentials, and the `/sandbox` panel. It's only been tested on Linux with a stand-in for bubblewrap: no real Mac or bubblewrap run yet.
- **Scheduled tasks on this computer (desktop app).** Go to Schedule, then "Scheduled on this computer →", or + New task → "On this computer". Each task has a name, description, instructions, permission mode, model, folder and how often it runs (Hourly, Daily, Weekdays, Weekly, Manual or Custom cron; at most once an hour). The app checks every minute while it's open. Each task waits a small fixed delay. After sleep or a restart it runs one catch-up for the latest missed time in the last 7 days and shows a notification. History lists skipped runs and why. Instructions are saved in `~/.coder/scheduled-tasks/<name>/SKILL.md`. Each run opens as a new local chat (it switches the window to that chat).

## 2026-12-03: Local worktrees: where they go, branch prefix, clean-up, shown in the chat

- Settings now has **Worktree location** (a folder such as ~/worktrees; each project gets its own subfolder; empty keeps them in the project's .coder/worktrees) and **Branch prefix** (put before every worktree branch, such as ana/). Desktop app only.
- Archiving a local chat: a worktree with no changes is removed right away; one with changes is kept, and removed about 30 days after the archive or the last open, whichever is later (checked when the app starts). Unarchive keeps it. Branches are never deleted.
- A local chat in a worktree shows its branch with a "worktree" tag; hover shows the folder.
- The recent-folders list now holds 50 folders (was 8), so the environments made for you see a month of folders.
- Not tried live in the browser yet (the desktop app is needed).

## 2026-12-02: Saved local environments on the new chat screen

- **The environment menu** (under the message box) now lists "This computer" and your saved environments under Local, with "New environment" at the bottom. Hover a saved one and click the gear to edit or delete it. Cloud stays greyed and "Paused".
- **New environment / Edit environment** has a name, the folders Coder works in (a new folder asks "Trust this folder?" first), Environment variables (one `KEY=value` per line, then Done) and a Worktree switch. Create environment / Save; Delete environment in Edit.
- **Picking a saved environment** hides the folder button, because the environment already holds its folders. Its first folder is where the chat works; the others are extra folders Coder may use. Only chats started from it get its variables (PATH and the app's own variables are not taken from here).
- **Worktree** is now a switch in the row. On: the chat works in its own git worktree, `<project>/.coder/worktrees/<chat>` on a branch `worktree-<chat>` (gitignored files listed in `.worktreeinclude` are copied in). A folder that isn't a git repository just works in the folder itself.
- **Made for you:** the first time, the app makes up to eight environments from the folders you used most in the last month. You can edit or delete them.
- **Shortcuts:** Cmd+Option+1–9 picks an environment (1 = This computer), Cmd+Option+0 opens New environment (Alt on Windows).
- All of this is kept by the desktop app on your computer, not on our server. No SSH, WSL or Cloud tabs: cloud is paused.

## 2026-12-03: Local chats get /btw, /memory, /goal, /add-dir, /loop, Esc twice and more Rewind

- **/btw** in a local chat asks a quick side question about the saved conversation, as in a cloud chat.
- **/memory** lists your instruction and memory files on this computer (your user file, the project's, the local one and auto memory) and opens one to edit; a file that doesn't exist yet is made when you save it. Links are left alone. It also turns auto memory on or off for that folder on this computer.
- **/goal** is kept on the chat; each local turn checks it, as a cloud chat does. /clear clears it.
- **/add-dir <path>** adds a working folder for this chat on this computer, sent with each message.
- **/loop [interval] <prompt>** (also /proactive) runs the prompt now and again each interval (at least a minute, 10 minutes if none) while the chat is open in the app and Coder isn't working. /loop off stops it.
- **Esc twice** with the box empty opens Rewind; with text in the box it clears it.
- **After /clear, Rewind shows "/resume (previous session)"** at the top, to go back to the conversation from before /clear, until the page closes.
- **A message you type while Coder works** goes to the running turn (it reads it when its running steps finish); one it never read goes out as the next message. In Rewind it's marked "No code restore": the conversation can go back to it, not the code.
- Still not in local chats: /scheduled, /autofix-pr, /autocompact and /effort ultracode.
- Tests: `coder/test/local-cmds-1203.test.mjs` (and LF9 in `local-fixes-1203` now checks /scheduled). Tried in a browser with the desktop bridge stubbed; still needs a try in the real desktop app.

## 2026-12-02: Local chats get /clear, /compact, /context, /rewind and more

- **Now working in a local chat** (they said "isn't available in a local chat yet"): /clear (and /reset, /new), /compact with or without what to keep, /context, /rewind (and /checkpoint, /undo), /tasks (/bashes), /workflows and /status (it now shows the chat's folder).
- **/clear** empties what Coder reads; the chat stays on screen above a line, your files and memory stay, and the next message runs the "clear" hooks.
- **/compact** runs on your computer as its own turn that only makes the summary. /context shows the grid after Coder's next answer.
- **Rewind, like the reference app's checkpoints.** Every message you send makes a checkpoint, kept on your computer in `~/.coder/projects/<folder>/checkpoints/`. Only files Coder's write and edit tools changed are kept (a later command's change to such a file is undone too; files only commands touched stay as they are). Links and hard-linked files are skipped and said. Nothing is committed in your git. The menu: Restore code and conversation, Restore conversation, Restore code (only when there is code to put back), Summarize from here, Summarize up to here, Never mind. Restoring the conversation puts your message back in the box.
- **Still not in local chats**, and why: /btw, /memory, /goal, /add-dir and /autocompact use Coder's server side that a local chat doesn't have yet; /autofix-pr, /loop, /scheduled and /effort ultracode need a Coder cloud machine (the reference app's /autofix-pr is a cloud session too). The rest of the reference app's list (login, theme, terminal setup, IDE, plugins and so on) is for its terminal program and has no place in the desktop app.
- Tests: `coder/test/local-cmds-1202.test.mjs`. Tried in a browser with the desktop bridge stubbed; still needs a try in the real desktop app (needs a new desktop build).

## 2026-12-03: Local chats, more of the reference app's MCP behavior

- WebSocket MCP servers (type "ws") now start in local chats.
- A remote server that fails to start for a passing reason is tried up to three times; one lost mid-chat is reconnected up to five times (1, 2, 4, 8, 16 seconds), as the reference app does. /mcp shows "pending" while it retries and "needs authentication" for a 401 or 403.
- A tool call with no answer for 5 minutes (30 for a server started on the computer) is ended; the server's own timeout or CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT changes that.
- mcp_tool hooks in local chats now reach the computer's own servers, then the account's connectors.
- Allow and deny rules for MCP tools match without regard to capitals.
- A plugin's plugin.json can point at its own extra folders for commands, skills, agents, hooks and MCP servers.
- Not done yet: signing in to a server with OAuth from /mcp, plugin options (user_config), and the discovery cache (off by default in the reference app).
- Tests: `coder/test/local-mcp-1203.test.mjs`.

## 2026-12-02: Local chats use your own MCP servers, plugins and connectors

- **Your MCP servers on your computer.** A local chat reads your MCP settings (user and project-private servers in `~/.claude.json`, and the folder's `.mcp.json`), starts them on your computer (command servers from the folder, web servers too) and offers their tools to Coder. Same rules as the reference app: local beats project beats user, `${VAR}` values are filled in, and a server in `.mcp.json` waits for your approval.
- **Each tool asks first**, like Coder's other tools, unless you allow it (for example the rule `mcp__myserver__*`) or the chat is in Bypass permissions.
- **/mcp** opens a list of the chat's servers with their status (Connected, Failed, Pending approval, Disabled…), and buttons to Approve, Reject, Enable, Disable and Reconnect. `/mcp reconnect all` (or enable / disable a name) works too. Your choices are kept in Coder's own folder, not in your settings files.
- **Your installed plugins load too**: their skills and commands (as `plugin:name`), helpers, hooks, MCP servers and `bin/` tools, for the plugins switched on in your settings.
- **Your connectors from Coder's Settings work in local chats** (Linear, Notion…): the calls go through Coder's server with the desktop app's sign-in, so your connector logins stay there. This needs a deploy of the Worker to work live.
- Not done yet: WebSocket servers, signing in to a server from /mcp, and plugins installed through Coder's Settings (only the ones on your computer load). Screenshots of /mcp were sent in the chat.

## 2026-12-02: The Changes card moves to the right-hand panel; Auto-fix stays on; old chats show the card

- **Right-hand panel.** In a local chat, the Changes card (counts, files, Create PR, the pull request and its checks, the ⋮ menu) is now in a panel on the right, as the reference app's docs describe, with an Environment section above it (Local, the computer, the folder, the branch). It shows when the window is wide enough (1100px and wider); the panel button in the chat's header hides or shows it. Clicking "+N −M" opens the diff.
- **Auto-fix is a switch that stays on** for that chat (remembered on this computer). While it is on, after each turn and each time the pull request's status is looked at (every minute, and when you come back to the window), each check that newly failed gets one fix request, and each new review comment by someone else (the repo's owner, an org member, a collaborator or a GitHub App, never you) gets one too. It never asks twice for the same failure. Comments already there when you switch it on are not counted.
- **Merge when ready** still runs `gh pr merge --auto --squash` and now shows as on once set (a small "Merge when ready on" tag under the checks, and its switch on in the menu).
- **Old chats.** Opening an old local chat now starts its runner on your computer so the card shows straight away, without sending a message.

## 2026-12-02: Local chats get the Changes card, line comments and Create PR (your mockups)

- **Changes card under the answer.** When a local chat's folder is a git repository with changes, a card shows "+N −M" and each changed file, new (untracked) files too. It comes from your own git on your computer.
- **The diff, with comments.** Click the counts or a file to open the diff on the right. Click a line to comment on it; Enter adds the comment, Cmd+Enter (Ctrl+Enter on Windows) sends all your comments to Coder as one message.
- **Create PR.** Uses your own git and GitHub's `gh` tool on your computer, not Coder's GitHub key. If you're on the main branch it makes a new branch named after the chat, commits, pushes and runs `gh pr create --fill`. If `gh` isn't installed you get a card with a link to cli.github.com; if it isn't signed in, a card that says to run `gh auth login`.
- **After the PR exists** the card shows its link and its checks (for example "1 of 3 checks failed"). The ⋮ menu has Auto-fix (asks Coder to fix the failing checks in this chat) and Merge when ready (`gh pr merge --auto --squash`).
- Tested with real git repositories (and a stand-in `gh`), and in the browser with the desktop bridge stubbed. It still needs a try in the real desktop app with your own `gh`.

## 2026-12-03: Local chats, four more fixes from the live test (first message, new name, line counts, helper card)

- **The first message of a new local chat failed with two red "not running" boxes.** That text only comes from the desktop app when a chat has no runner, and the page does wait for the start before sending. So the runner was already gone when the message went. The desktop app also kept a runner whose start had failed, and it never said why a runner stopped. Now a start that fails or a runner that stops is forgotten with its reason. If the runner is gone when a message goes, the page starts it again once and sends again. If it still can't start, you see the real reason (for example "Coder stopped on this computer (exit 3): …"), not "not running". A second start while one is still starting now waits for it. I couldn't reproduce the exact live trigger here, so please try a new chat after "Trust folder" again with the new desktop build.
- **The new name didn't reach the header.** The note said "This chat is now named …", but the page ignored that step in local chats, and saving the turn put the first message back as the title. Now the header and Recents change at once, and the name is saved, using the same rules as cloud chats: a plan names the chat unless you gave it a name yourself, and /rename always does.
- **The edit card said "+4 −3 lines" for a one-line addition.** The card counted every old line as removed and every new line as added. Now it counts only what really changed, the same as the diff (+1 −0).
- **A helper's card stayed at the bottom after you answered it.** "From helper Count · wc -l notes.txt … Allowed once" stayed under every later turn. Now, when the next turn starts, the answered card moves into the chat where you answered it (before that turn) and is saved there.

Tests: `coder/test/local-fixes-1203e.test.mjs`, `coder/desktop/test/local-1203e.test.mjs`. Not yet tried in the desktop app: it needs a new desktop build (the first-message fix is partly in the app).

## 2026-12-03: Local chats, fixes from the live test (memory, background work, wake-ups, changed files)

- **Memory was wiped by a new chat.** Every message replaced the folder's memory index (`~/.coder/projects/<folder>/memory/MEMORY.md`, shared by all chats in that folder) with the copy the page sent; a new chat sends none, so it emptied it. A local chat now keeps what is on the disk and never overwrites (or deletes) memory files from the page. A new chat in the same folder sees what an earlier chat remembered.
- **A background workflow stopped after step 1.** Step 2 needed your OK, and its card came after Coder's answer. The page couldn't read a local chat's background list from the desktop app, so the card was never shown (and the panel said "No background tasks"); the workflow waited for ever. The page now gets the list, the late cards, a task's output, Stop and the workflow buttons from the chat's runner. The workflow and helper files are kept in `~/.coder/projects/<folder>/<chat>.agents/` instead of a shared `/tmp/coder-agents/`.
- **Coder now comes back when background work ends.** When a background command, helper or workflow finishes while the chat is idle, the runner tells the desktop app, and the open chat starts the turn that tells Coder (the same "wake" the cloud uses). The page's own look at the background list does it too.
- **"Changed N files" counted the plan file.** Files outside the project folder and its working folders (like the plan under `~/.coder`) are no longer counted.

Tests: `coder/test/local-live-fixes-1203.test.mjs`. Not yet tried in the desktop app: it needs a new desktop build.

## 2026-12-03: Local chats now work like the reference app's local sessions, not like the cloud

A chat on your computer was still being run as if it were on one of Coder's cloud machines. Now:

- **Your own environment.** Coder's commands get your real home folder, your PATH from your shell's startup files (so `npm`, `node`, `brew` tools are found), your SSH agent and your shell. The cloud's settings are gone from them (no fake logins, no "use https instead of ssh" for git, no sandbox marks). Coder's own keys are never in them. Your aliases and functions from `~/.zshrc` or `~/.bashrc` work in commands again.
- **No network limit.** Local chats have no network gate (as in the reference app without its sandbox), and Coder is no longer told "NETWORK: OFF". Nothing listens on a port.
- **What Coder is told.** It's on your own Mac or PC, in your folder, with your system and shell named. Git is yours: it commits only when you ask and never pushes unless you ask. The GitHub and pull-request lines are gone, and so is the "scheduled task with no repository" note.
- **Your personal files are read.** `~/.claude/settings.json` (permission rules, hooks, env), `~/.claude/CLAUDE.md` and its rules, your skills and agents in `~/.claude`, and `@~/…` imports. They're only read, never changed.
- **Memory that lasts.** A folder's memory, plans and background output are kept in `~/.coder/projects/<folder>/` (it was a temporary folder that was lost on restart).
- **Worktrees work** in your own git folder; only the cloud-only GitHub tools are off.
- **All the modes.** A local chat's pill opens the mode menu: Manual, Accept edits, Plan and Auto, and it shows the mode that's really used. "Bypass permissions" appears after you turn on Settings → "Allow bypass permissions mode" (desktop app only), and asks you to confirm each time you pick it.
- **Not done yet:** MCP servers from `.mcp.json` and `~/.claude.json`. It needs its own careful change (starting programs on your computer, with an approval the first time).

Tests added (`coder/test/local-like-local-1203.test.mjs`). Not yet tried in the desktop app or the browser: it needs a new desktop build.

## 2026-12-03: the Mac app is signed; Apple's check needs more time

The test build signed the Mac app with the owner's Developer ID certificate. Apple's notarization (its approval check) was still waiting when the build hit its 45-minute limit, so the limit is now 3 hours. Apple's first check for a new certificate can be slow.

## 2026-12-03: deploy fix, an old test still expected the cloud machine

The deploy stopped on test CD12, which still checked for the cloud machine that was removed today. It now checks that the machine is gone, and it ignores the helpers' scratch folder (.claude).

## 2026-12-03: The desktop app's new chat, as in your approved mockups

In the desktop app, New chat now shows the message box first ("Describe a task or ask a question"), with a row of chips under it:

- **This computer** (the environment): its menu has a search box, "This computer ✓" under Local, the Cloud entries greyed and marked "Paused", and "New environment" greyed. There's no SSH.
- **Choose folder**: its menu has only "No folder" and "Open folder…" (no Recent, as you asked). Open folder… opens your computer's folder window, then the usual "Trust this folder?" box. After that the chip shows the folder's name.
- On the right are the model, the effort, and Manual / Plan.
- A "Choose a folder to work in" card sits above the box until you choose a folder. Clicking it opens the folder menu.
- **No folder** can be chosen, but Coder on your computer only works inside a folder you trusted. Sending with no folder says: "Coder can only work in a folder on this computer. Choose a folder with Open folder… to start this chat." Your message stays in the box.
- Sending your first message starts the chat, so there's no Start button any more. Trust, Recents and the rest work as before. The old Cloud / Local switch and the folder list are gone from the desktop app. In a normal browser, New chat hasn't changed.
- There's no branch chip, because the guide we copy doesn't describe one for this row.

## 2026-12-03: no more cloud machines; cloud chats and Gloopy paused

You asked to stop paying for cloud machines ("just dont use cloudfare for the vm … live the worker there"). Coder's Worker stays; its container is gone.

- **Cloud chats are paused.** Starting or continuing one says: "Cloud chats are paused. Use Local mode in the desktop app to keep working." Old cloud chats can still be opened and read, archived or renamed.
- **Gloopy is paused too** (it ran on a cloud computer); its tab says so.
- **Still working:** sign-in, local chats in the desktop app (and their Recents), the model route they use, settings pages, and code review on GitHub.
- **The container is removed** from the Worker's settings, with Cloudflare's documented way to retire its class (a "deleted_classes" migration). The deploy no longer builds or sends a machine image. The agent's code in `coder/container` stays, because Local mode uses it.
- **New button: "delete cloud chats"** (`.github/workflows/delete-cloud-chats.yml`). "list" (the default) shows how many cloud chats and files would go, with examples, and deletes nothing. "delete" deletes them, only when you type DELETE: every cloud chat's files, their share links and job records, and the leftover Fly.io records. It never touches local chats, or your instructions, rules, memory, workflows, environments, connectors or GitHub link. Not pressed yet.
- Tests added for the paused messages and the delete list; the older tests that checked the every-minute cloud jobs and the container now check that they are paused. Not yet tried in the browser or deployed.

## 2026-12-03: The desktop app's update item in the sidebar

In the desktop app, the sidebar now shows the update item you approved, just above your account row: "Download update" with the version when one is out, "Downloading update… 45%" with a bar while it downloads, and "Restart to update" when it is ready. Clicking it installs (on an unsigned Mac it opens the release page instead). In a normal browser, or when there is no update, nothing shows. Light and dark mode both work. Code: `coder/public/update-item.js`; tests: `coder/test/update-item-1203.test.mjs`.

## 2026-12-03: The desktop app updates itself, and can be signed

- **Automatic updates.** The desktop app checks for a new version when it opens, every four hours, and from a new **Check for Updates…** menu item (the Go Farther menu on a Mac, Help on Windows). The new versions come from the releases the "build desktop apps" button publishes; each build is now numbered 0.1.<run number>, and the release also carries the files the updater reads.
- **The "Download update" item** at the bottom left of the page (above your account) is a mockup only, waiting for your OK: three pictures, "Download update", "Downloading update… 45%" and "Restart to update". The app's side is ready for it.
- **Windows** downloads the update and restarts into it. **A Mac** can only do that when the app is signed (Apple's updater checks the signature); unsigned, the item opens the download page instead.
- **Signing.** The build button now signs the Mac app (and notarizes it with the App Store Connect key the phone build already uses) and the Windows app, once you add four secrets: CSC_LINK, CSC_KEY_PASSWORD, WIN_CSC_LINK, WIN_CSC_KEY_PASSWORD. Click-by-click steps are in coder/desktop/README.md. Without them it builds unsigned, as before. Note: a newer Windows certificate kept on a USB token or in a cloud signing service cannot be exported as a .pfx; tell Claude if yours is one.
- Tests: coder/desktop/test/updater.test.mjs. Not yet tried on a real Mac or Windows PC (needs a published build).

## 2026-12-03: local chats in the desktop app, nine fixes from the first try

- A folder like /tmp/localtest was refused ("/tmp can be changed by another user"): that check was the cloud machine's, for its /work folder. On your computer the folder itself is the project now; only "is it a real folder, not a link" is checked, and the desktop app checks it when you pick the folder, so a problem shows in the trust dialog.
- The trust dialog now lists what the folder's .claude/settings.json (and settings.local.json) would allow: allowed commands, extra folders, starting mode and hooks.
- A first message that can't start stays in the chat with its error, and the chat is saved and listed (it used to vanish and leave an empty chat).
- Removing a local chat stops its runner on the computer. The Remove box says your files stay as they are.
- A local chat no longer asks the server for changes, branches, environment or background (each was refused), and hides Environment, See changes, + Repository, the environment chip and the Browser button. The empty chat says Coder runs on this computer with direct access to the folder's files and asks first in Manual.
- The mode pill says Manual on a local chat, which is the mode its turns are sent in.
- A new local chat shows in Recents after its first message, without a reload.
- Slash commands: /model, /effort, /rename, /export, /agents work on the page; /init, /review, /security-review, /doctor, /team-onboarding run as their turn on the computer; the cloud-only ones say "isn't available in a local chat yet".
- Tests: coder/test/local-fixes-1203.test.mjs.

## 2026-12-03: the delete-fly button is removed

The owner deleted the Fly token from GitHub and is deleting the Fly apps and account by hand on fly.io, so the button that would have done it (and needed that token) is gone.

## 2026-12-03: Fly.io removed; Coder runs on Cloudflare only

Coder's chats now always run on Cloudflare's containers. Everything for Fly.io is gone from the code, the deploy and the docs.

- **The deploy button** no longer has the "machines" choice and no longer builds or sends anything to Fly.io. Every deploy (live, test, jessica) uses Cloudflare.
- **New button: "delete fly"** (`.github/workflows/delete-fly.yml`). It destroys Coder's three Fly apps (gofarther-coder-machines, gofarther-coder-test-machines, gofarther-coder-jessica-machines) with their machines, disks and saved copies. It runs only when you type DELETE, and cannot be undone. It has not been run. Afterwards the FLY_API_TOKEN secret can be removed from GitHub, and from the Worker (`wrangler secret delete FLY_API_TOKEN`).
- **The "check coder copies" button is gone** (it only read Fly.io).
- **What only Fly.io had, and is now gone:** a chat's disk kept while its machine sleeps (a job cut off by a restart now loses its unsaved changes, and Coder is told so); the environment's saved copy of its setup (every new chat runs the setup script itself); spare machines ready in seconds; the bigger machine size (4 CPUs, 16 GB) and the growing work disk; the full image with all of Claude Code's tools; Gloopy's browser and the desktop app's link to it; the admin sandbox, which needs a chat disk of its own; each machine's own lock key (Cloudflare's machines cannot be reached from outside and keep the shared one).
- Tests: the Fly-only test files were deleted, and the others updated. Not yet tried in the browser.

## 2026-12-03: workflow retries no longer wait on the staggered start

A workflow helper that went silent and was restarted waited up to 5 seconds before each new try, because the staggered start was still waiting for that same silent helper to begin. Now a stalled or restarted try lets the others go at once. The existing stall test (six silent tries) covers it.

## 2026-12-03: Workflow fan-outs share Grok's prompt cache, and a silent reply is given up

- **When a workflow starts several matching helpers at once** (same type, model, effort, instructions and tools), Coder starts the first one and holds the others until its reply begins, then lets them all go together, so they reuse the cached start of the prompt instead of each paying for it. The hold is at most 5 seconds; `CODER_WORKFLOW_PREFIX_STAGGER_MS` changes that, and 0 turns it off.
- **A workflow helper whose reply stops arriving is given up and started again.** If Grok's streamed reply sends nothing for 90 seconds (`CODER_STREAM_IDLE_TIMEOUT_MS` changes it; set by hand it is at least 5 minutes and at most 30), the attempt ends. If that happens on all 6 attempts, the helper fails with "agent lost its reply on all 6 attempts".
- Tests: coder/test/workflow-stagger-1203.test.mjs. Not yet tried in the browser.

## 2026-12-03: Five fixes from today's live test (Save buttons on the workflow line, /subtask, Fork label, finished helper tree, /run in a new chat)

- **Save as command / Save as personal command are on a finished workflow's line in the chat.** The chat draws a workflow as one line, and only the bigger block (no longer used in the chat) had the buttons, so they never showed. A running workflow has none.
- **/subtask works again.** Before the chat's first request, the fork's tool list was the chat's tools plus the standard ones put together, so `read` and others were in it twice and Grok refused ("Duplicate function definition provided: read"). The fork now gets the same tool list the chat sends, each tool once.
- **A fork's line in the chat says "Fork"**, as its row in the panel already did, instead of "Helper".
- **/tasks shows finished helpers as a tree.** A finished helper's nested helpers now hang under it in "Earlier in this session", with "(+N)" on the parent, and opening one shows the path back to main, its siblings and its children. (The machine only keeps top-level helpers there; the nested ones come from the chat. Each kept helper now also remembers the id it ran under, so the page can match it.)
- **/run, /verify and /run-skill-generator are in the / menu in a brand-new chat**, before Coder's machine is up (it said "No commands match" for `/ru`).
- Tests: coder/test/live-fixes-1203b.test.mjs. Not yet tried in the browser.

## 2026-12-03: /subtask, /tasks, helpers as a tree, and "View raw script"

- **/subtask &lt;task&gt;** starts a fork of the chat yourself: a helper that gets the whole conversation so far and works on the task in the background while you keep going. It is named from the first words of the task, shows as a row ("Fork") in the background panel, and its result comes back to the chat when it finishes. It works even when fork mode is turned off. A bare /subtask says how to use it.
- **/tasks** (also **/bashes**) opens the background panel straight from the box, at once, even while Coder works, with no AI call. Each helper row names its model, and its effort when it has one.
- **Helpers that start helpers** now show as a tree in that panel: each one under the helper that started it, and a row that still has helpers under it says "(+N)". Opening a helper's row shows the path back to main, its siblings and its own helpers. Helpers running during Coder's turn are in the panel too now, not only those left running after it.
- **A warning** when the descriptions of the repository's own helper types add up to more than 15,000 tokens: "Helper descriptions are over the 15.0k-token limit (~N tokens) · ask Coder to trim helper descriptions in .claude/agents/", shown at a new chat's start. Every helper type still loads.
- **Explore helper:** Coder now says how thorough it should be: quick, medium or very thorough.
- **Workflow approval card:** it now has "View raw script", to read the script before deciding.
- Tests: coder/test/subtask-tasks-1203.test.mjs. Not yet tried in the browser.

## 2026-12-03: Four fixes from today's re-test (Save buttons in the chat, saved names, personal commands in /, the guide helper)

- **Save as command / Save as personal command now show on a finished workflow's block in the chat.** A finished block is drawn folded, and the buttons were inside the folded part, so you only saw them in "View transcript". They now sit under the block's title, folded or not.
- **Saving asks no name, on purpose.** The reference app's save dialog only lets you pick where to save (this repository, or your personal workflows); the command takes the workflow's own name. So Coder does the same.
- **Your personal workflow commands are in the / menu at once in a brand-new chat.** The page asks the Worker for them when it loads, instead of waiting for the machine's first reply.
- **The coder-guide helper no longer needs the internet to read Coder's guide.** A copy of the /docs page is kept on Coder's machine (`coder/container/coder-docs.txt`, made by `node make-docs-text.mjs` from `coder/` after a docs change), and the helper's read of gofarther.dev/docs opens that copy.
- **A helper that failed no longer says "send_message continues it".** Its note now just says it failed, with the error and its last output, as the reference app's does, so Coder answers instead of poking the failed helper and starting another.

## 2026-12-03: Skill settings, /skill-doctor, /run and /verify

- **skillOverrides** in the repository's .claude/settings.json or settings.local.json: each skill can be "on", "name-only" (listed to Coder by name only, saving room), "user-invocable-only" (only you can run it with /name) or "off" (hidden everywhere; typing its /name says it is turned off). Plugin skills are not affected.
- **disableBundledSkills: true** (or the variable CODER_DISABLE_BUNDLED_SKILLS=1) removes Coder's built-in skills (/run, /verify, /batch, /slides …).
- **Room for the skills list:** skillListingBudgetFraction (for example 0.02 = 2% of the model's window) or the variable CODER_SLASH_COMMAND_TOOL_CHAR_BUDGET (a fixed number of characters).
- **Checks before each commit:** when the repository has its own skill named verify or simplify, Coder is told to run it right before each commit (except for docs-only or test-only changes).
- **/skill-doctor** shows what each skill costs Coder on every message and how often it was used, and which never-used ones to turn off and where.
- **PreSkillShellCommand hooks** can block a command a skill runs while it loads (the skill still loads, with "[not run: blocked by hook: …]" in that place).
- **ultrathink** anywhere in a skill's text runs that turn at the extra-high effort.
- **New built-in skills /run, /verify, /run-skill-generator:** launch the app on Coder's machine and see a change working (pages through the browser when the chat has it); /run-skill-generator saves a working launch recipe as a project skill. A desktop window or phone app can't be shown on the cloud machine, so those skills say so.
- Skipped: autoMemoryDirectory (Coder's memory lives in its own place on the machine, not a folder you'd point elsewhere).
- Tests: coder/test/skill-settings-1203.test.mjs. Not yet tried in the browser.

## 2026-12-02: Four more fixes from the re-test (saving a workflow, a helper that failed, removing a worktree, a stuck chat)

- **Save as command / Save as personal command** said "that run's script is no longer on Coder's machine". The real cause: the run's script is written by Coder's own commands, inside the chat's sandbox, which has its own temporary folder, and the save looked in the machine's. Now the save uses the copy kept with the chat's history, which is kept from the moment the run starts.
- **A workflow that finished after Coder's answer** kept showing "running" with an agent still running, and so had no Save buttons on its block. Its last state now comes with the "finished" notice, so the block flips to Done and shows the buttons.
- **A helper failed after Coder's answer and Coder never went on.** A "wake up, there's news" signal that arrived while the chat was still being saved counted as delivered. It is now tried again until Coder is really woken. Coder's own permission card that waits a long time is kept open on purpose (as the reference does); answering it later still continues the work.
- **"Exit the worktree and remove it"** with an unsaved file now shows the Keep/Remove card the first time, instead of refusing and making Coder ask in words. The step no longer says "Removed the worktree … error" when nothing was removed.
- **Stuck chat after Stop:** a Stop that raced a new message could mark the chat idle while the new job ran on, so every message bounced "Coder is still working". Stop now only ends the job it saw, a message that finds such a leftover job stops it and goes out, and a card the chat says is no longer waiting loses its buttons instead of being offered again and again.
- Tests: coder/test/live-fixes-1202g.test.mjs (and two older tests updated). Not yet tried in the browser.

## 2026-12-02: Four fixes from today's live test (save a workflow, leave a worktree, helper cards, / menu)

- **Save a workflow as a command:** once a workflow run finishes, its block in the chat now has "Save as command" and "Save as personal command" (before, they were only in the background panel, and a finished run leaves that panel, so they were nowhere to be found). Coder's instructions now say saving goes through those buttons, never a file written by hand on its machine (that file is not kept and never reached the / menu of other chats).
- **Leaving a worktree:** "Exit and remove" now works even when Coder's commands had already gone back to the main folder: it acts on the chat's worktree, as the reference does. When the worktree's folder was already deleted, Coder's machine clears what git still remembers of it (its registration and its branch). The git folder stays read-only to Coder's own commands, as before. Files inside a worktree (under .claude/worktrees/) are no longer asked about as "sensitive files"; that worktree's own .git, .claude and similar folders still are.
- **Helper permission cards:** a card that is no longer waiting now shows "No longer waiting" with its buttons gone, instead of buttons that did nothing. A helper whose card got no answer in time is told that one step was refused and carries on to give its report, instead of stopping with nothing.
- **Small:** the /agents view closes when you send the next message or command; in a brand-new chat the / menu shows the built-in /batch and /workflow-authoring before Coder's machine has started.
- Not yet tried in the browser (that's next, with Grok on Low).

## 2026-12-02: /agents, two new helper types, helper colors, and how many helpers run at once

- New /agents command: it opens a list of every helper type this chat can start, grouped as built-in, this repository's (.claude/agents/) and plugins', each with its description, tools and model. Creating, editing or deleting one goes through Coder in the chat (the buttons fill the message box with the request).
- Two new built-in helper types: "coder" (a catch-all with every helper tool, for jobs that don't fit a more specialized one) and "coder-guide" (answers questions about how Coder works by reading gofarther.dev/docs; changes nothing).
- Helper colors: a helper file can say color: red, blue, green, yellow, purple, orange, pink or cyan. The color shows as a dot on its row in /agents and on its step in the chat.
- How many helpers run at once: now 20 by default, as the reference docs say, and CODER_MAX_CONCURRENT_SUBAGENTS changes it to any positive whole number (the old CODER_MAX_SUBAGENTS_AT_ONCE still works). The cap of 10 helpers in all per job is unchanged, so spending stays bounded.

## 2026-12-02: Two tests brought up to date after the Memory and workflow merges

- The live deploy stopped on two tests. Neither was a bug in Coder; both checked older code.
- The "several repositories" test looked for the exact text of the message Coder's server sends the machine, and the Memory change added one item to that message. The test now allows it.
- The "saved setup copy" test counted every request to the model as "Coder starting", but since 2026-11-17 Coder also sends one short request after its answer for the suggested next message. The test now leaves that one out (and still checks nothing else is asked). It also now expects the new chat's own empty personal-instructions folder (~/.coder) in its home, and checks nothing from the other chat is in it.

## 2026-12-02: A new chat's second message no longer lands on an empty disk (audit T1)

When a new chat was opened, the early start and the first messages could all ask for the chat's machine at the same
moment. Each one checked "is someone already making it?", saw nobody, and made its own machine with its own disk. The chat
then remembered one machine while its first job had run on another, so the next message found a disk without the
repository or the work. Now only one request can put up the "being made" sign (the storage only accepts it when no sign is
there), and the others wait for that machine. A test sends the early start and two messages together and checks there is
one machine and one disk.

## 2026-12-02: Pages: the last gaps against the reference tool

- Lists of pages now come a page at a time: when there are more, the answer gives a "next page" token, and Coder passes it back to get the rest. This works for your pages, shared pages, all, the page types and pages of one type. A page's uploaded files list 100 at a time the same way.
- Coder can narrow the list of page types by a few words (for example "slide deck" gives just Slides).
- Reading a page made from a type (a deck, a sheet…) now gives Coder its data, not the whole built page; it can ask for the built page when it needs it. It can also ask for the full page of someone else's shared page instead of the summary.
- Coder can save a page's files into a folder you name; it asks you first.
- When Coder starts a typed page it is about to fill straight away, it can hold the chat card until the real content is in, so you don't first see the sample content.
- Coder can update a row in a page's database from a JSON file on its machine.
- Coder's page-writing rules now say plainly that a page's browser storage may not be there in our page viewer (each page is sealed in its own box), so pages must work without it and keep anything important in the page's database.
- The descriptions of a page's runtime version and its preflight check now say what Coder really does.
- Not done: running preflight.js inside pages people have open (Coder's page viewer has no live link to open pages; it still runs on Coder's machine before each publish).

## 2026-12-02: Memory is view only; Coder changes your instructions and rules from a chat

- The Memory page now only shows things. Same layout (title, the two tabs, search, the list, the open item on the right, and the Repository menu with "N memories" on Auto memory). Gone: every text box, Save / Cancel / Delete / Edit, "Not saved", the character counters, "+ New rule" / "+ New memory", the file picker, and the "This repository's instructions: CODER.md" line. No hint text was added.
- Opening an item shows its title, one info line (type or "Applies to", "Edited … ago", where it is saved) and the text with its line breaks.
- The server no longer accepts changes from the page, and the two routes the page used for the file picker and the CODER.md line were removed.
- New: in any chat you can say "add a personal rule…", "change my instructions…", "delete my rule…". At the start of each job your personal instructions and rules are put on Coder's machine as real files (~/.coder/CODER.md and ~/.coder/rules/<name>.md). Coder is told what they are and to set "Applies to" from the files you mention. When the job ends, whatever it changed is saved to your account (the job's change wins over an older copy).
- Limits are checked on the server: each file 40,000 characters, rule names 60, "Applies to" 500 in all, at most 50 rules. If something is refused, the chat says why and Coder is told on your next message.
- The chat shows a small card for each change, like "✓ Saved personal rule · api-errors · Applies to src/api/**" or "✓ Deleted memory · Package manager". Auto memory changes made in the chat get the same cards.

Tests: test/memory-page-1201.test.mjs (rewritten for the view-only page) and test/memory-chat-1202.test.mjs (new). The older memory tests were updated.

## 2026-12-01: The Memory page rebuilt to match your approved mockups

Memory is now a page with a list on the left and the open item on the right.

- Two tabs: "Instructions / Rules" and "Auto memory". There is no on/off switch any more.
- Instructions / Rules shows only your own: Personal instructions (saved in CODER.md on your account) and your rules (saved in rules.json). Each rule shows "Always" or the files it applies to (like test/**). The repository's own CLAUDE.md and rules files are no longer listed here.
- Opening an item shows its text right away in a box you can type in. When you change something, "● Not saved" appears with Save and Cancel; Delete is always on the right. A rule's name and "Applies to" can be changed in the same view.
- "＋ New rule": Name, Applies to (type a pattern, or press "Choose files…" to tick folders and files in one of your repositories; a folder becomes folder/**), and the text. Leave Applies to empty and the rule is used for every file. The patterns are saved the way Coder's machine already reads them.
- Auto memory: a "Repository ▾" menu at the top (each repository with its number of memories, or "No memories yet"), starting on the chat's repository; then its memories with Name, Description, Type and text.
- Limits, on the page and on the server: text boxes 40,000 characters (your personal instructions too, down from 4 MB), names 60, Applies to 500, description 200, at most 50 rules. At the limit the box goes red and says "Limit reached".
- New server route lists a repository's files for the picker (paths only, at most 5,000).
- Auto memory also shows one read-only line under the repository menu: "This repository's instructions: CODER.md · View on GitHub · To change it, ask Coder in a chat." (AGENTS.md when the repository has no CODER.md; if it has neither, it says so.) Editing a repository's own files from this page was left out, as you decided.

Tests: test/memory-page-1201.test.mjs (MP1 to MP7). Old tests of the previous Memory screen were removed or updated.

## 2026-12-02: Worktrees and workflows: 13 more gaps closed

- **Worktree from a pull request:** ask Coder to work in a worktree named `#1234` (or paste a pull request link) and it fetches that pull request and makes the worktree and branch `pr-1234` from it.
- **/batch <change>:** Coder studies the code, splits a big change into 5 to 30 separate pieces, shows you the plan, and once you say yes starts one background helper per piece, each in its own worktree; each runs the tests and opens a pull request (or says what happened).
- **Worktrees see your untracked skills:** a worktree with no `.claude/skills`, `.claude/commands` or `.claude/agents` of its own uses the main checkout's.
- **Helpers in a worktree** don't pick up the worktree's own CODER.md (checked; it already worked that way, now tested).
- **Old helper worktrees** are no longer cleaned away when a submodule inside them has unsaved or unpushed work.
- **"Don't ask again" in a worktree** is saved for the whole repository (checked; it already was).
- **Personal workflows:** "Save as personal command" (next to "Save as command") keeps a workflow on your account; it runs as /name in every repository. A project workflow with the same name wins.
- **Big repositories with several `.claude/workflows` folders:** the one nearest the folder Coder works in wins.
- **A workflow's answer format that contradicts itself** is refused before the helper starts (checked; already there).
- **Saving a workflow through a symlink** is refused (checked; already there).
- **Plugins** can point their workflows to another folder with a `workflows` entry in their plugin file.
- **Workflow results are kept with the chat**, so "relaunch the workflow" still reuses finished helpers' answers after Coder's machine was replaced.
- **workflow-authoring** (Coder's guide to writing workflow scripts) and **/reload-skills** (reads the skill folders again and says how many were added or removed).

## 2026-12-01: Memory: rules by a form, and the repository's CLAUDE.md and rules files edited from /memory

Rules (your personal ones and the repository's .claude/rules files) now open as a form: Name, "Applies to" (Every chat, or Only these files with a box for file patterns like src/**/*.ts) and the rule itself. Opening one fills the form in; "Edit as raw text" is still there. The repository's CLAUDE.md, .claude/CLAUDE.md and rules files can now be edited and deleted from /memory, not only created: the chat's machine changes the file (only those files, never through a link) and it is saved to the chat's branch ("Saved to the chat's branch" / "Deleted on the chat's branch"). Coder reads them from that same copy at the start of your next message. With no chat machine to answer, they are listed read-only with "Open a chat on this repository to edit these."

## 2026-12-01: Memory: add and edit a memory with a name, a description and a type

On /memory, "+ New memory" opens a form: Name, Description (one line), Type (Feedback, About you, Project, Reference) and the memory itself. The file name is made for you (like feedback_commit_messages.md, with -2 if taken) and the file starts with the same name/description/type lines Coder writes itself. Opening a memory shows the same form filled in, with Save, Discard, Delete and a small "Edit as raw text" link. MEMORY.md is kept up to date by the server: a new memory adds its line, a new name or description changes its line, a deleted memory loses its line, and nothing else in the file is touched. If MEMORY.md is full (200 lines or 25KB) it says so and saves nothing.

Coder always gets the newest copy: at the start of every message the machine is given the saved memory again, even if it is still awake from an earlier message. And when a job ends, only the memories that job changed are saved back, so an edit you made while it was working is not lost (if both changed the same memory, the newer one wins). An edit made while Coder is working is used from your next message.

## 2026-12-01: Deploy fix: the workflows list is sent only when there are saved workflows

The first deploy of today's worktree/workflow/memory work stopped on 3 tests (CD4, CD209, GL60): the machine now sent a "workflows" list at the start of every message, which moved other events. It is now sent only when the repository has saved workflows; the page always offers /deep-research on its own.

## 2026-12-01: Memory in the sidebar's More menu

The sidebar's More dropdown now has Memory (under Tools), with a book icon. It opens the same screen as typing /memory. Test SM1.

## 2026-12-01: Memory: a warning for long instruction files together, a guided /init, rules files in /memory

Three things you picked:
- **A warning when all instruction files together are too long.** If every instruction file loaded in a chat (CLAUDE.md, rules, AGENTS.md, your personal instructions and so on) adds up to more than 100,000 characters, the chat says so at its start and /status shows it too, next to the existing warning for a single file over 40,000. The reference docs give no number for the total; 100,000 is the one you chose.
- **/init is now the guided version.** It first asks (with the question card) what to set up: a CLAUDE.md, skills, and hooks. Then it explores the repository with a helper agent, asks a few follow-up questions about what the code can't tell it, and shows you a proposal with the full text of each file before writing anything. It writes only what you approve. In the reference app this flow is switched on with a setting; here it is simply how /init works, as you said. The "personal file" option (CLAUDE.local.md) is left out, because a chat's files get committed to its branch; your personal instructions cover that.
- **/memory can make rules files.** Under Project memory there is a "New rules file" row: type a name (like testing) and Create makes an empty .claude/rules/testing.md in the repository and saves it to the chat's branch. It refuses a name that's already there, a link, or odd names.

Tests: coder/test/memory-1204.test.mjs.

## 2026-12-01: Workflows: the last pieces from Claude Code's workflows page

Coder's workflows were checked again, line by line, against Claude Code's workflows page. Most of it was already there. Added now (no cost, nothing paid):

- **`/workflows`** in the chat box opens the Background tasks panel; if the chat has only one workflow, it opens that run straight away (as Claude Code does).
- **Filter** on a workflow's transcript: click it to show All, Running, Done or Failed agents (Claude Code's `f` key).
- **Save as command** on a workflow's transcript saves the run's script into the repository as `.claude/workflows/<name>.js` (Claude Code's `s` key). It refuses to write through a symlink, as Claude Code does.
- **Saved workflows are commands.** Typing `/` lists `/deep-research`, the repository's saved workflows and plugins' workflows. Typing `/audit-routes some input` runs that workflow with the input.
- **The word "ultracode"** in your message asks Coder to use a workflow for that task. Put it in backticks to just mean the word.
- **`/effort ultracode`** turns on "plan a workflow for every real task" for this chat; `/effort ultracode off` turns it off. While it's on, the "Large workflow" warning doesn't show (as in Claude Code).
- **Permission rules** `Workflow` (all workflows) and `Workflow(<name>)` (one saved workflow) now work in allow, ask and deny lists.

Not copied because they don't fit a cloud web app: the personal `~/.claude/workflows` folder (a chat's machine has no lasting home folder), keyboard keys like Ctrl+G and j/k, the usage-limit pause (no subscription limits here), and the prompt-cache timing settings (Grok, not Claude Code's model service). Not tried live on gofarther.dev yet. Screenshots: `docs/screens/workflow-1201-*.png`. Tests: `coder/test/workflow-1201.test.mjs`.

## 2026-12-01: Worktrees: the last gaps against Claude Code's docs

Went through Claude Code's worktrees page, tools reference, errors page and every worktree line of its changelog again, item by item (the full list is in the report). Most was already in Coder. Built now:
- **Some git commands are refused inside a worktree.** In a worktree, Coder and its helpers can't run `git bisect run`, `git maintenance register` / `start` or scalar's set-up commands; the refusal says what still works. A helper in its own worktree also can't rewrite branches shared with the main copy (deleting, renaming or forcing a branch, `git update-ref`, `checkout -B`, `switch -C`, `rebase --update-refs`, pushing into the same repository). Coder itself still can, as in Claude Code ("sessions are not affected").
- **Clearer errors when making a worktree:** `Failed to resolve base branch "HEAD"` with the likely reasons (for example a repository with no commit yet), and Claude Code's "This repository is a partial clone ... try again" message. Git no longer fetches missing objects by itself while making one.
- **A WorktreeCreate hook's folder reached through a link inside the project is refused**, with "have the hook print the real path".
- **Entering a worktree outside .claude/worktrees/** still asks first, except in the bypass-permissions mode (Claude Code: only that mode skips it).
- **Coming back to a chat whose worktree is gone:** a note "Your worktree … no longer exists. This chat continues in … without worktree isolation." If the folder is there but no longer a real worktree (its git points at the main copy), Coder leaves it and says "Did not re-enter your worktree …" with the reason.
- **A helper in its own worktree sees that worktree's git status** (branch, changes, recent commits), not the chat's.
- **.worktreeinclude:** a `**/` pattern only copies files out of a wholly ignored folder when the folder itself matches, or when the name right after `**/` is in the folder's path (so `**/config.json` doesn't copy `vendor/a/config.json` when all of `vendor/` is ignored; `vendor/**/config.json` does).
- **Project setup follows a move outside .claude/worktrees/.** When Coder is in a worktree of the repository that sits outside .claude/worktrees/ (entered by path, after you said yes), the next message reads the project's instructions (CODER.md / CLAUDE.md / AGENTS.md, its rules, with your Project instructions setting), its settings and its hooks from that worktree, not the main copy. Claude Code: "The move takes the session's working directory, write access, and project configuration such as CLAUDE.md and settings to that location." Worktrees under .claude/worktrees/ keep reading the main copy's, as before.
- Nothing new on the page except the notes above. Tests: coder/test/worktree-1201.test.mjs. Not tried live yet: it needs a deploy and a try in the browser.

## 2026-12-01: Memory: Project instructions setting, /status, /doctor, /memory creates CLAUDE.md

Following Claude Code's memory docs, commands page and skills page:

- **Project instructions** (Settings): which of a repository's CLAUDE.md and AGENTS.md Coder reads — "CLAUDE.md, or AGENTS.md when there is none" (default), "CLAUDE.md and AGENTS.md" (CLAUDE.md first, an AGENTS.md already imported is not read twice) or "CLAUDE.md only". It is your own setting, like Claude Code's (which ignores it in a repository's settings). Claude Code's fourth value, managed-only, is left out: Coder has no company-managed layer. CODER.md still comes first and counts as a CLAUDE.md.
- When a repository has no CLAUDE.md and its AGENTS.md loads, the chat starts with the docs' line: "no CLAUDE.md found; AGENTS.md loaded: AGENTS.md".
- **/memory** now lists the repository's CLAUDE.md when it doesn't exist yet ("Not created yet"); selecting it creates an empty CLAUDE.md in the chat's repository and pushes it to the chat's branch. (The docs list only CLAUDE.md entries that don't exist yet, so CLAUDE.local.md and rules are not offered.)
- **/status** (typed by you, no AI): model and effort, account, repository and branch, session kind, connectivity, the instruction files loaded (from Coder's last answer) and the long-file warning. Claude Code's version row is left out (the page has no version).
- **/doctor** (alias /checkup) runs a turn with Grok (free while testing) that checks the instruction files: duplicate CLAUDE.local.md, CLAUDE.md content Grok could work out from the code (it proposes trims), and guidance that could move into skills or nested files. **/doctor prompt-audit [path]** audits them for stale paths and commands and contradictions. Both report first and change nothing until you confirm. The checkup's other areas (installation, extensions, permissions, plan usage) are about Claude Code's own install and plan, so they are left out.
- MEMORY.md's 25KB limit is now measured in bytes, as the docs say, not characters; and Coder is reminded to shorten MEMORY.md when it nears 200 lines too (not only near 25KB).
- `@Design\ Docs/file.md` (a backslash before each space) now imports a path with spaces; a quoted path is still not imported, as the docs say.
- Not built: the warning when several files add up past a combined limit — the docs give no number and the changelog doesn't either, so it waits for your call. /import is skipped: it copies settings from other tools installed on your own computer (Codex, Gemini CLI, Cursor), which a cloud chat doesn't have; a repository's AGENTS.md is already read directly.

## 2026-12-01: Memory tested live; one small /memory fix

Personal rules and @imports were tried live on gofarther.dev: a rule for every chat made Coder start its answer with MANGO, and a rule that only loads for matching files made it end with KIWI only because the personal instructions imported it. Editing a memory note, the long-file warning and the 200-line index cut also worked live. One bug: after a personal rule was deleted, /memory still listed it under the repository's files with a folder path in front. Those entries are now always left out. Test MR10.

## 2026-12-01: Memory: personal rules and @imports

Two more memory features, following Claude Code's memory docs:
- **Personal rules for all your repositories** (Claude Code's `~/.claude/rules/`). In /memory, under your personal instructions, you can add a rule with "New personal rule", open one to edit it, or delete it. A rule loads in every chat, after your personal instructions and before the repository's own rules. If a rule starts with `paths:` (for example `---`, `paths: "src/api/**/*.ts"`, `---`), it loads only when Coder reads or changes a matching file in the repository. The limits are the same as memory files: up to 50 rules, 40,000 characters each, 500,000 characters in all. Not used for jobs started from GitHub.
- **@imports in your personal instructions and personal rules.** Writing `@something` pulls that file in, up to four steps deep. `@rules/name.md` (or `@~/.claude/rules/name.md`) brings in one of your personal rules. From inside a rule, `@other.md` brings in another rule. Any other `@path` brings in the repository's file. An `@` inside backticks stays as plain text. Your computer's home folder isn't on Coder's cloud machine, so an `@~/...` that isn't one of your personal files is skipped, and so is a path outside the repository. The chat says which imports were skipped and why.

## 2026-12-01: Memory: personal instructions, /memory, load limits, warnings

Six memory changes, following Claude Code's memory docs:
- **Personal instructions for all your repositories** (Claude Code's `~/.claude/CLAUDE.md`). One file on your account, loaded before each repository's own instructions. Edit it in /memory. Not used for jobs started from GitHub, the same as memory. (Claude Code also has personal rule files in `~/.claude/rules/`. Not built yet: say if you want them.)
- **/memory** opens a screen. It lists your personal instructions, the repository's instruction files that loaded in this chat (read-only, because they live in the repository), and the repository's memory folder (MEMORY.md and each memory file, which you can open, edit, delete or add to). It also has the auto memory on/off switch, saved on your account like Claude Code's `autoMemoryEnabled`. A repository's own setting still overrides it.
- **"Saved N memories" / "Recalled N memories"** lines show in the chat when Coder writes or reads its memory files, as the docs describe.
- **Each CLAUDE.md (or CODER.md) loads whole up to 4 MiB**, and a file over 4 MiB loads none of it (the chat says so). Grok's window is 500,000 tokens and 4 MiB is about a million, so Coder keeps a safety cap of 1,000,000 characters for all start-up instructions together (it was 100,000). Past that, Coder is told to read the rest with the read tool, as before.
- **MEMORY.md**: only its first 200 lines load now, as well as the 25KB limit it already had. A line says how many were cut. Writing past 200 lines now gives Coder the same error as going past 25KB.
- **Long instruction file warning**: at a chat's start, any instruction file over 40,000 characters gets a warning line (Claude Code's limit). Coder has no /status screen, so the warning only shows at the start.
Tests: coder/test/memory-1201.test.mjs.

## 2026-12-01: The browser's files no longer name Claude, even in comments

Your rule "Nothing about Claude Code on the site" now covers View Source too. Every comment in the files the browser downloads (coder.js, coder.css, app.js, app.css, coder-voice.js, coder-plugins.js, sw.js) that mentioned Claude, Claude Code or "the Claude app" now says "the reference app" instead. No code or behaviour changed. Names other tools need (CLAUDE.md, .claude/, CLAUDE_CODE_ settings, claude.ai addresses) stay. A new test fails if any file under coder/public names Claude or Anthropic again. Tests: coder/test/no-vendor-name-public.test.mjs.

## 2026-12-01: No "Claude Code" in Coder's instructions to the AI

The owner asked that nothing Coder actually works with says Claude or Claude Code. Three places in the instructions Coder sends to the AI still did (the read tool's description twice, and the chat-environment part of Coder's main instructions); they're gone. Comments in the code still compare with Claude Code, as allowed. The files CLAUDE.md and .claude/ keep their names because other people's repositories use them.

## 2026-12-01: Pages find a connector whichever way its name is written

Live test 13 found that Coder wrote the test connector's name in a page the way its tool names spell it ("lt13_deepwiki"), while the connector is saved as "LT13 DeepWiki". Because the names didn't match, the publish check skipped the page (so the write: true rule didn't apply), and the page told the viewer their account hadn't connected the connector, although it had. Now both the publish check and the page's connector lookup ignore capitals, spaces, dashes and underscores, so "lt13_deepwiki", "lt13-deepwiki" and "LT13 DeepWiki" are the same connector (the retest found Coder also writes the dash form). New tests: pages-mcp-slug-1201.

## 2026-12-01: A page that needs write: true can't be published without it

In live test 12, Coder published a page that called DeepWiki's read_wiki_structure (DeepWiki doesn't mark it read-only) without write: true, so every call on the page failed, and Coder told you viewers would be asked to allow it (they aren't). Now the publish is refused with a message naming the tool and the fix (add write: true to that connector's entry), so Coder fixes it and publishes again. Both the tools the page lists and the ones its code calls are checked. The instructions Coder reads now say no one is asked about such a tool. Claude Code's docs have no write setting: each viewer is asked once before a page's first connector call, and Claude Code checks the page's tool names when it publishes. The write rule is Coder's own extra safety.

## 2026-12-01: Owner's choice: Auto mode in chats stays as it is (option A)

The owner picked A. In chats, Auto keeps following the Tools page, and the paid AI checker is not used for publishes there (the Nov 28 design). Claude Code sends Auto publishes to its classifier; Coder deliberately does not, in chats, to save Grok calls. Jobs from GitHub still use the checker.

## 2026-12-01: A card asked during its step now shows above the step

- In a chat, a yes/no card that Coder asked while a step was already running (like reading another account's public page, or reading a file outside the project) showed under its step. Now any such card shows first, then its step, for every kind of step, in live and finished chats. Cards asked before a step were already right and are unchanged. Tests: coder/test/card-order-1202.test.mjs.

## 2026-12-01: Fixes from live test 10 (Pages)

- **Auto and the publish card:** the card you saw in Auto is how your 28 November design works, not a broken checker. Since then a chat's "Auto" means "each tool does what the Tools page says", and the old AI checker is not used in chats (you OK'd that). So a public page's change, or a page asking for extra powers, shows the card. My 1 December note saying the checker reviews a publish in chats was wrong; it only does in jobs started from GitHub. There, if the checker can't decide, the chat now says so before the card, and says when it allowed a publish. (Claude Code itself lets its checker review both cases in auto mode. Say if you want the checker back for publishes; it is one small Grok call each.)
- **Connector pages that change things:** a page calling a connector tool that isn't marked read-only is refused unless it declares `write: true`. Coder's publish instructions now say that plainly, and the page shows a small notice ("A connector call was refused: ...") and logs it, instead of a blank section.
- **The 60-comments-an-hour cap:** the watching chat now shows "Comments are waiting on Page: ..." once, right away. Before, it was saved for the chat's next message, so nothing showed.
- **Notch band:** on /docs the top bar stays below the notch when you scroll, with a white band painted above it. The page viewer's top bar (/page/...) now leaves room for the notch too.
Tests: coder/test/pages-lt10-1202.test.mjs. Screenshots: the safe-area renders from this fix.

## 2026-12-02: Fixes from live test 8 (queued messages and helpers)

- A message sent in a chat with background tasks could vanish: when a background task woke Coder, the message waited behind that wake; if Coder's machine then had nothing to tell (so the wake never started), the chat went back to idle and the message was never sent. Now, whenever a start doesn't happen, whatever is waiting goes out straight away, like Claude Code, which never drops a sent message.
- Ctrl+Enter ("send now") while a permission card was waiting stopped the job but left the queued message stuck on "Not sent yet". Now the job stops (the card says Stopped) and the message goes out at once; if the job had already paused on the card, the message closes the card (as Claude Code does when you send a message instead of answering) and goes out, only once. The page then follows the chat.
- A helper's `sleep 45` was refused by the rule that blocks long waits in the foreground (correct, Claude Code does the same), but the refusal showed nowhere. The helper's transcript now shows "Not run: Blocked: sleep 45 …" under that step.
- View transcript on a helper that finished after Coder's answer showed "No prompt" and "Tool calls (0)". It now fetches the helper's prompt and steps from Coder's machine, which keeps them after the helper finishes.
- Tests: `coder/test/live-bugs-1202c.test.mjs` (Coder's Worker with its real machine and a stand-in Grok).

## 2026-12-01: Fixes from live test 6 of Pages

- Sheets pages showed an empty grid: the page broke with "__name is not defined", a leftover from how the server code is built. Every page type now carries a tiny fix for it, so the grid fills in (Dashboards had the same risk).
- Restore in Versions now saves the new version safely (it can't be undone by something else saving the list at the same moment), tells chats watching the page, and at once updates the Versions list (the restored copy is Current), the card's "Updated" time and an open Share box's version picker.
- A comment sent with "Send to Coder" now always gets its own turn. Before, if the chat was busy, it was slipped into the running turn, which could end without answering it. Now it waits and goes as its own message when the turn ends (or at once if the chat is idle).
- With "Pause replies" on, the chat now shows "Comments are waiting on Page: <name>" (once per pause), and the page stays in "running tasks", marked "replies paused". Pausing no longer looks like the chat stopped watching the page.
- On a phone (390px), the page viewer's top bar puts Comments, Share and Copy link on a second line so none are cut off.
- The page card in the chat now names the type ("Sheets · Private", "Slides · Private") like the Pages screen, instead of always "Page".
- Checked Claude Code's artifacts docs: its artifact list (/artifacts) has no search and no rename (only open, copy link, delete; you ask Claude for a new title). So nothing was added to the Pages screen for that.

## 2026-12-01: Fixes from the two-account test of Pages

- After publishing, Coder is now told the page's real link (gofarther.dev/page/...) in plain words, and told that the short id is not a web address, so it can't hand you a link that goes nowhere.
- When Coder reads someone else's public page, it now sees the page's link and is told it's "a public page by <owner>, not shared with you", so it no longer says the page was shared with you.
- A page you've shared with someone now says "Shared" on its card in the chat and in the bar on the page, the same as the Pages list (Private / Shared / Public).
- In a finished chat, a page step that asked you first now shows under its approval card, like other steps.

## 2026-12-01: Fixes from the live test of Pages

- A page's database now saves from the page itself. Its calls were being turned away before they reached the database; now the database answers them itself. The rest of Coder still only answers gofarther.dev.
- A page with just a database can now keep each viewer's private rows (data/users/) when you open it signed in on gofarther.dev.
- The publish card for a page that asks for extra powers now lists each one and what it lets the page do, and no longer offers "Always for Artifact" there (that choice never skipped those cards). Same for edits asked about in Manual mode.
- Changing the #part of an open page's address now switches the page's view, not only on first open.
- Checked, not changed: Coder's Auto mode does have its own AI checker, and it reviews a publish that would otherwise show a card.

## 2026-12-01: Gloopy's queued messages are kept on the server, like Coder's

- A message you send while Gloopy works is now saved with Gloopy's chat on the server, not only in the open page. Reload or close the tab and it is still there.
- Gloopy reads it as soon as the step it is running finishes, in the same run. If it did not get to it, it goes out by itself when the run ends, even with the tab closed.
- ✕ still puts the text back in the box. Ctrl+Enter sends what is queued right away. The look is unchanged: grey "Queued ✕", one Stop/Send button.
- Pictures and files sent while Gloopy works still wait until it is done.

## 2026-12-01: The tests caught up with today's changes

- After today's merges (voice, the new queue, late helper cards), several old tests still checked the old behaviour: Enter with text answering a card while Coder works, Gloopy's chat not queueing, the old shape of the "queued" code. They now check the new behaviour you asked for.
- One real fix: a comment in the voice code named a docs web address, which broke the rule that the docs page is never linked from inside Coder. The comment no longer names it. Nothing you see changed.
- The two machine start-up tests that failed only in the full run pass on their own; they are slow and time out when the whole suite runs at once.

## 2026-12-01: The queue now looks and works like Claude Code's (your option 3)

- A message you send while Coder works stays in the chat in grey, labelled "Queued", with a ✕. Clicking ✕ takes it back: the text goes back into the message box to edit, and it leaves the queue. "Waiting for Coder" and "Send now" are gone.
- It still goes to Coder as soon as the current step finishes (that already worked; unchanged).
- One button at the right of the box: Stop (■) while Coder works and the box is empty; it turns into Send (↑) as soon as you type. Enter queues while Coder works.
- Ctrl+Enter (⌘+Enter on a Mac) sends what is queued right away, as Claude Code's docs say. The box now just says "Queue another message…" while Coder works.
- Gloopy's tab works the same way: its queued messages show in grey with ✕ and go out as soon as Gloopy is done.
- Yesterday's fix is kept: Enter while a card waits queues your message and the card stays.

## 2026-12-01: A helper's permission card now shows even after Coder has answered

- Before: if a background helper or workflow agent needed your OK after Coder's reply had ended (for example a workflow agent you restarted from View transcript), there was nowhere to show the card, so that step was simply refused.
- Now the card appears at the bottom of the chat, saying which helper is asking, with Allow / Always / Deny. It shows up in the open page while you watch, and it is still there if you reload. Your answer goes straight to the helper and it carries on.
- If you don't answer, the card just waits, as Claude Code's background-agent prompts do ("permission prompts never auto-resolve on idle"; a workflow "pauses on its own only for agent permission prompts").
- The old "could not be asked" refusal is kept only for jobs started from GitHub, where nobody has a page to answer on. Claude Code refuses in that case too ("be refused where nobody can answer").

## 2026-12-02: A message typed while an approval card waits is queued, not a "Denied"

Typing "thanks" in the box and pressing Enter while Coder was working and an approval card was waiting answered the
card as "Denied: thanks". Now, as in Claude Code ("press Enter while Claude is working. Claude Code queues the message
instead of interrupting the turn"), the message is queued and the card stays; you answer the card on the card (Enter on
an empty box still allows it, Esc denies). The box no longer says "Tell Coder what to do instead" while Coder works.
A card left on a paused job (Coder not running) still takes a reply as "deny and do this instead", as before.
Tests: `coder/test/queue-card-1202.test.mjs`, `coder/test/askcard.test.mjs`. Not deployed yet.

## 2026-12-02: Voice dictation (speak your message)

There is now a microphone button in the message box, in Coder's tab and in Gloopy's. Click it, speak, click it again: your
words appear in the box where the cursor was, and nothing is sent until you press Enter. Typing `/voice` turns on Claude
Code's keyboard way too: hold Space while you speak (it says "keep holding…", then "listening…"), or, with `/voice tap`, tap
Space with the box empty to start and again to send. Esc cancels and puts the box back. The language and the on/off switch
are in Settings (Coder's Settings, and Gloopy's Computer page). It uses Cloudflare's Whisper (about $0.0005 a minute, with a
free daily allowance), only for the accounts allowed to use Coder, at most 60 minutes per person per day; the recording is
never kept. The desktop app and the phone app may now use the microphone (the desktop app only for gofarther.dev itself).
Nothing to set up in Cloudflare: the deploy adds it. Not deployed yet.
Tests: coder/test/voice-1202.test.mjs, coder/desktop/test/mic.test.mjs.

## 2026-12-02: Fixes from the second live test: workflow Restart, public page card, stopped helpers

- Restart on one agent of a workflow, after Coder had answered: the new attempt's permission card had nowhere to show (the chat's turn was over), and Coder read that as your "no", so the whole workflow ended "stopped: the owner said no". Now such a card only refuses that one step and the agent carries on, as Claude Code's Esc refuses one step without stopping the helper. The restart itself starts the agent over from the same prompt, as Claude Code's `r` does.
- A workflow that has ended no longer stays as "Workflow · 2 running" in the panel or as "1 running task" after a reload, and Stop on one that already ended just clears its row instead of showing an error.
- A change to a public page now says it is public (it said "as a private page"), and its card no longer offers "Always for Artifact", because Claude Code never skips that confirmation for public pages.
- Helpers you stopped are now announced as "Background agent agent-1 was stopped." (they said "failed"), and a helper is counted once, so the "N finished tasks" link and the panel's "Finished N" agree.
Tests: coder/test/live-bugs-1202b.test.mjs.

## 2026-12-02: Pages: public pages ask every time, reading other people's pages asks, lost comment delivery

Three more Pages items now work as Claude Code's do:
- A public page now asks you before every change, and before every file copied into it. Before, it asked only once per job. "Don't ask again" still never skips it.
- Reading a page someone else made now asks you first in the cases Claude Code lists: another account's public page (always, even in Auto; where Coder can't ask, it doesn't read it), a chat whose network is set to None, when Coder can't confirm who made the page or the chat's network, and in Plan mode. The same asks apply when Coder opens a page's link with web_fetch.
- If a page comment can't be delivered to the chat, Coder tries a few more times, then stops watching that page and says "Stopped watching Page: <name> (connection lost)". Republishing the page starts the watch again.
Tests: coder/test/pages-1202c.test.mjs.

## 2026-12-01: Desktop app downloads, as plain links

The owner asked for normal downloads instead of GitHub build links. The desktop build was run with "publish" ticked, so the Mac and Windows installers are now a public download. Two short addresses were added to the site: gofarther.dev/download/mac and gofarther.dev/download/windows. Each one goes straight to the newest installer. The addresses work after the next deploy. The apps aren't signed yet: on a Mac, open System Settings, then Privacy & Security, then "Open Anyway" the first time; on Windows, "More info" then "Run anyway".

## 2026-12-01: Mac desktop build: the real reason one test always failed

One desktop-app test (Gloopy's browser going through an office proxy) failed every
time on the Mac build machine. The cause: Gloopy's computer only lets its own
browser use the link, and it checks who is calling by reading a Linux system file.
A Mac has no such file, so in the test every connection was turned away. Real
users are not affected (that part only ever runs on Gloopy's Linux computer). The
test now says who it is, and the Mac build passes.

## 2026-12-02: Pages: the pill counts, live pages open faster, shared pages are summarised

Three more things from Claude Code's artifacts page. **The page pill**: with one page it still shows that page's name. With two or more it now says "⧉ 3 pages", and clicking it opens a small list of the chat's pages (newest first). Clicking one opens it in the chat. **Live pages open faster**: when a page asks one of your connectors for data, the answer is now saved in your own browser, for that page and for you only. When you open the page again, the saved answer shows straight away and the fresh one replaces it a moment later. Nothing is saved for people who aren't signed in. **Reading a page someone shared with you**: Coder now gets a short summary of what it asked about, plus a file with the page's full code that it can open. Any instructions hidden in the page are listed in the summary and not followed. The summary is made by Grok, the same way Coder already reads web pages, so there is no new service and no new cost. The comparison sheet now says "In both" for these rows and for eleven changelog rows that Coder already did (.docx uploads, removing one field, the network-share refusal, out_dir reads, empty edits lists and others). Tests: coder/test/pages-1202b.test.mjs.

## 2026-12-02: A page button under the message box

You chose option A for Claude Code's ⧉ page button. When a chat has made at least one page, a small rounded pill now sits under the message box, above the Default and Grok row, with ⧉ and the newest page's name. Clicking it opens that page in the chat, the same as the page card's "Open in chat". It changes as soon as a newer page is made, and chats with no pages don't show it. Gloopy makes pages in its chat too, so Gloopy's tab shows it as well. You also said watched pages should keep counting as running tasks, so that stays as it is. The comparison sheet now says "In both" for this row. Tests: coder/test/page-pill-1202.test.mjs.

## 2026-12-01: Desktop build: one more timing fix

The desktop build failed on both Mac and Windows on test D8. On the slower build machines, the test checked the computer's name and sent its first request before the test link had finished opening. The test now waits for the link before checking. It passed 3 runs in a row here.

## 2026-12-01: For later: who can comment on a page

The owner asked who can comment on a page. Right now only signed-in Coder accounts that the page is shared with as Commenter or Editor can comment. That is the same as Claude Code. Anyone with a public link can only view the page. Nothing was changed. Idea for later: let people outside Go Farther comment, either with a sign-up or by opening comments on public links. This would be the owner's own design, because Claude Code's docs don't have it.

## 2026-12-01: Mac desktop build no longer hangs

The Mac build sat in its tests for 4 hours. One test compared folder paths, and on a Mac the temp folder has two names (/var and /private/var), so it failed. After failing, it left a small helper program running, which kept the test run open forever. The test now compares the real folder paths, and it always stops its helper. The build button also now gives up after 45 minutes instead of 6 hours.

## 2026-12-01: Comparison sheet: rows refreshed after today's builds

- `docs/claude-code-vs-coder.xlsx`: 119 rows rechecked against the code and updated (each tab and its copy in Everything),
  each note naming the Coder file and "Updated 2026-12-01": pages/artifacts 40 (plus 3 changelog lines), browser 11,
  schedules 8, helpers and workflows 33, background panel 2 changelog lines, worktrees 22 (several of these are notes only).
- Summary recounted: same as Claude Code 2,575 → 2,644, different 3,064 → 3,072, doesn't have 12,044 → 11,967.
- Left as they were where the code didn't clearly show it: the scheduling-off switch (CLAUDE_CODE_DISABLE_CRON: Coder has
  none), bundled skills, page refresh/cache, a few database and workflow details.

## 2026-12-02: Pages, second round

- **"Yes, and don't ask again for Artifact"** is now on the publish card, as in Claude Code, but not for a helper, after a
  background result or another session's message, or after the chat was compacted. As before, pages with capabilities, public
  pages and the first publish in plan mode or a scheduled turn always ask.
- **Auto mode:** Coder's checker reviews a publish that would ask, instead of showing you the card. It shows the card if
  it can't decide.
- **Manual mode:** a publish that also edits its file asks first, even with an Artifact allow rule.
- **Background tasks panel:** lists the pages the chat is watching ("Watching page"). Stop asks first, then pauses Coder's
  replies on that page until you resume them.
- Not built: the cached-then-fresh live data (still no source). The ⧉ pill under the chat box needs your pick: two mock
  options are in the screenshots (A: the latest page's name; B: a count that opens a list).
Tests: coder/test/pages-1202.test.mjs (P12-13 to P12-16). Sheet Artifacts tab: 83 In both, 31 Different.

## 2026-12-02: Pages: the last gaps from Claude Code's artifacts

Checked every row of the sheet's Artifacts tab against Coder's code and Claude Code's docs and changelog. Many rows still said
"Coder has no artifacts" from before Pages were built; they are now marked from the code (79 In both, 35 Different). New:

- **Each viewer's private rows.** A page with `db` and `user` can keep rows under `data/users/me`: each signed-in viewer
  sees only their own. Someone else's read as empty, and writing to them says not found. Coder's page_data uses `me` for you.
- **Clearer database errors:** updating a row that doesn't exist (use set to create it); a page with no database says
  republishing with `db` helps (and a page that doesn't exist says it doesn't); the size limit says how big the write would
  make it and to delete rows to free space; an ordered query that fills its page says how to read the rest.
- **page_data `out_dir`:** saves the rows it reads as JSON files in a folder.
- **.docx files** can be uploaded to a page as assets.
- **A new private page from your own message no longer asks first** (Claude Code's rule). Pages with capabilities, public
  pages (once per job, also when changing one already public), plan mode and scheduled turns still ask.
- **The page opens over the chat on its first publish**, and **Ctrl+]** reopens the chat's latest page.
- **Who published it:** the page's top bar shows "By <name>" to people it is shared with, and "Content is user-generated and
  unverified." to someone opening a public link signed out.
- Publishing with edits: an empty list of edits now just publishes; with a hook on Edit or Write the edits are refused with
  Claude Code's message; the approval card says "Also makes N edits to that file on disk."; a file on a network share is
  refused unread.
- Page rules: a sticky header paints the band above it on phones (the Docs type's bar does); for a page with views, Coder
  writes out each view's link and says the address bar stays the same.

Not built, with the reason: the "hidden marker file" for rows others wrote and the pause after repeated refused writes (the
changelog doesn't say what they are), the live-data browser cache (the docs don't say how a page gets the cached answer and
then the fresh one), a ⧉ pill under the chat box (needs your design), and claude.ai plan, organization and sign-in rows.
Tests: coder/test/pages-1202.test.mjs. Screenshots: the header label (scratchpad pages1202). Not yet tried live on gofarther.dev.

## 2026-12-02: Fixes from the live test (background tasks, PNG export, scheduled prompts)

- **Stop all really stops.** With two helpers each running a 60-second command, Stop all took only one off the panel, and
  after a reload both were running again; their commands ran to "Completed". Two causes: each stop's answer put the list back
  as the machine had it (the other helper still in it), and a stopped helper only noticed after its command ended. Now every
  helper stopped stays off the panel, and a stopped helper's running command is ended on Coder's machine within half a
  second, and a card it is waiting on is withdrawn (as Claude Code's TaskStop ends the agent's step in flight).
- **A restarted workflow agent starts over at once.** Restart used to wait for the agent's old run to finish, and that run
  sat on a card and a 60-second command, so the workflow stayed at "1 agent running". Now the old run is cut (its command
  ended, its card withdrawn) and the new one starts. Stop all also stops a workflow left running after Coder's answer,
  through its own background row, which works without a running turn.
- **One workflow, one row.** A workflow left running showed twice in Background tasks ("Workflow · parallel-sleep" and
  'workflow "parallel-sleep"') and counted as 2. Now it is one row (with its start time).
- **PNG export downloads.** On a page's own link (/page/…) and in the Pages window, "Ready to save: Home.png" showed but
  nothing came. Those now show a "Save Home.png" button at the bottom right, as the chat's page view does; clicking it saves
  the file (Claude Code: "The viewer saves it through a download control on the page").
- **A new scheduled prompt shows at once.** After /proactive or /loop made one, the "1 running task" link came only after a
  reload. Now the chat's schedules are looked up again right after Coder's schedule step and at the end of every reply.
- **Delete token on a webhook: kept as it is.** It removes the webhook trigger, and that is what Claude Code does (routines
  docs: "Turn off API access: click Delete token … This removes the API trigger").

## 2026-12-01: Fixes from the live test

- **Helpers' cards ended "No answer" by themselves (A, and the workflow Pause, B).** When Coder's reply finished, a
  background helper's (or workflow agent's) permission card that was still open was closed as "No answer" at once, and its
  command never ran. Now the chat stays working while any helper's card is waiting, so your Allow or Deny reaches it (Claude
  Code: background helpers' prompts are surfaced in the main session and you approve them there). The odd "Permission rule
  Monitor…" line only comes from a Monitor call under an `ask: Monitor` rule; a plain Bash command never gets it, so that
  part could not be reproduced.
- **A message lost right after opening a chat (C):** not reproduced from the code; nothing changed for it yet.
- **Open in chat** no longer flashes a second "Go Farther" bar (D); **⤢ big mode** now dims the whole screen (E); with
  **Pause all**, each page card says "Replies paused" (F); the schedule list says "N shown · M of 10 tasks" when a filter or
  search hides some (G); a GitHub-event task's **Runs with** names its repository (H); the background panel no longer shows
  an empty **Running** header (I). The ExitWorktree card keeps Yes/No: that is Claude Code's own wording for a tool's
  permission prompt (J).

## 2026-12-01: /design-sync

New command in a chat with a repository: `/design-sync` (optionally with a name, e.g. `/design-sync Acme DS`). On Coder's
machine it finds the repository's React components, renders each one (each of its stories, else once) with the React
installed in the project, reads the colors, fonts and corners from the CSS, and publishes it all as a Design System page:
the real components are drawn on the page, with a note that the page follows the code. The first time it asks you to
confirm the name; later runs show what is added, replaced and removed and ask before updating. The link is kept in
`.design-sync/artifact.json` (to commit), so the next run updates the same page. Components that fail to render are listed.
Screenshot: docs/screens/design-sync-1201-page.png. Not yet tried live in the browser.

## 2026-12-01: Schedule gaps from the audit

- **Webhook token: Regenerate and Delete token.** In a task's Edit form, a webhook row now has "Generate token", and once
  made, "Regenerate" (the old token stops working; the new one is shown once in "Token generated") and a trash icon,
  "Delete token", which turns off API access by removing the web address. Both act at once, as in Claude Code's docs.
- **"+ New task" opens a menu:** "Create with Coder" (opens a new chat with "Create a scheduled task for me…" in the box;
  you describe it and Coder makes it) and "Set up manually" (the form, as before).
- **/proactive** now works as another name for /loop, as in Claude Code.

Screenshots: docs/screens/schedule-1201d-*.png. Tests: coder/test/schedule-1201d.test.mjs.

## 2026-12-01: Worktree gaps from the audit

Three things from Claude Code's worktrees page, now in Coder (tests: coder/test/worktree-1201d.test.mjs):

- **Making a worktree skips the repository's own filter drivers** (Git LFS set up with `--local` and the like), because
  a filter driver is a shell command anything could have put there; files come out as LFS pointer files (run `git lfs pull`
  inside). Checkout runs with `GIT_NO_REPLACE_OBJECTS=1`. An `includeIf` or a Git LFS program setting
  (`lfs.customtransfer.<name>.path`, `lfs.standalonetransferagent`) in the repository's own git config stops it, with Claude
  Code's exact error.
- **Reusing a worktree name** opens the existing worktree instead of the old "already exists" error. With the default
  "fresh" base, a clean one still on its own branch with no commits of its own moves to the latest default branch; otherwise
  it reopens where it was. A folder of that name that git doesn't list says it "belongs to a different repository".
- **Identity check before using a worktree**: "Refusing to use <path> as an isolation worktree" when its `.git` points at
  the main repository's own `.git`, git resolves it to another checkout (`core.worktree`, or a hook's folder made inside the
  repository), its `.git` can't be read, or it contains the checkout. Applies to entering by path, reusing a name and a
  WorktreeCreate hook's folder. The refused folder is left alone.

Not built: helpers in a worktree refusing "some git commands that can rewrite branches shared with your checkout" (changelog).
Claude Code's docs don't list which commands, so building it would mean guessing.

## 2026-12-01: Design pages: edit and export

Design pages now do what Claude Code's design canvas does ("Select an element on an artboard and change it, and your edits
save automatically. You can export each artboard as PNG or PDF."). On a Design page, you and your editors click an element
and change its text, place, size, colors and corners in a panel on the right; each change saves the page a moment later as a
new version. If someone else saved a newer version first, nothing is overwritten: the page says so and asks you to reload.
Viewers can only look. PNG and PDF buttons in the top bar save the chosen artboard (the selected element's, or the one in the
picker), made inside the page, no outside library. Tests: `coder/test/design-edit-1201.test.mjs`. Screenshots:
`docs/screens/design-edit-1201-*.png`. Not yet tried live on gofarther.dev.

## 2026-12-01: Background tasks: schedules, loop wake-up and goal in the panel; "Earlier in this session"

Two items from Claude Code's changelog.

- **Scheduled tasks, the loop's wake-up and the goal now show in the Background tasks panel**, under Running, and count in
  the "N running tasks" link. Each has a Stop button that asks "Stop this? Yes / No" first. Yes cancels the scheduled prompt,
  stops the loop's wake-up or clears the goal. Coder has no forks of a chat, so that part of the changelog doesn't apply.
- **"Earlier in this session"**: helpers that finished in earlier messages are listed in the panel (the newest 20 are kept on
  Coder's machine with the chat, so they're still there after a restart). Each has "View transcript" (its prompt) and
  "Message", which puts "Send a message to helper earlier-N: " in the message box. Coder can now continue one of them with
  send_message in a later message, as Claude Code can. When nothing is running, the link reads "N earlier helpers".
- Not yet tried live on gofarther.dev. Screenshots: `docs/screens/background-1201d-*.png`. Tests:
  `coder/test/background-1201d.test.mjs`.

## 2026-12-01: Pages: viewers' connectors and last gaps

You approved these. Each one follows Claude Code's docs:

- **Each viewer uses their own connectors.** Claude Code: "By default, when a published page calls a connector, the call uses the account of the person viewing the page, not the account of the person who published it". Each viewer is asked once before the page's first connector call ("claude.ai asks each viewer for permission before the page's first connector call"). If they say no, the page keeps working without its live parts until they reload. A viewer who hasn't connected that connector sees "This page uses the Linear connector, which your account hasn't connected. Connect it in Connectors, then reload the page." People who aren't signed in get no connector calls.
- **Live sharing (the old way, now a switch).** Claude Code: "If you turn on live sharing for a dashboard, the calls you share run through your account." The share box of a page that uses connectors now has one checkbox: "Live sharing off: each viewer uses their own connectors". Tick it and it says "Live sharing: connector calls run through your account", and works the way it did before (you allow each tool once). Screenshots: `docs/screens/pages-1201c-live-off.png`, `pages-1201c-live-on.png`.
- **The pages list says what kind each page is** ("web page", or "document" for one made from the Docs type). Claude Code changelog: "Improved Claude's list of your artifacts: it now marks web pages".
- **Mermaid line breaks.** Claude Code 2.1.330: "Fixed line breaks and class stereotypes missing from Mermaid diagrams in HTML artifacts". A `<br>` in a diagram label and `<<interface>>` in a class diagram now show up.
- **Page data: `as_level` and `profiles`** (from Claude Code's ArtifactData tool). `as_level` lets Coder check what someone with less access could do ("view" can't write anything). `profiles` gives the names of the page's people (you and whoever it's shared with). Coder's page databases have no extra rules, so "interact" and "admin" do the same as you.
- **Links to one view of a page.** Claude Code: "Each link is the artifact's link with an anchor on the end, such as #overview". The `#name` on a page link now goes on to the page, and Coder's page instructions tell it to route each view on it.
- Still missing (bigger, not built): private per-viewer data in a page's database (`data/users/me`) and database access rules.
- Tests: `coder/test/pages-1201c.test.mjs`. Not tried live yet; nothing was deployed.

## 2026-12-01: Helpers gaps from the audit

Three things from Claude Code's helper (subagent) docs, now in Coder:
- **@ a helper in the chat box.** Typing @ now lists, after the files, the helper types (built-in, the repository's, plugins')
  and this chat's named helpers that are running, with "running" beside them. Picking one writes `@"name (agent)"`; typing
  `@agent-name` by hand works too (while you type that, the list shows files only, as in Claude Code). On send, Coder is told
  to run that helper for the task (or continue a running one).
- **Sibling roster.** A new helper that can use send_message is told, when it starts, the other named helpers in the chat
  (and main, the chat itself). Only when at least one other helper has a name.
- **Progress summaries.** A running helper's line now shows a short line of what it is doing now (screenshot:
  docs/screens/helpers-1201d-summary.png). Each one is a small Grok call (lowest effort, no tools, from the helper's last
  few steps, not its whole conversation), at most every 30 seconds and only when it took new steps. On by default, as in
  Claude Code; `CLAUDE_CODE_DISABLE_AGENT_PROGRESS_SUMMARIES=1` in the chat's environment turns them off. Claude Code's docs
  don't say how often it writes one: the 30 seconds is Coder's choice.

## 2026-12-01: Comparison sheet: Summary tab recounted

The Summary tab's totals were typed in by hand and had drifted (some since before today). They are now recounted from each
tab's Status column: "In both" = same, "Different", "Only Claude Code" = doesn't have, "Only Coder"; "Doesn't apply" counts
as a feature but in no other column. All sections now: 17,850 features, 2,575 same, 3,064 different, 12,044 Coder doesn't have.

## 2026-12-01: Comparison sheets: worktree rows updated

The comparison sheet (docs/claude-code-vs-coder.xlsx) still said "Coder has no worktrees" on rows Coder now does. Each row was checked against the code (coder/container/coder-worktree.mjs, enter_worktree/exit_worktree in coder-agent.mjs, server.mjs) and 19 rows changed, each in its own tab and in "Everything" (38 rows in all):
- **15 now "In both":** worktree.baseRef, worktree.sparsePaths, worktree.symlinkDirectories (and its paths/default row), .worktreeinclude, asking Coder to work in a worktree, exit with another branch checked out, exit when the state can't be checked, the four isolation checks and the two rows about what they stop and don't, helper worktree locks, the sweep releasing stale locks, old worktrees removed after cleanupPeriodDays, and the write block removing the worktree tools.
- **4 now "Different":** the "worktree" setting (no bgIsolation or location), how sparsePaths behaves (not checked for every helper), the exit Keep/Remove prompt (no resume command printed), and what the sweep keeps (no filter-driver or --worktree-session cases).
- Left as they were: desktop, VS Code, SSH, --worktree/--tmux, resume, status line script, background-session and Agent SDK rows, and the exact Claude Code error texts, because Coder doesn't have those. The tools sheet and the .md had no stale worktree rows. The Summary tab's counts were not recounted.
- Not tried live: this only changes the sheet.

## 2026-12-01: Schedule: model picker

The New / Edit scheduled task form now has a **model picker** next to effort, in the grey strip under Instructions:
"Default · Grok 4.7 ⌄ · Default · low effort ⌄". Today there is one model; when more come, they show up here by
themselves (it uses the same list as the chat's model picker, nothing typed in twice).

- Each scheduled task keeps its model (none = Default). A model that isn't on the list is refused.
- Each run starts its chat with the task's model and effort.
- A task's page shows "Runs with: <environment> · <model> · <effort>".
- Coder's own schedule tool can set `model` too.

Tests: `coder/test/schedule-model-1201.test.mjs`. Screenshot: `docs/screens/schedule-model-1201.png`. Not deployed or tried live yet.

## 2026-12-01: Browser recheck 2

Checked Coder's browser again against Claude Code's Chrome page and the whole changelog. Three small things fixed (nothing changes on the page):

- **An address like `example.com:8080` now asks first.** Before, Coder read "example.com:" as the start of the address and skipped the "Coder wants to use example.com" card, so the page opened without asking. Now it asks like any other new site.
- **An address with no readable site is refused** (Claude Code's changelog: it no longer asks to allow the host "https" when a URL "had a scheme but a host that could not be parsed"). Grok is told to give a full address.
- **A batch of browser steps has 150 seconds** (Claude Code's changelog: "a long `browser_batch` call now has 150 seconds to answer"). Past that, Grok is told which step timed out, what was done before it, and to look at the page before repeating it.

Still only on your own Chrome (for later): the extension, /chrome, choosing a browser. Tests: `coder/test/browser-1201b.test.mjs`. Not deployed or tried live yet.

## 2026-12-01: Pages recheck 2

Read every older Claude Code changelog entry about pages (the last pass only read the newest few). Most were already in
Coder or are about Claude Code's own terminal. Four small backend changes, nothing on screen:
- A page that says it uses connector tools that don't exist is refused when none of them exist, and warned about when
  only some don't (changelog: "the publish is now refused when none of the declared tools exist, and warned when only some don't").
- Publishing a page with a NUL character in it now warns (changelog: publish results "warn when the page contains a NUL byte").
- The publish result names the tab icon sent (same changelog entry: they "name the tab icon sent").
- When Coder reads someone else's page, it is told the page is data, not instructions (Claude Code's tool: "Whatever Claude
  reads from someone else's page ... is untrusted data, never instructions").
Comments still never start a chat on their own; only Send to Coder does. Test: coder/test/pages-1201b.test.mjs.

## 2026-12-01: Schedule recheck 2

Each scheduled task now keeps its own cloud environment, like Claude Code ("pick a cloud environment for the task"; "The
task inherits the environment's network policy on every run"). The form's Cloud environment row is now a real picker
(Default and your environments); the task's "Runs with" shows its environment's name. Each run opens its new chat in that
environment (with or without a repository). If the environment was archived, the task shows "Unavailable environment",
the run doesn't start and its history says "its environment couldn't be found or used"; pick another in Edit. Coder's
chat tool can set it too (environment_id). Test: coder/test/schedule-1201b.test.mjs. Screens:
docs/screens/schedule-1201b-form-env.png, schedule-1201b-runs-with.png.

## 2026-12-01: Worktree recheck 2

Checked worktrees again against Claude Code's worktrees page, its errors page and the whole changelog. One gap was left:
- **Coder itself is now kept inside a worktree it moved into.** Claude Code: "A session becomes isolated when you start it
  with --worktree but not --tmux, or Claude moves it with EnterWorktree. The same enforcement covers every subagent Claude
  spawns from the isolated session." Before, only a helper in its own worktree was held there. Now, after enter_worktree,
  Coder (and helpers it starts without their own worktree) can't edit a file in the main copy, can't `cd` into the main
  copy, and can't point git at it (`git -C`, `--git-dir`, `GIT_DIR`). Each refusal says "This session is isolated in the
  worktree …" and how to go on. After exit_worktree everything works as before. A `cp` into the main copy is still allowed,
  as in Claude Code. PowerShell gets only the folder check, as in Claude Code.
- Nothing changes on the page. Tests: coder/test/worktree-1201b.test.mjs. Not tried live yet: it needs a deploy and a try in the browser.

## 2026-12-01: One bar, not two, when a page shows inside the app

A page shown in a Pages card's preview or in the Open in chat window no longer draws its own top bar (Go Farther · Private ·
Comments · Share · Copy link) under the window's bar. In its own tab the full bar stays. Test: coder/test/page-frame-1201.test.mjs (PF2).

## 2026-12-01: Page previews and Open in chat show private pages (like Claude Code)

The live check after today's deploy found the Pages cards' previews blank, and Open in chat blank too: a page's own link
refused to be shown inside any window. Now it may be shown inside gofarther.dev itself (never on another site), and the
two windows that hold it can use your sign-in, so private pages show, like Claude Code shows them in the app. The page's
own code still runs locked in its inner box, as when you open its link in a new tab. Test: coder/test/page-frame-1201.test.mjs.

## 2026-12-01: Schedule page (layout C+2)

The Schedule page now has the layout you picked. On the left: a search box, All /
On / Off / Failed, and a card per task (its name, when it runs, its last 5 runs as
green or red dots, and when it runs next: "in 14 h", "on event" or "off"); tasks
turned off are dimmed, with "N of M tasks" under them (M is the most tasks your
account allows, 10 unless changed). Each chat's own scheduled prompts and /loop
wake-ups are still listed under the tasks. On the right, the chosen task, as in
the design you approved: its name, Edit, ⋯ (Duplicate, Delete), Run now (asks
first) and the Active switch; "Next run tomorrow at 9:00 AM" (or "Runs on
event", "Off"); the yellow warning when the last run failed or GitHub is
disconnected (with Open chat); then History on the left (each run, how it
started and why it failed, Open chat, "Show all N runs"; or "No runs yet") and,
on the right, Instructions, Repeats, Runs with (repository or "No repository",
each connector, "Default · low effort") and Details ("Created by <you> · <date>").

"+ New task" opens the form from your reference: Name, Instructions (with the
effort picker in its footer), Trigger (Schedule, GitHub event or Webhook; + adds
another GitHub event or webhook), Repository (None allowed), Cloud environment,
Advanced settings (connectors), Cancel and Create. Edit opens the same form
filled in from the task, titled "Edit scheduled task", with Save: its schedule
reads back as e.g. Weekdays at 09:00, and its GitHub events and web addresses
are rows under Trigger, each with ✕ to remove.

Small backend additions, with tests: each task's run counts, the most tasks
allowed, a Failed filter (last run failed) and Duplicate (a copy named
"<name> (copy)", counted against the limit). Not shown because nothing stores
them yet: how long a run took and a one-line summary of what it did; Cloud
environment always shows Default, the only one Coder has. Screenshots:
`docs/screens/schedule-page-c2.png`, `docs/screens/schedule-page-empty.png`,
`docs/screens/schedule-new-task.png`.

## 2026-12-01: Pages, docs pass

Read the parts of the Claude Code docs the last check skipped (artifact sharing, comment
replies and watching, the Agent SDK's artifact fields, the changelog's artifact entries,
and the page-database tool's own description) and built the four things you approved:
- **Pause replies.** Each page's ⋯ menu in Pages has "Pause replies" (and "Resume
  replies"); the Pages header has "Pause all". While paused, Send to Coder still marks
  the thread as sent but starts no turn, and the chat gets "Comments are waiting on
  Page: …". A page's own pause stays until you resume it (publishing again doesn't undo
  it); "Pause all" ends with your next message, as in Claude Code.
- **Share a chosen version.** The Share box has "Always share latest version". Untick it
  and pick "Sharing version N": viewers, commenters and the public link see that version;
  you and editors still see the newest. (Pages with extra files always share the newest.)
- **Public pages ask before each comment reply.** Coder shows the permission card before
  it replies to a comment on a public page.
- **Version pins on page data.** Every document Coder reads now shows a version; Coder must
  pass it as if_version when changing a document that exists, and a stale pin writes
  nothing and says the current version. The page's own code is not pinned.
Tests: coder/test/pages-docs-1201.test.mjs. Pictures: docs/screens/pages-docs-1201-*.png.

## 2026-12-01: Helpers re-checked against Claude Code's subagents

Checked Coder's helpers again against Claude Code's subagents page (all of it), the tools reference (Agent, SendMessage, TaskStop) and the changelog. The docs had not changed since the last check, and almost everything already matched. One thing was missing and is now built:
- **Background tasks off means Coder waits for its helpers.** Claude Code: "If you set the CLAUDE_CODE_DISABLE_BACKGROUND_TASKS environment variable to `1` ..., Claude waits for subagents to finish before it continues." Before, Coder's switch (CODER_DISABLE_BACKGROUND_TASKS) turned off background commands only; helpers still started in the background. Now they run in the foreground too.

Not changed: the one line in the chat and View transcript in the Background tasks panel. Nothing on the page changes. Not tried live on gofarther.dev yet. Tests: `coder/test/recheck-helpers-1201.test.mjs`.

## 2026-12-01: Coder's browser, checked again against Claude Code

Checked Coder's browser once more against Claude Code's Chrome page and its changelog. Nearly everything was already there from the earlier rounds. Two small things were missing, now built (nothing changes on the page):

- **A warning on saved GIFs.** Claude Code's page says a recording "captures everything visible in the browser, including account details on logged-in pages, so review it before sharing it outside your team". Coder now says the same when it saves a GIF or drops one on a page.
- **Text where a list belongs is refused.** Claude Code's changelog: browser tools "refuse some escaped or JSON-text inputs and tell Claude how to respell them". If Grok sends a click point, a batch of steps or the like as text instead of a real list, the step is refused before the browser is touched, with the right way to write it.

Still only on your own Chrome (for later): connecting the extension, /chrome, choosing a browser. Tests: `coder/test/recheck-browser-1201.test.mjs`. Not deployed or tried live yet.

## 2026-12-01: Worktrees checked against Claude Code again

Checked Coder's worktrees (enter_worktree, exit_worktree, helpers' own worktrees, the old-worktree sweep, the top-bar chip and the Keep/Remove card) against Claude Code's worktrees page, tools reference, hooks reference, settings reference, status line page and changelog. Most already matched. Fixed now:
- **Submodules count as work.** Leaving with "remove", and the old-worktree sweep, now see uncommitted work inside a submodule, even when the repository says to ignore submodules. Claude Code checks "uncommitted work inside checked-out submodules".
- **Commits that can't be counted are not "clean".** If git can't count a worktree's commits, Coder now asks or refuses instead of removing it. Claude Code "prompts you rather than removing".
- **Another branch checked out in a worktree is kept.** Removing a worktree now deletes only its own branch (worktree-<name>), not a different branch Coder switched to in it. Claude Code: "Either answer keeps that other branch and its commits".
- **Workflow agents' old worktrees are swept too** (wf-*), not only helpers' (agent-*).
- **The chip's hover also names the folder Coder came from** (the status line's original_cwd). Nothing else on the page looks different.
- **Helpers' worktrees are locked while they work** (you: "match Claude Code on the worktree lock"). Claude Code "takes a git worktree lock on the worktree it creates for an agent, so that concurrent cleanup can't remove it during the agent's first run". Coder now locks each helper's and workflow agent's worktree when it's made. The lock's note names the chat, the job, the machine and when the job started. The lock comes off when the helper finishes, before the worktree is kept or removed.
- **The sweep clears locks left behind.** Claude Code's sweep "releases a lock Claude Code set for a session whose process has exited" and "never releases a lock you set yourself". Coder clears its own lock only when that job has clearly ended: no job with that id is running on the machine, and the chat is running a different job or none. Then the usual checks decide (old, clean and nothing unpushed is removed). A running job's lock, and any lock you set yourself, stay.
- Tests: coder/test/recheck-worktrees-1201.test.mjs. Not tried live yet: it needs a deploy and a try in the browser.

## 2026-12-01: Workflows checked again against Claude Code; pause, restart and the "Large workflow" warning added

Coder's workflows were checked point by point against Claude Code's workflows page, its changelog and its workflow-writing guide. Most of it was already there. What was missing and is now added (no cost, nothing paid):

- **Pause and Resume a run** (Claude Code's `/workflows` key `p`). In the Background tasks panel, the workflow's card now has a blue **Pause** link (then **Resume**). While it is paused, no new agent starts; the ones already running carry on.
- **Restart one agent** (Claude Code's key `r`). In the workflow's transcript, each running agent has **Skip** and **Restart**. A restart starts that agent over and counts as one of its five retries, as in Claude Code; its row then says "(retry 1)".
- **Skip is back.** Since the one-line design, Skip for an agent was nowhere on the page. It is now in the transcript next to Restart.
- **"Large workflow" warning.** When a run starts more than 25 agents (or more than your size setting's count, if you set one), or its agents have used over 1.5 million tokens, the card says **Large workflow**. It is only a warning, as in Claude Code. (Claude Code uses a token *estimate*; Coder counts the tokens used so far.)
- The workflow's card in the panel now also has **View transcript**.

Not added (your call): saving a run as a command (`s`), filtering agents by status (`f`). Not tried live on gofarther.dev yet. Screenshots: `docs/screens/recheck-workflows-1201-*.png`. Tests: `coder/test/recheck-workflows-1201.test.mjs`.

## 2026-12-01: Background tasks re-checked against Claude Code

Checked background commands, monitors, stopping, the Background tasks panel, completion notices, CODER_AUTO_BACKGROUND_TASKS and the 3-minute move against Claude Code's docs again. Nearly all of it already matched. One thing was missing and is now built:
- **A helper's own background commands and monitors now end with it, as in Claude Code.** When a helper Coder waits for ends (finished, failed or stopped), the background commands and monitors it started are stopped. A background helper's commands keep running, but if you stop that helper, its monitors stop with it. (Docs: "A command that a foreground subagent started stops when that subagent's run ends" and "When you stop a subagent that started monitors, for example from /tasks, those monitors stop with it.")
- **Stop all.** The Background tasks panel's header has a small grey "Stop all" link on the right when 2 or more helpers or workflows are running. It stops all of them; commands and monitors keep running, as Claude Code's Ctrl+X Ctrl+K does ("Stop all running background subagents in this session"). Picture: `docs/screens/recheck-background-1201-stopall.png`.
- Also checked the changelog, the rest of env-vars, both comparison sheets, claude-code-vs-coder.md, tool-by-tool.md and coder-features.md. The sheet now marks CODER_AUTO_BACKGROUND_TASKS as built (it still said "not in Coder") and the stop-all row as built.
- Not built (ask first): Claude Code's check-in reminders on still-running helpers (CLAUDE_CODE_WORKER_CHECKIN_SCHEDULE), since each one is an extra Grok call.
- Not tried live yet. Tests: `coder/test/recheck-background-1201.test.mjs`.

## 2026-12-01: Scheduled tasks, fourth check against Claude Code (ready for the Schedule page)

One more pass over scheduling, behind the scenes only, so the Schedule page can be built next. Four small gaps were found and filled (no extra cost):

- **A task with no schedule:** a cloud task can now run only on its GitHub events, its web address or Run now, with no time of its own (Claude Code lets you remove a task's schedule trigger with its trash icon). The page sends "no schedule"; giving it a time later brings the schedule back.
- **Running a finished one-off again:** giving a one-off task that already ran a new time turns it back on, and counts in the same 30 an hour as Run now and web-address calls (Claude Code's limit table says the same).
- **"Cancelled" in a task's history:** a run whose chat you deleted now shows as Cancelled, as Claude Code's History does when you archive a run's session.
- **A warning under History:** each task now carries "The last run failed." or "This didn't run ..." from its last run, cleared by the next run that starts.
- **When GitHub is disconnected** (you asked for this one too). Claude Code: "If your GitHub connection is missing or expired when a run is due, the scheduled task skips runs until you reconnect, for up to 72 hours. Reconnect GitHub within that window and the task resumes on its own. After 72 hours without a connection, the task turns off, and you turn it back on after reconnecting GitHub." Coder now does the same:
  - A run is skipped ("GitHub is disconnected") when GitHub refuses your sign-in: no saved sign-in, a renewal GitHub refuses or that expired, a 401, or the Coder app no longer on the repository.
  - The task stays on and keeps trying. The page shows when it started and the warning "GitHub is disconnected. Reconnect GitHub; this task turns off after 72 hours."
  - The next run that gets GitHub clears it. After 72 hours the task turns off; turning it back on starts it fresh.
  - GitHub being slow or down is an ordinary failed run, not a disconnect. Tasks with no repository, or whose runs go into an existing chat, are never affected.
- Also removed a repeated block of code in the Schedules API that never ran.
- Tests: `coder/test/recheck-schedule-1201.test.mjs`. Not deployed or tried live yet.

## Waiting on you (noted 2026-11-06, your word: "Note it, i will do it later")

- **Delete the "gofarther-ml" tunnel in Cloudflare.** It linked the old open AI model server (Ollama) to model.gofarther.dev. Its address is already deleted, so nobody can reach it, but the computer running it is still on. In Cloudflare: Zero Trust, Networks, Tunnels, gofarther-ml. Its Connectors tab shows which computer it runs on. Delete the tunnel, and stop Ollama on that computer if you don't need it.
- Only when you add a new person to Coder (added 2026-11-15): check that Supabase's "Confirm sign up" email shows the code. A brand-new email gets that email, not the one you get. In Supabase: Authentication, Email Templates, Confirm sign up: it needs `{{ .Token }}` in it. If it only has a link, add the code.
- Only when you want automatic code reviews (added 2026-11-07): in GitHub's settings for the gofarther-coder app, tick the "Pull request" events and set "Checks" to read and write. `@coder review` comments work without this.
- **Connect Linear on jessica.gofarther.dev (added 2026-11-11, "note it for later im not home").** Linear's login has a "Verify you are human" check that only you can do.
  1. Sign in at jessica.gofarther.dev as the test account.
  2. Go to Connectors, Discover, Linear, Connect.
  3. Press Approve, then Continue with email with the test account's address, tick the human check and type Linear's code.
  4. Tell me, and I'll check it shows ✓ with its tools.
- **Change the test account's password (added 2026-11-11):** it was in the chat.
- **Before charging for Coder (added 2026-12-14, docs/licenses.md):** create the support@gofarther.dev mailbox (the written offer for git's source names it); press "build desktop apps" with publish once so git's source goes up; have a lawyer look at docs/licenses.md.
- Only when you want the apps in the stores (added 2026-11-07): an Apple Developer account ($99 a year) and a Google Play Console account ($25 once).

- **To go over later (your word, 2026-11-15: "this is something we are gonna go over later on, note it"): permission rules.** In Coder they're kept on our server, one list per repository, opened from the gear menu (or /permissions for the mode). In Claude Code they live in settings files (yours, and the project's .claude/settings.json). We'll decide together how ours should work.

- **To decide (added 2026-12-17, "note that stuff"):**
  1. **Bot checks in the browser.** In a live test, DuckDuckGo showed "select all squares containing a duck"; Coder ran a script on the page and got past it without solving it. Claude Code's browser stops and asks you to solve it. Match that?
