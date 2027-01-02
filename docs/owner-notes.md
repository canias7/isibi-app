# Owner notes

The owner's running log, newest first, in plain English. Started fresh on
2026-11-05: everything from the old website builder was deleted, and the old
log (81,000 lines) is in git history.

This file holds the current month only. Earlier months are in
[`docs/owner-notes/`](owner-notes/), one file per month (for example
[`owner-notes/2026-11.md`](owner-notes/2026-11.md)). When a new month starts, move the
finished month's entries there. The "Waiting on you" list stays at the bottom of this file.

## 2027-01-02: a Mate's helpers work like Coder's (you asked)

Before, a Mate had up to 4 helpers, they only looked things up, each stopped after 5 minutes, and the Mate waited for them.

- **Up to 20 at once**, 10 minutes each, the same as Coder's.
- **In the background:** the Mate answers at once and you go on chatting. When they are done it goes on by itself.
- **You see them** in "3 running tasks" and its window. Open one to read along, write to it, or stop it.
- **They can do more:** click, type and fill in forms in a browser tab of their own, run commands, and read one long page in full.
- **Never a helper:** buying, booking, sending, deleting and signing in. It stops before that step and tells the Mate, which does it with its own card. This holds even when the Permissions page says Allow.
- **No row on the Permissions page:** helpers are always on.
- In a schedule, an alert or a group, the Mate waits for its helpers and answers once.
- Each helper uses the plan, like the Mate's own work, and stops at the plan's limit.
- **Also fixed:** in Coder's cloud chats, a background helper stopped working once you wrote again.
- Tested with scripted answers on the real loop, a real browser and the real page; not yet tried with the real AI. It works on gofarther.dev after a deploy, once the cloud computers have the new code (`sudo gloopy-host update`).

## 2027-01-01: watch Coder's browser in a cloud chat, and take it over (you asked)

Before, Coder's browser on the cloud computer could not be seen. When a site wanted a sign-in or a check that you are a person, Coder sent you to a window that wasn't there, and got stuck.

- **A Browser button** beside Terminal and Preview (on a phone: in ⋯) shows Coder's browser live, with its tabs and the address. It looks like the one of a Mate.
- **Take control**: you click, drag, type, go to an address, change tabs or give the page a file. Coder's browser waits meanwhile. **Hand it back**, closing the view or sending a message gives it back. It also goes back by itself when nobody looked at it for 15 minutes.
- **A card, "Do this step for me?"**, when a site needs you: it says the site and the step. **Open the browser** opens it with your control on that page; **Done, hand it back** lets Coder go on. **Not now** lets Coder go on without it.
- A scheduled task, an alert or GitHub never takes the browser from you while you use it.
- When you look and the cloud computer sleeps, it stays asleep. Take control wakes it.
- Chats on your own computer are as before: there you use the Browser pane itself.

Tested with a real browser and made-up answers, on a computer and a phone, light and dark. Not tried with the real AI on a real cloud computer yet: that needs the live site and the update on the cloud's PC. Not online yet.

## 2027-01-01: after you decline, a Mate shows what Coder shows (you asked)

- When you said no to a card, a Mate left a small gray line and put your note in a black bubble of your own. Now it leaves the same row as Coder: the app's logo or sign, what it was in bold, "Declined", and your note in quotes under it.
- A command you declined shows the command itself, as in Coder.
- After Allow nothing changed.

Tested in the browser on a computer and a phone, light and dark. Not online yet.

## 2027-01-01: what pops up, the same in Coder and with your Mates (you asked)

- **Small menus** (what ⋯ opens, right click, and the lists to pick a model, a mode, a repository or Cloud and Local): one look, the Mates' round one. Coder's were small and square. A chat's ⋯ in Coder has a small sign before each line, and Delete is last and red.
- **The list over the box for / and @** in Coder looks like the one in a group of Mates, and is as wide as the box.
- **The short black note** ("Deleted", "Saved to Downloads"): one look, round and in the middle, just over the box, with a tick when something is done. There were five looks, some lay over the box or the tabs, and two could show at once.
- **The same words:** Coder's notification says "needs your OK". Leaving something unsaved asks "Leave without saving?". Deleting a page says "The page and its link go away for good."

Fixed on the way:

- ⋯ of the last chats in a long list opened under the edge, with its lines cut off. It opens whole.
- On a phone, the gray behind an @name stood above the word. It lies behind it again.

What a background command printed keeps the see-through box with a thin line, as you chose. Tested in the browser on a computer and a phone. Not online yet.

## 2027-01-01: Schedule and Alerts, what you see and press, checked again (you asked)

Fixed:

- **"Extra high" effort was lost**: a cloud task kept Low without saying so, and an alert refused it. It is kept now.
- **When a save was refused, pressing Enter again closed the window** and lost what you had typed. It stays open.
- **On a phone, searching Coder's tasks** said "Nothing on this day" when the task was on another day. It shows under "On other days".
- **Plain words** when a task has no name ("Give the task a name.") or is too far away ("At most a year from now").
- With no internet, no Mate is blamed by name. A switch that failed says so once. Dates stay in English like the rest of the page. The guide's line on More options is right.

The same in Coder and with your Mates now:

- **How a run went:** "Failed" in red, "Needs your answer", and "Cancelled" when you stopped it. The Mates said "Didn't finish" and "Waiting for you".
- **When something runs, on the card that asks and in the list in a chat:** "every Monday and Thursday at 6:30 PM". Coder's card showed "Custom: 30 18 * * 1,4", a Mate's "at 18:30 (UTC)". Days read "Mon, Jan 4" in both.
- Tested in the browser on a computer and a phone: every field of every form saved, opened again and compared. Not online yet.

## 2027-01-01: connecting and signing in, checked again (you asked)

**"I sign in, it throws me back, and it asks me to sign in again":** these causes were ours, and are fixed. Which one you met can't be told from here, so it still has to be tried with real accounts.

- **Signing in for your Mates could end Coder's sign-in at the same app**, and the other way round. Some services keep one sign-in for a person and an app, and both of ours looked like the same app. Connectors you signed in to before today can still do it until each is signed in to once more.
- **Signing in from www.gofarther.dev came back to gofarther.dev**, where you weren't signed in. GitHub's too.
- **Some sign-ins were asked for in a way that could make them last only an hour or a day** (52 apps).
- **A bad second counted as signed out**: at the service, at its sign-in page, or on your phone's line as it came back from the browser. It is tried again now.

Also fixed:

- An app that says no to your whole account said "Needs sign-in" for ever, though you had signed in. It now says "You're signed in, but it says no to this account. Its plan or its administrator may not allow this."
- Five apps that show their tools before any sign-in read "Connected" after a sign-in you had left half way.
- GitHub says when it didn't connect, and brings you back to Connectors if you began there.
- Opening /plugins/connectors signed out takes you there after you sign in with Google, GitHub, Apple or your company.
- **Not ours to fix:** Ahrefs, ClickUp, EAN-Search, JustCall, Recurly, Sevalla and Whimsical give no lasting sign-in, so they will ask again now and then.
- All 201 addresses in Discover answer as our list says. Tested with pretend services only, with no real account. Not online yet.

## 2027-01-01: the small lines in a chat, the same in Coder and with your Mates (you asked)

You asked for everything that shows after something happened and didn't match, not only the cards. These match now, on the website, computers and phones:

- **The quiet gray lines use the same plain words in both**, also in old chats: "This chat was made shorter. You still see all of it." (was "Conversation compacted"), "New start. Your files, the branch and the memory stay as they are." and "“Run the tests” ended, but it didn't work" (was "Background command … failed with exit code 3"; the code still shows when you point at the line).
- **A warning is a gray line as the others**, with the word Stopped in black. It was orange. The yellow "Needs your input" line is as it was.
- **A step that never ran** and **"Jump to latest"** have one look.
- **On a phone, what the microphone says under the box** no longer fades away behind the tabs.
- **In a group of Mates** the gray lines and the errors start where the words in the bubbles do, an error is red without a bubble, and when your message could not be sent it says that it is back in the box.
- **Not changed, as it is for you to say:** what opens under "Used 3 tools" still has the white boxes and the words Input and Output that you approved on December 30. A drawing with gray boxes and plainer words is ready.
- Tested on the real pages with made-up chats, light and dark. Not online yet.

## 2027-01-01: Schedule and alerts, what really runs, checked again (you asked)

A helper ran every kind of task and alert with a moved clock: months of times, late starts, stops, a No, and the plan used up. 14 faults were found and fixed:

- **One-time tasks on your computer.** One whose time came while you were running it by hand was lost. One you moved while it waited for the plan ran twice. Both are right now.
- **Stopped is Cancelled.** A run of Coder's that you stop or say No to says Cancelled. Before, it could say "Done", "Failed", or "Running now" for three days.
- **A Mate's alert on GitHub** no longer starts itself with the answer it wrote there. When GitHub is signed out or turned off, the alert says so; before, it looked fine and heard nothing.
- **A task on your computer that can't start** tells you once, with the reason and its title.
- **A chat's own timers** follow your time zone when you travel, and read the same on the computer and in the cloud ("every 2 hours").
- **A group** no longer says a Mate needs your OK when that is over.
- After a wait for the plan that you ended yourself, the next wait is said again. An alert says "Review asked for" when a review was only asked for.
- Four of these (one-time tasks run by hand, Cancelled, can't start, and titles in notices on the computer) need the next desktop app. Not live yet.

## 2027-01-01: connectors while they are used, checked again (you asked)

A helper used made-up apps the way Coder and the Mates do: every kind of card, odd answers, slow answers, groups, helpers, tasks. Eight faults were found and fixed:

- **A slow app's answer isn't lost any more.** When an app took over two minutes and the Mate then asked you something, the answer was dropped, and the Mate could do the same thing twice. It now waits for it first, two minutes at most.
- **The card's heading** is the thing's own name. An event could be headed with the first guest's name.
- **A date** is shown exactly as it is sent. April 31 was shown as May 1.
- **A list from an app** is given to the AI once. Many apps gave it twice, which cost double.
- **"Found 47 contacts"** was said when there were 100. It now says "47 contacts and more".
- **Half an emoji** from an app could have made a whole chat stop answering. It is now made harmless, in old chats too.
- In a voice talk, deleting and paying through an app need the button, whatever the app calls its tool. And an app's words are treated the same way however they arrive.
- Tried without the real AI and without a real account. Not live yet.

## 2027-01-01: the cards that are in both and didn't match (you asked)

Every card that both Coder and the Mates have was drawn side by side, on a computer and a phone, and measured. Seven things didn't match:

- **A page's versions** open in the same small window in both. Coder had a list under the page. View, Restore and Compare are all still there.
- **What to know of a connector** ("It isn't one of the connectors Go Farther checked", "Its tools changed") is a gray card like the ones in the chats, with a round "Mark as seen". It was a yellow box.
- **In a group of Mates** an error and the wait for a computer look as in one Mate's own chat.
- **Show on a question you answered a Mate** says "Answered" or "Declined" at the end, as in Coder.
- **What a page may do,** on the card before Coder publishes it, is as big and dark as the rest of its box.
- **Esc on "Restore this version?"** closes the question. It used to close the window under it.
- Nothing was taken away, and what is asked stays the same. Not live yet.

## 2027-01-01: the six Microsoft connectors, looked at a second time (you asked)

A helper used all 90 tools the way the AI does, one step after the other, and held every card against what then happens. 14 faults were found and fixed. The ones that matter most:

- **OneDrive:** a file is never moved or renamed onto another one. It says "already there", and both stay.
- **Calendar:** "move the whole series to Saturday" used to say "Changed" when only the time had changed. It now says no, and why.
- **When Microsoft's answer gets lost,** mails and tasks are said to be "not known". Before, it said "Nothing was changed", which could be wrong.
- **Cards:** they say which sheet of a workbook is meant, and no longer show a thing as taken away when the AI just left it empty. The out of office card of a personal account says that everybody who writes gets the text.
- **Free time** is no longer called "free for everybody" when somebody's calendar can't be seen.
- A mail or a file is found by its name also when the AI writes the quotes or dashes a little differently.
- Tried only with a made-up Microsoft. Six short tries with a real account are still to do. Not live yet.

## 2027-01-01: the "New email" alert and the sign-in codes work with our Outlook (you said yes)

- **New email alert.** It now finds Outlook by itself, as it does Gmail. You can ask for one sender, a subject, or words in the mail. It tells of each new mail once, looks only in the Inbox, and only reads.
- **Sign-in codes.** When a Mate signs in to a site for you and the site emails a code, the app can now find it in Outlook too. Only a mail from that very site counts, and only from the last 10 minutes.
- The permissions are the same as before: the app looks by itself only when Outlook's "Search mail" is on Always allow, and the row "Get sign-in codes from email" still decides about the codes.
- Found on the way and fixed: with other Outlook apps the alert could miss new mail, because Microsoft's long codes all begin the same and were cut too short to tell apart.
- Still not possible: the "Calendar event" alert with our Outlook Calendar. It says so when you try. And with two accounts in one email app, a code is not looked for; you type it in, as before.
- Checked with a made-up Microsoft, not with a real account yet. Not live yet: it is for the test site first.

## 2027-01-01: the card before something is read says what it is (your pick)

- Four cards still showed nothing but Microsoft's long code: reading a mail, getting a file out of a mail, reading an event, and reading a OneNote page. They now show the subject or the title in bold, like the other Microsoft cards.
- The name is checked first. If it is not the right one, Coder or the Mate gets nothing of what is in there, only the real name.
- A mail without a subject says "(no subject)", and an event or a page without a title says "(no title)".
- A Mate doesn't see sign-in codes in mail, so it gives such a subject back with the code hidden ("••••• is your verification code"). That counts as the right name, for reading and for everything else done with a mail. Before, a Mate couldn't even delete such a mail.
- In Mates and Coder, on a computer and a phone. Not live yet.

## 2027-01-01: one Microsoft tool that repeated another is gone (your pick)

- OneDrive had two searches: one for your own files, one for files others shared with you. They are one tool now, "Search OneDrive", that does both. Microsoft 365 has 90 tools (OneDrive 10).
- Nothing it could do is lost. Its card still says "Look for files shared with you in OneDrive?" when it looks there. Excel's search for workbooks already worked this way.
- Looked at and kept, because each does something the other can't or asks for a different yes: adding an event and sending an invite, writing cells and adding rows, saving a text and uploading a file, drafting and sending a mail, OneDrive's search and Excel's (each app is connected on its own).
- In Mates and Coder. Not live yet.

## 2027-01-01: plain words on all the Microsoft cards (your pick)

- All 91 tools of the six Microsoft apps now ask a question a person would ask. "Use “Forward and send mail” in Outlook?" is "Forward this mail in Outlook?"; three mails at once is "Delete 3 mails from Outlook?", with each subject on its own line.
- Days and times are written out: "Fri, Jan 8, 1:00 PM" and "Time zone: Lisbon", not "2027-01-08T13:00" and "Europe/Lisbon".
- A gray line says what happens to others: "Everyone invited gets an update.", "Anyone with the link can change it.", "They go to Deleted Items." Deleting a contact, a task or an Inbox rule says that you can't get it back.
- Excel too: "Filter these rows in Excel?" with "Column C: is “Paid” or “Open”", and cells written row by row.
- Same words for Coder and the Mates, on computers and phones. Only words changed: when it asks and the buttons are the same, and everything that will be sent is still on the card.
- Fixed on the way: with very many mails at once, Coder's card ran out of room because of Microsoft's long codes and showed raw code. All the subjects fit now.

## 2027-01-01: no more long codes on the Microsoft cards (your pick)

- The cards for Outlook, Outlook Calendar, OneNote and Microsoft To Do showed Microsoft's own code for the mail, event, contact, page or task: four to six lines of letters that told you nothing. It is gone wherever the card says the name or the subject. That is 18 cards, not the 12 first counted: the ones for several mails or tasks at once had it too.
- Each of these tools still looks whether the name belongs to the right thing before it does anything, and stops if not.
- A card that has nothing but the code (reading one mail, for example) keeps it for now.
- In Mates and Coder, on a computer and a phone. Not live yet.

## 2027-01-01: the card before a draft is sent shows the whole mail (your pick)

- Before a Mate or Coder sends a draft from Outlook, the card now shows the mail's words, with Cc and Bcc each on their own line. The "Id" line is gone.
- Everything on the card is checked against the real draft before it goes. If the draft was changed in between, it isn't sent.
- Of a long mail (over 1,500 characters) the card may show only the beginning, with "…" at the end.
- On the test branch only, not live.

## 2027-01-01: the new Microsoft apps checked from top to bottom

- **Outlook, Outlook Calendar and Microsoft To Do** were checked against Microsoft's own pages. About thirty faults were found and fixed, each with a test. The ones that mattered most:
  - A draft could be sent with a file the card did not name.
  - A rule could still empty the inbox by moving every mail to Deleted Items.
  - Mail for your own "Trash" or "Archive" folder went to Outlook's.
  - Changing one phone number of a contact threw the others of that kind away.
  - It said a mail "may have been sent" when it was not.
- **Excel**: all 32 tools were checked, for personal and work accounts, on over a thousand workbooks made by different programs. About 35 faults were fixed. The worst left a file that Excel would want to repair. Now:
  - A day is a day, and 00123 stays 00123.
  - A formula with a mistake is explained and not written.
  - Sorting does not tear a table apart.
  - Sheets of 100,000 rows fit.
- All six kinds of charts were opened in LibreOffice and looked at: they come out right.
- **OneDrive**: with a personal account it never found what others shared with you. It does now. Shortcuts to other people's folders open, and can't be moved or deleted by mistake. Word, PowerPoint and Excel files are read whole, or it says what is missing.
- **OneNote**: a long list was cut without a word, and two notebooks with the same name showed each other's sections. Both are right now.
- **Signing in**: right after a new key is made, a part of Microsoft doesn't know it yet, and a sign-in could fail without a reason. It is tried again by itself now, and if it still fails the page says why. One tool that Microsoft turns down no longer signs the whole app out.
- **A Mate** knows why an app's tool isn't there any more (set to Never, the app turned off or signed out) and says it.
- **What you see**: Coder says "Excel is connected.", as a Mate does. Typing "microsoft" finds all six under Yours too. The card asks "Share this file in OneDrive?", not "Share one drive file in OneDrive?". On a phone "2 accounts" no longer touches the line under it.
- Not tried yet: a real account for these, and the real Excel opening the files.

## 2027-01-01: a connector's sign-in says why it did not finish

- Signing in to Excel on the test site came back to "Needs sign-in" without a reason. Our key at Microsoft is right: Microsoft takes it.
- When a connector's sign-in does not finish, the message now ends with a short code, like "Code: AADSTS70000". It says which step failed. It works for every connector, for Coder and Mates.
- A new check button, "check connector keys", asks Microsoft if our two keys are right. It shows no key and signs nobody in.
- **The next try worked:** Excel is connected on the test site with a real Microsoft account. Why the first try failed is not known; nothing in the sign-in itself was changed between the two. If it happens again, the code will say.
- Not tried yet: the other five Microsoft apps with a real account, and using Excel in a chat.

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
