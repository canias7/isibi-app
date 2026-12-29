# Coder against Claude Code, tool by tool

The owner's plan (2026-11-08): go through Coder's tools and environment one at a time. The owner tries each one in
both Coder and Claude Code with the same prompt. Claude (the assistant) compares them against Claude Code's actual
docs, read fresh each time: the [tools reference](https://code.claude.com/docs/en/tools-reference) and the
[cloud docs](https://code.claude.com/docs/en/claude-code-on-the-web).

Each entry: what Claude Code's docs say, what Coder does, the test, the results, and what changed.

Anything found that is not the tool itself goes in its own list, marked as outside the tool, and is fixed only on the owner's word (the owner, 2026-11-08: "Ok do that"). Something the tool's change breaks elsewhere may be fixed with it, said plainly.

---

## 1. read (Claude Code: Read)

**Claude Code's docs:**
- "returns the contents with line numbers";
- "PNG, JPEG, GIF, and WebP files are returned as visual content that Claude can see";
- PDFs: "reads short .pdf files whole. For PDFs longer than 10 pages, it reads in ranges… up to 20 pages at a time";
- notebooks: "all cells with their outputs, including… visualizations";
- "one call returns at most 25,000 tokens" (about 100,000 characters), and "refuses a whole file over 256 KB", so a larger file is read in parts with offset and limit.

**Coder:**
- **The same:** pictures (also BMP and TIFF), the same 10 and 20-page PDF rules, and notebooks with their charts.
- **Different before 2026-11-08:** text came 400 lines at a time, then the answer was cut to 12,000 characters with the middle dropped.
- **Now:** the whole file when it fits (up to about 100,000 characters a call), and a longer file in parts of whole lines, never cut in the middle. Test CD204.

**The test (the same prompt in both):** make long.txt (500 numbered lines), test.png (a red square with TEST) and test.pdf (page 2 only a blue circle). Then, with the reading tool only, give line 250, the picture and both pages.

The right answers: line 250 is 220956, a red square with TEST, and page 2 is a blue circle.

**Results:**

| Run | Line 250 | Picture | PDF page 2 | Reads |
|---|---|---|---|---|
| Coder, GitHub (issue #18) | 220956 ✓ | ✓ | ✓ | 3 (asked for line 245 on) |
| Coder, its real page (recording 9) | 220956 ✓ | ✓ | ✓ | 3 (asked for line 250 on; it fixed a missing font by itself first) |
| Claude Code (the owner's run, session "testing2") | 220956 ✓ (read just that line) | ✓ (and shown in the chat) | ✓ | 3 |

**Changed:** read gives whole files up to about 100,000 characters, like Claude Code's. Live with the next deploy.

**Double-checked against the docs' Read section, word for word** (the owner: "Double check it against claude code docs before going to the next one"):

| Claude Code's docs | Coder now |
|---|---|
| Line numbers | same |
| "at most 25,000 tokens" a call | about 100,000 characters (about 25,000 tokens) |
| Whole file over that: "the first page of the file, with a PARTIAL view notice saying how much of the file it received and how to read more with offset and limit" | the same: `[PARTIAL view: lines 1-926 of 2000 (about 98 KB of 200 KB). Read more with offset 927 and limit 916]`. The limit is worked out so the next part fits exactly. |
| "refuses a whole file over 256 KB" (read a part, or Grep) | the same |
| "an offset or limit read over the token limit": an error | the same |
| `allow_large: true`: the whole file or a long range in one call, "sized against the room left in the session's context window" | the same. Coder (never Grok) works out the room left before the job is summarized; only a safety ceiling under the machine's 8 MB tool answer stays. |
| "Reading an empty file returns a notice that the file exists but its contents are empty" | the same (it showed a blank line 1 before) |
| "an offset past the last line returns a notice giving the file's line count" | the same (it wrongly said "empty file" before) |
| Images refused only over 128 MB, resized | the same (refused over 20 MB before) |
| Notebooks: "more than 256 KB, or more than the token limit, returns an error", how to read part with a command; files up to 100 MB | the same (it cut the text at 40,000 characters and refused files over 20 MB before) |
| Folders and binary files refused | the same |
| PDFs: pages drawn with `pdftoppm`, so Claude sees every page | **the same since the owner's "Yes fix that too":** every page is drawn as a picture (1400 px on its longest side), and its text is kept too. Up to 20 pages a read all reach Grok: they share the read's room, and Coder's machine now passes up to 8 MB for a file tool's answer. |
| Long lines: not in the docs | whole, never cut (since 2026-11-08: Claude Code 2.1.319 gave a 20,000-character line whole; Coder cut every line at 2,000 characters before) |

Tests CD204, CD205 and CD206 (all fail on the earlier code), CD194 and CD196 updated. 215 pass. The machine-image check (`test/read-check.mjs`) passes with it too.

**Second pass over the docs, every page that talks about reading files** (the owner: "Go over the claude code docs again over this tool"). Pages: tools reference (all of it, not only the Read section), errors, environment variables, context window, permissions, common workflows, memory.

Fixed (test CD207, CD208; 217 pass):
- **A pipe or a device** is refused at once, as Claude Code's Read does ("is a pipe or a device"). Coder used to wait on it until the time limit.
- **Viewing one file with a command counts as reading it** (`cat`, `nl`, `bat`, `head`, `tail`, `sed -n 'X,Yp'`, `grep`, `rg` on one file, no pipes or redirects, Claude Code's own list). That file's folder instructions now load, as for read.
- **Folder instruction files** (a subfolder's CODER.md, a path rule) are taken up to 40,000 characters, Claude Code's limit (8,000 before). A longer one gets a note to read the rest, where it used to be cut without a word.
- **After a long job is summarized**, the folder instructions it was shown load again when their files are read, as Claude Code's do ("load again on demand").
- **A password-protected PDF** says so ("is password protected").

**Added on the owner's "Yea add all of that"** (tests CD209, CD210 and CD211, all failing on the earlier code):
- **@-mentioned files go into the message**, like Claude Code's @ ("includes the content of the file in the conversation when it fits the Read tool's token limit"; "a text file larger than 256KB isn't included"):
  - Coder's app reads each one before Coder starts and puts it right after the owner's message, with its folder's instructions.
  - A picture is shown. A folder comes as its listing ("Directory references show file listings, not contents").
  - A file too big for one read is named, not included.
  - A path that isn't a file in the project (a package name like @types/node) is left alone.
  - Each shows in the chat as a step: "Read src/app.js (@-mentioned)".
  - Not in a job from GitHub, where strangers write.
  - Paths like `app/(auth)/page.tsx` and `pages/[id].tsx` work too.
- **After a summary, Coder re-reads up to five files it was working on**, the most recently changed first, like Claude Code:
  - A file over 20,000 characters (about 5,000 tokens) is only named: a "Referenced file".
  - Files the kept steps already show, pictures, and files that are gone are skipped.
  - They go with the summary, and show as steps: "Read a.js (again, after the summary)".
- **Instruction files at the start:** up to 100,000 characters in all (20,000 before). Claude Code loads each CLAUDE.md whole. Past the limit, a file is named with a note to read the rest, never cut without a word.
- Also: a note Coder's app adds (the @-mentioned files, a read's pictures, a reminder) no longer counts as one of the owner's messages when a long chat is summarized.

**Third pass over the docs** (the owner: "go look at the docs again"). Pages: errors (all of it), environment variables, hooks, settings, interactive mode, sub-agents, troubleshooting, how Claude Code works.
- **Confirmed:** by default Claude Code puts an @-mentioned file into the message. Only with `CLAUDE_CODE_DISABLE_FILE_MENTIONS=1` does Claude get "the mentioned paths with a note to read them", which is what Coder did before.
- **Fixed (test CD212):**
  - A path or a pattern with a null byte is refused in Claude Code's words ("cannot contain null bytes (\0). Remove the null byte and try again."). Coder said "no such file" before.
  - A file that isn't a PDF says "is not a valid PDF" (Claude Code: "The PDF file was not valid").
- **The same already:**
  - a picture over 128 MB is refused, with how to make a smaller copy;
  - PDF pages need `pdftoppm` (Coder's machine has it);
  - a password-protected PDF says so;
  - a request is kept under the size limit (Claude Code's 32 MB, Coder's 30 MB);
  - after a few summaries in one job, no more (Claude Code stops "after a few attempts").
- **One more, added on the owner's "Yes do that too"** (test CD213, failing on the earlier code): "A note when a file Claude read earlier changes on disk" (how Claude Code works, "Context Claude Code adds on its own"). The docs say only that one line, so we checked what Claude Code really does:
  - **In my own session:** when one of my commands changed a file I had read, Claude Code added to its result: "[This command modified 1 file you've previously read: … Call Read before editing.]"
  - **The owner's test 1 in Claude Code** (a background command changes notes.txt from apple to banana, then ends): Claude Code woke up by itself when the command ended and was told only that it had finished, nothing about the file. Claude then read the file again on its own.
  - **The owner's test 2** (the background command changes the file, then keeps running, so nothing wakes Claude): at the owner's next message, Claude said it got no note at all. It learned of the change only from the cloud's own "commit your changes" check.
  - **Seen again in my session, the same day:** a command of mine changed a file I had read and ended with an error. Claude Code then sent this note on its own, word for word: "Note: …/docs/tool-by-tool.md changed on disk since you last read it. That's usually deliberate, so take it as the current state rather than reverting it; if the change looks wrong, say so rather than undoing it yourself — otherwise no need to call it out. The changes are not shown here; use Read if you need the current content." So Claude Code's note names the file and does **not** show what changed.
  - **So Coder now does the same:** a command that changed a file Coder had read says so in its result: "[This command changed 1 file you read before: a.js. Read it again before editing.]". A file changed any other way (in the background, or between messages) gets no note, and is never put down to Coder's next command.
  - For each file Coder reads, writes or edits (up to 256 KB; at most 100 a chat), its machine keeps only its time, size and a fingerprint, kept between messages. Coder's own edits are no news, and a file only touched (the same bytes) is no change.
  - (A first version also showed the changed lines for changes made any other way; the owner's tests showed Claude Code doesn't, so that was taken out.)
- **For later (tool 3, edit):**
  - Claude Code's Edit still edits a file that changed since it was read when old_string matches its current content, and "the result notes that the file carries other changes".
  - It refuses a file that isn't valid UTF-8, rather than spoil its bytes.
- **For later (tool 5, bash):**
  - Claude Code's background commands keep running between messages, and Claude Code wakes up when one ends (test 1). Coder stops them when a message ends.
  - After a summary, Claude Code "reminds Claude which ones [background commands] are still running so it doesn't start a duplicate".

**Double-checked, everything at once** (the owner: "double check everything we have with that tool"):
- **Every rule, run for real:** a checklist ran the actual read tool as Coder's machine runs it (as its own user, in a project folder) on 24 cases: line numbers, the PARTIAL view and parts that join up exactly, the 256 KB refusal, a part that doesn't fit, allow_large, empty files, an offset past the end, long lines, pictures (and one over 128 MB), PDFs (short, over 10 pages, 20 at a time, password, not a PDF), notebooks with plots, folders, binary files, pipes, null bytes, paths outside the project, an @-mentioned folder, and a command changing a file. 24 of 24 match.
- **The docs, read again word for word** (tools reference, context window, common workflows, memory). Two new differences, fixed (test CD216):
  - Claude Code "refuses a file whose extension it treats as binary, such as .xlsx, .parquet, .heic, or .zip", and its error suggests "a shell command or script that reads the format". Coder now does the same, with a way to read each kind.
  - "Read only reads files, not directories. Claude lists directory contents with a shell command such as ls": Coder's message now says to list a folder with glob or ls.
- **A gap found:** Claude Code re-reads up to five files "right after compaction", and that includes /compact. Coder did it only after a summary in the middle of a job. Now every summary made between messages (/compact, a long chat summarized, Rewind's summaries) names the files its part worked on, and the next job reads them again, once (tests CD214, CD215).
- **A fresh review of the code** (a separate reviewer, not shown my reasoning) found five real problems, all from read now giving much bigger answers. All fixed (tests CD217, CD218, CD219):
  - **A chat could lose its whole memory:** a job that read a lot went over the saved chat's size cap, and the cap then kept nothing. Now the saved chat keeps each answer to 12,000 characters (Coder reads a file again when it needs it; Grok still gets every read whole while it works), and the cap never drops a job.
  - **A long job's requests could grow without end:** its summaries always kept the newest 8 steps whole, which big reads made too big, and stopped after 3. Now they keep the newest steps only up to 40% of the room, up to 10 times a job. A test job that reads a 100,000-character file 40 times now keeps every request under 670,000 characters (the reviewer measured 5.4 million in a longer job on the earlier code).
  - **A rewind to a chat's very start** could make Coder's next command be blamed for the rewind's changes. Now a chat with no history follows none of the old files.
  - **The chat's record kept every big read whole** (heavy to load). Now each step's output there is kept to 12,000 characters.
  - **Next.js paths like `[...slug].tsx`** were not @-mentionable ("..." looked like going up a folder). Now only a real `..` part is refused.
  - Also: the PARTIAL view's "about X KB of Y KB" now counts bytes on both sides.
- **One more pass over the docs** (the owner: "one more time"): a big picture is shown smaller, and read's answer used to give only the smaller size as if it were the real one. Now it gives the real size, says it is shown smaller, and how to crop for fine detail ("Claude may see a downscaled version of a large screenshot … crop the region you care about … and then read the crop"). Test CD220.
- **The last check, everything fresh** (the owner: "check our coder is up to date with the claude code docs … one more time"): every read passage of the tools reference (to the end of the page this time), the context window, @-mentions, memory, environment variables and errors pages, and Claude Code's changelog (its newest 15 versions, 2.1.305 to 2.1.319, word for word). Read matches everywhere but three places, all fixed (tests CD221, CD222):
  - **A PDF that lies about its page count** (Claude Code 2.1.317: "Fixed a PDF's own metadata being able to make Read and @-mentions under-count its pages"). Tried on Coder: a PDF saying 3 pages but having 12 was read as 3 pages, the other 9 unseen. Now Coder counts the pages themselves (pypdf, on its machine) and reads a mended copy when the counts differ: "liar.pdf has 12 pages (the file says 3, but it has 12)". One whose count is too high, which Coder couldn't open before, is read from a mended copy too. The machine check (test/read-check.mjs) reads the hidden pages in Coder's own image.
  - **Instructions and memory after a summary** ("Project-root CLAUDE.md and unscoped rules | Re-injected from disk", "Auto memory | Re-injected from disk"; Claude Code 2.1.311 fixed "stale MEMORY.md and CLAUDE.md content right after automatic compaction"). Coder kept the copy made when the message started, so after editing CODER.md or its memory it went on seeing the old one. Now they come fresh from disk after a job's summary.
  - **.epub** (Claude Code 2.1.301 had read it as text): refused as binary by its kind, like .zip.
  - The same already: re-reading an unchanged file gives its content (Claude Code 2.1.317 "Removed the Read tool's 'file unchanged since your last Read' stub"); a big nested instruction file loads only its start (2.1.309); PDF pages drawn in the read's own folder (2.1.312's clash can't happen); reads that would refill the room right after a summary (2.1.307: fixed here by the review's fix 2).
  - Different on purpose: Claude Code tells Claude "to always pass absolute paths"; Coder's tools always run in the project, so paths from it work (a whole path inside it works too). Why (the owner asked, 2026-11-08; my first answer, "Claude Code runs on your computer", was wrong, as the owner said: "claude code is local and cloud both"): the docs give no reason ("Claude is instructed to always pass absolute paths"), and Claude Code does it in the cloud as well. What they do say: "When Claude runs `cd` in the main session, the new working directory carries over to later Bash commands", and it works in added directories too. So its current folder moves during a chat, and only a whole path always means the same file. In Coder every command (`bash -c` in the project's folder, in `server.mjs`) and every file tool starts in the project's folder, so `src/app.js` always means one file.
  - **Checked for real** (the owner: "Double check if that information is true"). Claude Code, in this cloud session: a `cd` carried over to the next command, and `Read README.md` (a short path, accepted although the tool says "must be an absolute path") opened `coder/README.md`, then after `cd desktop` `coder/desktop/README.md`. Coder, on its real machine code (the page test set-up): `cd src && pwd` then `pwd` gave `<project>/src` then `<project>`, and `read README.md` after them opened the project's top README; a whole path inside the project reads, `/etc/hostname` and `../outside.txt` are refused. All the docs searched (227 of 228 pages): no reason is given for absolute paths; `CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR=1` ("so every Bash command starts in the project directory") makes Claude Code's commands work as Coder's always do.
  - **Outside read, for tool 5 (bash), to ask the owner then:** in Claude Code a `cd` carries over to later commands (within the project or added directories); in Coder each command starts in the project's folder. **Done on the owner's word** (2026-11-08: "lets do it the claude code way"; tests CD230 to CD235, each failing on the old code). Tried in Claude Code first (this session): a `cd` carried over only when the command succeeded (`cd … && false` didn't move it); Glob and Grep with no path searched the new folder and listed from it; a `cd` in a background command got "Session cwd remains <dir>; directory changes made by the backgrounded command do not apply to subsequent commands." (and a background command with no `cd` got no such note); leaving the working directories got "Shell cwd was reset to <dir>". Coder now does each, and its commands start where the last one left off in the next message too (the Worker keeps the folder with the chat). Grok is told the folder in its context (WHERE YOUR COMMANDS RUN) and in a command's result when it changes, as Claude Code updates Claude's working directory; the file tools' `path` asks for a full path ("Claude is instructed to always pass absolute paths"). `CODER_BASH_MAINTAIN_PROJECT_WORKING_DIR=1` in the chat's environment variables turns it off (Claude Code's `CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR`, under Coder's name). Not tested in Claude Code (its own safety check stops deleting the folder it is in): a folder deleted under the commands; Coder goes back to the project's folder and says "Shell cwd was reset to". Outside bash, fixed with it as the same lines changed: grep and glob given another repository of the chat by a short path searched the project's own folder (checked on the old code).
  - For later (tool 2, write): Claude Code won't let Claude overwrite a notebook or a file it read only partly (a PARTIAL view, or a big instruction file it saw only the start of, 2.1.312) without reading it all.
- **Checked again before merging** (the owner: "double check again against claude code docs before merging"):
  - **Claude Code's changelog further back** (2.1.260 to 2.1.304, word for word). Coder already matched nearly all its read changes; three more, fixed (test CD224):
    - **UTF-16 text files with a byte-order mark** (2.1.299: "Fixed Read garbling UTF-16LE files with a byte-order mark"): Coder refused them as binary. Read opens them now (edit still refuses them, for tool 3).
    - **CMYK JPEG pictures** (2.1.269: "Fixed CMYK JPEG images failing to attach"): now made sRGB, which Grok can open.
    - **`file_path` for `path`** (2.1.292: Read "ignore[s] a few stray parameters instead of failing the call"): Claude Code's own name is taken.
  - **The instruction files' HTML comments** (memory docs: "Block-level HTML comments … in CLAUDE.md files are stripped before the content is injected into Claude's context … When you open a CLAUDE.md file directly with the Read tool, comments remain visible"): now left out as they load, and read still shows them (test CD223).
  - **A second fresh review** of the newest code found nine real problems, all fixed (tests CD225, CD226):
    - a long chat's job summarized almost every round and still grew (what a summary leaves is now sized with the chat before the job);
    - **security:** the fresh reload of instructions after a summary made the machine's admin read the repo's folders while Coder's commands could still run (now only the memory file and the top-level CODER.md or AGENTS.md, with no folder on the way);
    - **security:** reading a PDF started Python in the project's folder, so a repo's `pypdf.py` would have run (now isolated, and no program a read runs starts there);
    - re-reads after a summary drew pictures and PDFs only to drop them; pictures counted when sizing the steps kept; the crop hint pointed at `/tmp`, which read refused (now a scratch folder, `/tmp/coder-scratch`, that read can open); a WebP's real size wasn't said; a deleted memory file broke the reload; a rewind point could be lost when a saved chat had to be cut down.
  - **For later, offered to the owner:** Claude Code saves pictures you paste where Claude can open them as files (2.1.275); its @ file list ranks a file-name match above a folder-name match (2.1.280). Done (below).
  - **For later (instruction files):** Claude Code warns when an instruction file is too long, and a CLAUDE.md can import others with `@path`.
- **The three the owner asked for** (2026-11-08: "Fix those 3"; tests CD227 to CD229, each failing on the old code; checked on the real page with screenshots):
  - **The picture a read opened shows in the chat**, under its step, as in Claude Code (seen side by side, below). Read's answer carries a small copy (a JPEG at most 320 on its longest side), kept with the chat's record; Grok never gets the small copy.
  - **The owner's pictures are saved as files** (2.1.275: "Improved pasted and attached images: they are now saved where Claude can open them as files without a permission prompt"): in the project's `.coder-pictures` folder, never saved to the branch, named by when they were sent, the newest 50 kept. A note added to the owner's message tells Coder where. Not in a job from GitHub.
  - **The @ list ranks file-name matches first** (2.1.280: "a file whose name contains the query now ranks above one that only matches across its folder names"): a name that starts with what was typed, then one that has it, then a match in a folder only; shorter paths first within each.
- **A correction:** I said Claude Code sent its separate "changed on disk" note probably because my command failed. It did it again after a command that worked, for a file outside the git repository. So that note seems to be for changes its in-command check doesn't catch. Either way it names the file and doesn't show the changes, as Coder's does.

**Everything on read, live in the browser, then side by side with Claude Code** (2026-11-08; the owner: "yea we need to test everything in the browser bro , pls , remember that", then "ok" to merge, deploy and run it; deploy 65; recording 11, a new chat on canias7/testingforclaude, eleven messages; the files made by one script, `maketest.py`, the same on both sides; Claude Code's side run in this session by a helper, Claude Code 2.1.319):

| What | Coder, live | Claude Code |
|---|---|---|
| A file over 256 KB | "error: big.txt is 293 KB, over the 256 KB a whole read takes: …" | "File content (293KB) exceeds maximum allowed size (256KB). …" |
| A 127 KB file, whole | lines 1-1111 of 1561, the PARTIAL note ending "Do not answer from this part alone if the answer may be further in the file." | lines 1-657 of 1562 (50,521 tokens, cap 25,000), its note ending the same way |
| allow_large | the whole file | the whole file |
| A 5,000-character line | cut at 2,000, with "…" | whole. A 20,000-character line came back whole too; a 60,000-character line, over one read by itself, was left for its own read ("showing lines 1-1 of 4 total … Call Read with offset=2 limit=1"). **Different.** |
| UTF-16 | read | read |
| The folder | "error: /data/work/… is a folder, not a file: …" (its full path: live now) | "EISDIR: illegal operation on a directory, read '/home/user/cc-test2'" |
| .zip, .xlsx, .bin | refused, with a command for each kind | refused: "This tool cannot read binary files. …" |
| A named pipe | refused at once: "is a pipe or a device, not a file; it cannot be read" | waited about 8 hours, until something wrote to the pipe, then "the file exists but the contents are empty". **Coder better.** |
| /etc/hostname | refused: outside the project (on purpose) | read (this session's permissions allow it) |
| A null byte in the path | "the path cannot contain null bytes (\0). Remove the null byte and try again." | not tried for real (the helper's call sent the six characters `\u0000`) |
| Pictures: PNG, CMYK JPEG, WebP | all seen; a big one shown at 1600 px, with its real size and a crop hint | all seen; a big one shown at 2000 px: "[Image: original 6000x4000, displayed at 2000x1333. Multiply coordinates by 3.00 to map to original image.]" **Different.** |
| A 137 MB picture | refused (over 128 MB), with how to make a smaller copy | a BMP is refused as binary (its Read shows PNG, JPEG, GIF and WebP) |
| The owner's picture | saved to `.coder-pictures`, opened again from there, shown under its step | (saved since 2.1.275; not tried here) |
| PDFs: 25 pages with no range, 1-25, 21-25, a fake one | the same rules, the same meaning | the same |
| A password-protected PDF | "is password protected; it cannot be read without its password" | "PDF file read: … (828 bytes)", nothing shown. **Coder better.** |
| A PDF that says 3 pages but has 12 | "has 12 pages (the file says 3, but it has 12)"; pages 10-12 shown | "PDF has 3 pages"; pages 10-12 refused. **Coder better.** |
| A notebook with a chart | cells, output, the chart | the same |
| "@cart" in the box | src/cart.js, docs/cart-guide.md, src/discart.js, cart/index.js | (2.1.280's rule; not typed here) |
| @ a folder, a file over 256 KB, a picture | the listing; named, not included; the picture | (as in its docs) |
| `cat notes.txt`, then `sed` changes it | "exit code 0", "(no output)": **no note** | "[This command modified 1 file you've previously read: notes.txt. Call Read before editing.]", then a second note with the new lines: "Note: /home/user/cc-test2/notes.txt changed on disk since you last read it. … Here are the relevant changes (shown with line numbers): 1 apple 2 kiwi 3 cherry". **Different.** |
| A job summarized in the middle | "Compacted: the earlier steps of this job are now a summary for Coder …"; CODER.md read again whole, part3, part2 and part1 named (over 20,000 characters); the new CODER.md line followed ("PINEAPPLE") | not run here (it needs a session filled to its limit); its docs say the same |
| How lines are counted; "up to 2000 lines" | 1561; no line limit | 1562 (the end counts); its tool description's "Reads up to 2000 lines by default" was not applied (3,000 lines came back) |

- **Differences found, all four fixed on the owner's word** ("Yea fix those 4"; tests CD238, CD239, CD240, CD213, CD220, CD226 and CD193, each failing on the old code; 249 pass, and the 24 real read checks):
  1. **A command that shows one file counts as reading it for the changed note too** (Claude Code: yes). Coder counts it for folder instructions and for what is read again after a summary, but takes no fingerprint of the file, so a later change goes unseen.
  2. **No cutting of long lines** (Claude Code: none, up to what one read takes). Coder cuts every line at 2,000 characters, so the rest of a long line (minified code, a long paragraph) is never seen.
  3. **A second note with the changed lines**, as Claude Code sent right after the command. Coder's first version of the changed note showed them; it was taken out after the owner's two tests (a command in the background, a change between messages), where Claude Code sent nothing. For a command's own changes, it does send them.
  4. **Big pictures shown at 2000 px** with Claude Code's line about mapping coordinates (now 1600 px and a crop hint). Costs a bit more Grok per picture.
  - **How:** (1) a one-file view command now takes the file's fingerprint too (`seen`, a tool only Coder's app uses), so the next command that changes it gets "[This command changed 1 file you read before: notes.txt. Read it again before editing.]". (2) `rowOf` gives each line whole; a line over one read by itself stops a whole read before it ("Read more with offset 2 and limit 1"), and a read starting at it fails with "line 2 of huge.txt is 146 KB by itself, more than one read takes (about 100,000 characters): set allow_large to read it whole, or show a part of it with bash, e.g. sed -n 2p 'huge.txt' | cut -c1-50000". (3) Next to each followed file, each line's own 8-character fingerprint (never its text); after a command changes the file, Grok gets, after that round's results, "Note: notes.txt changed on disk since you last read it. That's usually deliberate, so take it as the current state rather than reverting it; if the change looks wrong, say so rather than undoing it yourself, otherwise no need to call it out. Here are the relevant changes (shown with line numbers):" and the lines, 8 either side of the change, or "The changes are not shown here; read it again if you need the current content." past 8,000 characters. The chat doesn't show it (Claude Code's is a system note). (4) `PIC_SIDES` starts at 2000, and the note says "made smaller (2000×1333; multiply coordinates by 3.00 to map them to the real picture)", keeping the crop hint.
  - **Live, in the browser** (deploy 66; recording 12, seven messages in the last test chat on canias7/testingforclaude, since the account was at Coder's limit of 50 chats; then 40 old test chats removed on the owner's word, "you can delete old chats bro"):
    1. Long lines: a 5,000-character line and a 20,000-character line came back whole (last words w1018 and w3518, the same as Claude Code's); a 150,000-character line: "[PARTIAL view: lines 1-1 of 3 (about 1 KB of 146 KB). Read more with offset 2 and limit 1. …]", then "error: line 2 of hugeline.txt is 146 KB by itself, more than one read takes (about 100,000 characters): set allow_large to read it whole, or show a part of it with bash, e.g. sed -n 2p 'hugeline.txt' | cut -c1-50000".
    2. `cat notes.txt`, then `sed`: "[This command changed 1 file you read before: notes.txt. Read it again before editing.]", and Grok quoted the second note word for word: "Note: notes.txt changed on disk since you last read it. … Here are the relevant changes (shown with line numbers):" then 1 apple, 2 kiwi, 3 cherry (Claude Code's: the same lines).
    3. big.png: "made smaller (2000×1333; multiply coordinates by 3.00 to map them to the real picture)" (Claude Code: "displayed at 2000x1333. Multiply coordinates by 3.00"); GIF, BMP and TIFF all seen (Claude Code reads the GIF, and refuses BMP and TIFF as binary).
    4. and 5. `/tmp`: a file made in one message was still there in the next ("kept from message 4").
    6. A link in the scratch folder to /etc/hostname: "error: that path leads outside the project" (Claude Code read it: this session may read outside its project; different on purpose).
    7. @line20k.txt: the 20,000-character line came in the message whole ("Line 2 is 20000 characters long, and its last word is w3518").
- **Found while checking write, read itself** (2026-11-08): Claude Code's Read says when a file is not valid UTF-8, after its lines: "[This file is not valid UTF-8: it uses a legacy encoding such as Windows-1252, Shift-JIS or GBK, or it is binary. Its undecodable bytes show above as U+FFFD. Edit and Write will refuse it: change it with a shell command that keeps its encoding, or ask the user whether to convert it to UTF-8.]". Coder's read showed the � with no word of why, and its write then saved the � over the real letters. **Added** (the owner: "Yea fix that"): the same note (`NOT_UTF8_NOTE`), after the lines and after a PARTIAL view's note, never for UTF-8 or UTF-16 files. It says what Coder's edit and write would do today (save the �, so don't use them on it); whether they refuse such a file, as Claude Code's do, is for tools 2 and 3. Test CD241 (fails on the old code); 250 pass.
- **A missing file** (checked side by side, 2026-11-08): Claude Code's Read says "File does not exist. Note: your current working directory is /home/user/cc-test4."; Coder's said only "error: no such file: missing.txt". **Fixed** (the owner: "Ok do those fixes too"): "error: no such file: missing.txt. Note: your current working directory is /data/work/…." (`missingFile`), the folder a short path counts from, so a path given from the wrong folder is seen as such. The @ check still leaves a path that is not a file alone (a package name like @types/node). Test CD242 and CD235's checks (fail on the old code); 251 pass.
- **Both live** (the owner: "merge and deploy and test whats missing on the read tool"; deploy 67; recording 13, a new chat on canias7/testingforclaude): `printf 'caf\xe9 au lait\n' > old.txt`, then read: "1 caf� au lait" and the note, "[This file is not valid UTF-8: it uses an old encoding such as Windows-1252, Shift-JIS or GBK, or it is binary. …]"; and missing.txt: "error: no such file: missing.txt. Note: your current working directory is /data/work/testingforclaude-o29kv4r4." **A file in a chat's second repository, live too** (recording 14; the owner switched Coder's GitHub app to all repositories): a new chat on canias7/testingforclaude with canias7/isibi-app added before the first message ("+ Repository"); asked for that repository's README.md, Coder tried /data/work/testingforclaude-2gj1uycr-x1/README.md ("no such file": isibi-app has none at its top), searched that repository with glob and read /data/work/testingforclaude-2gj1uycr-x1/coder/README.md, first line "# Coder" (right). Claude Code reads another repository's files by full path the same way.
- **Also checked side by side, the same in both:** a file name with spaces and accents, an SVG (read as text), and a link that stays inside the project (followed). **For tool 3 (edit):** a file with Windows line endings: Coder's read shows the hidden carriage return at each line's end, Claude Code's looks clean; it has to change together with edit, or Coder's edits of such files would stop matching. **Not comparable here:** a file with no read permission (this Claude Code session runs as the machine's admin); Coder says "EACCES: permission denied".
- **Small, seen in the recording, fixed on the owner's word** ("Do this pls"; tests CD246 and CD247, each failing on the old code; 256 pass): the step for the null-byte path read "Read notes.txt" (the null can't be seen): a step's name now writes such characters out (`visibleChars`: "Read notes\\0.txt"; a line break "\\n", others "\\x01"). A notebook's chart and a PDF's pages were not shown under their step, as a picture file is: now the first four (`STEP_THUMBS`) are, small, as the chat shows a picture's; Grok still gets every page whole.
- **Outside read (for tool 5, bash), fixed on the owner's word** ("Fix that too"): Coder's commands got an empty `/tmp` with each message (each job's sandbox mounted a fresh one), so a file made there was gone by the next message; Claude Code keeps `/tmp` for the session. The 137 MB picture was made and read in one message for that reason. Now `/tmp` is the sandbox's own layer's, on the chat's kept disk, kept from one message to the next (and while the machine sleeps); a new Coder version starts it fresh, with the rest of that layer. CD147 tries it in a real sandbox (a file in `/tmp` is there in the next job's sandbox, gone with a new version; `/tmp` is not a tmpfs, mode 1777); CD148 checks the start script. Both fail on the old one.

**Which of the fixes above are read, and which are not** (the owner asked, 2026-11-08: "But is this part of that tool?"):
- **Read itself:** whole files and the PARTIAL view, the 256 KB and allow_large rules, empty files and offsets, long lines, pictures (sizes, the real size and crop hint, CMYK, the 128 MB limit), PDFs (every page a picture, password, not a PDF, the page count a file states, a repo's `pypdf.py` never run), notebooks, folders, binary kinds, pipes, null bytes, UTF-16 text, `file_path`, @-mentions (the file in the message), the re-read of files after a summary, and the note when a command changes a file Coder read.
- **Outside read, broken by read's bigger answers, so fixed with it:** the saved chat losing its memory and the size cap; long jobs' summaries (how much they keep, how often they run, pictures counted); the chat's record holding whole reads; re-reads of pictures after a summary.
- **Outside read, fixed while there (found in the same code), before this rule:** comments in CODER.md left out; the instruction files at the start (100,000 characters) and the fresh reload after a summary (and its security fix); a deleted memory file; a lost rewind point; .coder rules' "read the rest from line N".

Different on purpose: Claude Code's permission rules (`Read(...)` deny rules, a prompt for files outside the working folder, network paths) and its `CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS` setting. Coder has no permission prompts or settings. It reads only inside the chat's repositories (its extra ones too), plus its own memory file.


**Differences seen side by side:**
- **Claude Code shows the picture it opened in the chat.** Coder showed the step ("Read test.png") but not the picture. Fixed (the owner: "Fix those 3"): the picture shows under the step.
- **Saving:** Claude Code left the files uncommitted until its stop hook asked, then committed and pushed. Coder commits and pushes every job by itself. Same end result.

**The five-message comparison, Coder's side, live** (2026-11-08, after "Ok merge and deploy"; recording 10, a new chat on canias7/testingforclaude; Claude Code's side: the owner's screenshots, to come):
1. mid.txt whole: lines 1-926 of 2000 and "[PARTIAL view: lines 1-926 of 2000 (about 91 KB of 198 KB). Read more with offset 927 and limit 918]"; empty.txt: "empty.txt exists, but it is empty."; from line 5000: "mid.txt has 2000 lines: offset 5000 is past its end."; the folder: "error:  is a folder, not a file: list what is in it with glob, or a command such as ls". **A bug, in read:** the folder's name is missing for `.` (`rel` is empty there; it was before the folder change too). **Fixed** (the owner: "ur suggestion yes"): Claude Code's Read, tried in this session, answers a folder with "EISDIR: illegal operation on a directory, read '/home/user'" (for `.`) and "… read '/home/user/isibi-app/coder/src'", naming it by its full path; the docs: "Read only reads files, not directories. Claude lists directory contents with a shell command such as `ls`." Coder now names every folder by its full path (`folderError` in `coder-tools.mjs`) and keeps its hint ("list what is in it with glob, or a command such as ls"). Test CD237.
2. @notes.txt: "Line 2 is banana. Yes — its text was already in your message"; the chat shows "Read notes.txt (@-mentioned)".
3. sed: "exit code 0", "(no output)", "[This command changed 1 file you read before: notes.txt. Read it again before editing.]".
4. /compact: "Compacted: the conversation so far is now a summary for Coder. The chat still shows it all."
5. Read again after the summary: notes.txt and empty.txt shown, mid.txt only named (over 20,000 characters); notes.txt now apple, mango, cherry.
- **Claude Code's side, run in this session** (the owner: "u can do it here, u are claude code"; the same files, in /home/user/cc-test):
  1. mid.txt whole: lines 1-218, then "[Truncated: PARTIAL view — /home/user/cc-test/mid.txt: showing lines 1-218 of 2001 total (195008 tokens, cap 25000). Call Read with offset=219 limit=218 for the next page, or Grep to find a specific section. Even with allow_large, this is more than fits in the context you have left this turn (other large reads in the same turn share that room). Do NOT answer from this page alone if the answer may be further in the file.]". Its cap is 25,000 tokens, and this file is about one token a character (the runs of y), so 218 lines; Coder's cap is 100,000 characters (about 25,000 tokens of ordinary text), so 926 lines. It counts 2001 lines (the end after the last line break counts as a line; `wc -l` says 2000, as Coder does).
  2. empty.txt: "Warning: the file exists but the contents are empty."; from line 5000: "Warning: the file exists but is shorter than the provided offset (5000). The file has 2001 lines."; the folder `.` (after the `cd` into cc-test): "EISDIR: illegal operation on a directory, read '/home/user/cc-test'".
  3. sed: the whole result was "[This command modified 1 file you've previously read: notes.txt. Call Read before editing.]" (Coder: "exit code 0", "(no output)", then "[This command changed 1 file you read before: notes.txt. Read it again before editing.]").
  - Messages 2, 4 and 5, typed by the owner in this session (the owner: "lets do . 2,4,5"):
    - Message 2, @/home/user/cc-test/notes.txt: the file came before the owner's words, as a Read call ("Called the Read tool with the following input: {"file_path":"/home/user/cc-test/notes.txt"}") with its numbered lines (1 apple, 2 mango, 3 cherry, and an empty 4). Answered with no tools: line 2 is mango, and it came inside the message. (Coder: the same, but after the owner's words, as a note from Coder's app, by the short path.)
    - Message 4, /compact: "Compacted" is all that reached the model.
    - Message 5, right after the summary, with no tools: notes.txt and empty.txt read again, as Read calls by full path (empty.txt with "Warning: the file exists but the contents are empty."); docs/tool-by-tool.md, docs/owner-notes.md and coder/container/coder-tools.mjs only named ("… was read before the last conversation was summarized, but the contents are too large to include. Use Read tool if you need to access it."); mid.txt not named at all. notes.txt: apple, mango, cherry.
  - **Why mid.txt was left out** (the owner: "ok go look at the docs pls"). The docs (context window, "What survives compaction"): "Right after compaction, Claude Code re-reads up to five of the files Claude has read or edited in the session, choosing the ones modified most recently. A file over 5,000 tokens comes back as a path reference without its content, shown as `Referenced file` instead of `Read`." By when each was last changed: tool-by-tool.md 10:34:09, owner-notes.md 10:34:04, coder-tools.mjs 10:33:11, notes.txt 10:28:02, empty.txt 10:27:40.884, then mid.txt 10:27:40.880, the sixth, 4 thousandths of a second older than empty.txt. Two test files a Python command changed at 10:32:56 were not counted: changed by a command, not read or edited. Coder's rule is the same (`rereadFiles` in `coder-agent.mjs`: up to five, `REREAD_FILES`; the most recently changed first; over 20,000 characters, about 5,000 tokens, only named, as a "Referenced file"; a command that only shows one file counts as reading it, as Claude Code's tools reference says). Coder's chat had read only the three test files, so all three came back and mid.txt was only named. **Nothing to change.**
  - **Outside read, noted for later:** CLAUDE.md came back whole after the summary (the docs: "Project-root CLAUDE.md and unscoped rules: Re-injected from disk"; Coder sends its instruction files with every round, so they stay); the words /compact shows ("Compacted"; Coder's line is longer).
  - **Against the docs** (the owner: "look up in the docs"): "By default one call returns at most 25,000 tokens … and refuses a whole file over 256 KB" (Coder: 100,000 characters, as it cannot count Grok's tokens first; the same 256 KB); "the first page of the file, with a `PARTIAL view` notice saying how much of the file it received and how to read more with `offset` and `limit`" (Coder's says that); Grep is named for the errors over 256 KB or a part over the limit (Coder's say "search it with grep"); "Reading an empty file returns a notice that the file exists but its contents are empty, and an `offset` past the last line returns a notice giving the file's line count" (Coder's do). How lines are counted, the "Warning:" wording and the extra sentences of the real note are not in the docs.
  - **Added** (the owner: "ok yes"): the PARTIAL note ends with "Do not answer from this part alone if the answer may be further in the file." (`PARTIAL_HINT`), as Claude Code's real note does ("Do NOT answer from this page alone if the answer may be further in the file"). CD204 checks it.
- **Outside read, seen in the recording (2:07), done on the owner's word** ("do it like this"): the line over a group of steps said "5 steps" and "a command failed" when the failed step was a read. Claude Code's docs and changelog name each kind in a collapsed group ("Ran 3 shell commands", "Read N files", "Searched for", "Listed N directories"; "a call that did not run" must not read as if it ran) but never show a failure's words. Now the line names each kind in the order they came ("Ran 1 command, read 4 files"; `groupWords` in `public/coder.js`) and what failed by its kind ("a read failed", "2 edits failed", "2 steps failed" for mixed kinds). Test CD236.

### Full pass, 2026-12-22: read at every parameter and limit

Tested by `coder/test/files-ai-live.mjs` with a scripted model (no AI call; scenarios in `files-rwe-scenarios.mjs`), through Coder's
real local runner, on Linux (also `npm test`), a real Mac and real Windows: 464 of 464 checks on Linux, 470 of 470 on the Mac (run 51079435583), 478 of 478 on
Windows (run 51069622551); grep's, glob's and notebook_edit's are among them.
Compared with Claude Code's tools reference ("Read tool behavior", "Large files", "Non-UTF-8 files"), permissions, permission modes, hooks and
changelog pages, and side by side with Claude Code 2.1.355's own Read. **Fixed** means it failed before this pass.

| Parameter or limit | Expected | Result |
|---|---|---|
| `offset`, `limit` in range; the last line; past the end | those lines, their numbers, how to go on; past the end is said, not an error | pass |
| `offset` 0 or below, `limit` 0; text numbers ("5") | the whole file; taken as numbers | pass |
| `offset` "abc", 1.5; `limit` {}; `allow_large` "maybe"; an unknown input; no `path` or a number for it | "InputValidationError: Read failed due to the following issue: …" | **fixed** (the first four read the whole file, an unknown input was dropped) |
| No limit on 2,500 lines | 2,000 lines, then a PARTIAL view note | pass |
| 256 KB exactly; one byte over; with a range; with `allow_large` | its first part; refused with the ways to go on; read; all of it | pass |
| About 100,000 characters (25,000 tokens) a call; a longer range | whole lines only; refused, nothing cut | pass |
| A line of 90,000 characters; of 120,000 | whole; refused by itself, whole with `allow_large` | pass |
| The person's own size (`CODER_FILE_READ_MAX_OUTPUT_TOKENS`, or its `CLAUDE_CODE_` name) | holds for a whole read, a range and a part of a very big file | **fixed** for files over 20 MB |
| A file over 20 MB: a range; `offset` alone; its last line | the same line numbers as any file; 2,000 lines; right | **fixed** (a lone CR and U+2028 counted as lines; `offset` alone was an error) |
| UTF-8 with a mark, UTF-16LE with one, CRLF, emoji | the text | pass |
| UTF-16LE with no mark | its words, with the note that edit and write refuse it | **fixed** (shown with a NUL between letters) |
| UTF-16LE with an odd number of bytes | the text, and a note on the last byte | **fixed** (nothing said) |
| UTF-16BE, Windows-1252, NUL bytes | shown with a note | pass (the note's words brought up to date) |
| PNG, a tiny one, a broken one; .zip, .xlsx | the picture; enlarged; refused; refused by kind | pass |
| PDF: 2 pages, 25 with no `pages`, "3", "24-25", 20 pages, 21, past the end, "1,3", "0", "5-3", broken | text of each page; refused in words where it can't | pass |
| Notebook: cells and outputs; behind a byte-order mark; an error whose traceback is plain text; an unknown output | all cells; the same; shown; named | **fixed** (the last three: raw JSON, lost, silent) |
| Notebook over 256 KB of cells | refused with how to read some: `offset` is the first cell, `limit` how many; then not editable, as not read whole | **fixed** (only a `jq` command was named) |
| Empty file, blank lines, the same file twice | said; numbered; the content again | pass |
| A folder, a missing file, `a.txt/b.txt`, a missing `app.js` beside `app.ts` | plain words; "Did you mean app.ts?" | **fixed** (the suggestion; only edit had it) |
| Links, a broken link, a pipe, /dev/zero, NUL, CON, a Windows pipe | followed inside; refused at once | pass |
| Odd names, `~`, null bytes, 4,096 characters, 300-letter names, `\\?\` and `/c/…` paths | opened, or refused in plain words | pass |
| On Windows, `file.txt::$DATA` or `file.txt:x` (a hidden stream) | refused: it is another name for a file that a deny rule or the protected list would not know | **fixed** |

---

## 2. write (Claude Code: Write)

**Claude Code's docs** (tools reference, "Write tool behavior"; errors):
- "creates a new file or overwrites an existing one with the full content provided. It doesn't append or merge."
- Reading first: older models always; "Newer models can overwrite a file they never read this session"; but "Jupyter notebooks, and files Claude has read only partially with a `PARTIAL view` notice, require the read on every model." Not for new files. "Viewing the file with Bash also satisfies this requirement."
- Files that are not valid UTF-8: the docs say Write may replace one "unless the new content contains U+FFFD".
- Links: "Refusing to write <path>: it is a symbolic link. Write to the link's target path instead".

**Tried side by side, for real** (the owner: "Compare it to claude code write ones and make sure they need fixing pls"; Claude Code 2.1.319's own Write, run by a helper in this session; Coder's write tool run as its machine runs it, on the same files):

| Case | Claude Code | Coder before |
|---|---|---|
| A new file | written: "File created successfully at: /home/user/cc-test3/newfile.txt" | written |
| A plain file not read | written: "The file /home/user/cc-test3/plain.txt has been updated successfully." | written |
| A file read only partly (a PARTIAL view) | refused: "File has not been read yet. Read it first before writing to it." | **written: the 389 lines it never saw were lost** |
| A notebook not read | refused, the same words | **written** |
| A file in an old encoding (Windows-1252) | refused, even with the right text: "File is not valid UTF-8: … These tools write UTF-8 (or UTF-16LE behind its byte-order mark) and never convert a file's encoding on their own, so nothing was written. … To replace the whole file with new UTF-8 text anyway, delete it first, then Write it." (stricter than its docs) | **written: "�" saved over the real "é"** |
| A UTF-16 file | kept UTF-16 (its byte-order mark, two bytes a letter) | **made UTF-8** |
| A path that is a link | refused: "Refusing to write /home/user/cc-test3/link.txt: it is a symbolic link. Write to the link's target path instead: /home/user/cc-test3/target.txt." | **written through: target.txt changed** |
| A file inside a linked folder | written | written |

**Fixed** (the owner: "just use the same GitHub account … " then on with write; tests CD243, CD244 and CD245, each failing on the old code; 254 pass, and the 24 real read checks):
- A file read only partly, or a notebook not read in this chat: "error: big.txt has not been read yet. Read it first before writing to it: you read only part of it (a PARTIAL view), and replacing it would lose the rest. Read the rest of it first." (`WRITE_NOT_READ`). Read marks a PARTIAL view in the chat's record of files (`markPartial`); any later read, a write or an edit clears it. A notebook's read now counts as reading it (it did not before: the test found that).
- Not valid UTF-8: refused, nothing written, with Claude Code's ways out (a command that keeps the encoding, asking the owner, or deleting the file first).
- UTF-16 (either byte order): kept, with its byte-order mark.
- A path that is a link: "error: Refusing to write link.txt: it is a symbolic link. Write to the link's target path instead: target.txt."
- Read's note on old encodings now says "Write refuses it, and edit would save the � …" (edit is tool 3).
- **Not changed, offered:** the words after a write ("wrote a.txt (2 lines)"; Claude Code: "File created successfully at: …" / "The file … has been updated successfully.").
- **Kept, on purpose:** at most about 90,000 characters a call (how much Grok sends in one answer); the docs give no limit.

**Second pass, the whole tool** (the owner: "first of all, we gotta go look on Claude Code's write tool and see what it does and see what ours does … after we copy or use what they do, then we can actually start testing it"). The cases the first pass didn't cover, each tried with Claude Code 2.1.319's own Write (in /home/user/cc-test5; the part-read cases by a helper, with its own read record), then with Coder's:

| Case | Claude Code | Coder before |
|---|---|---|
| Read, then changed by a command | refused: "File has been modified since read, either by the user or by a linter. Read it again before attempting to write it." | **written over the change** |
| Read, then changed in the background (20 seconds later) | refused, the same words | **written** |
| Written by it, then changed by a command | refused, the same words | **written** |
| The same, once the "changed on disk" note had shown the change | written | written |
| Read again after the change | written | written |
| Only its time changed (`touch -m`), the same bytes | written | written |
| Read only partly, then `cat` of it (141 KB, its output cut) | refused: "File has not been read yet. Read it first before writing to it." | **written: `cat` counted as reading it all** |
| Read only partly, then `head -5` of it | refused, the same words | **written** |
| New file in folders that don't exist | "File created successfully at: /home/user/cc-test5/new/sub/x.txt (file state is current in your context — no need to Read it back)" | written, "wrote new/sub/x.txt (2 lines)" (one line) |
| An existing file | "The file /home/user/cc-test5/run.sh has been updated successfully. (file state is current in your context — no need to Read it back)" | "wrote run.sh (3 lines)" |
| Empty content | the file emptied; "… has been updated successfully. …" | emptied; "(1 lines)" |
| A UTF-8 file with a byte-order mark | kept: `357 273 277 n e w \n` | **dropped** |
| A folder | "/home/user/cc-test5/afolder is a directory, not a file. To create a file inside it, include the file name in file_path." | "EISDIR: illegal operation on a directory, open '…'" |
| A script's mode (755) | kept | kept |
| A CRLF file, given LF | written as given (`x \n y \n`) | written as given |

**Copied** (tests CD249, CD250 and CD251, each failing on the old code; 260 pass, and the 24 real read checks):
- Changed since read: "error: a.txt has been modified since read, either by a command or by something running in the background. Read it again before attempting to write it." (`WRITE_CHANGED`; Claude Code's "by the user or by a linter" told as what can change a file on Coder's machine). A file's record (its time, size and fingerprint) is compared; only its time changing is no change. Reading it again, or the note after that round that shows Grok the change, clears it; a file a command changed is marked as changed and not yet seen (`stale`) until then, so a write in the same answer as the command is refused, as Claude Code refuses it (found live, deploy 70, message 4; CD260).
- A part-read file stays part-read after a command shows it (`toolSeen` keeps the mark).
- A UTF-8 byte-order mark is kept, never doubled.
- A folder: "error: /…/afolder is a directory, not a file. To create a file inside it, include the file name in path."
- The words: "File created successfully at: x.txt" / "The file x.txt has been updated successfully.", each with " (file state is current in your context — no need to Read it back)" (`WRITE_FRESH`). No count, so no wrong count.
- What Grok is told: "Write a whole file: a new one, or one you have read, replaced in full (it is not appended to or merged). For a change to part of a file, use edit instead. …" (Claude Code's: "creating a new file, or fully replacing one you've already Read … For partial changes, use Edit instead."; its "Overwriting an existing file you haven't Read will fail" is not so for either, so not copied).
- **Kept, on purpose:** paths named from the project (Claude Code names full paths; Coder's tools all take and name project paths), and the 90,000 characters a call.
- **For edit (tool 3):** Claude Code's Edit has the same "modified since read" check and the same "(file state is current …)" words.

**Docs pass** (the owner, 2026-11-09: "look on Claude Code Docs and go look for the right writing tool and compare to ours"). Every docs page fetched fresh (228 pages; the Write pages unchanged since 2026-11-08), each line about Write checked against Coder, and the changelog's Write entries (all in 2.1.319, the version here). Where the docs and the real tool disagree, both were tried:

| Docs (page) | Coder before | Now |
|---|---|---|
| "creates a new file or overwrites an existing one with the full content provided. It doesn't append or merge." (tools reference) | same | same |
| Newer models may overwrite a file not read; notebooks and PARTIAL-view files need the read; not for new files (tools reference) | same | same |
| "Viewing the file with Bash also satisfies this requirement under the same rules described in Edit tool behavior": `cat`, `nl`, `bat`, `batcat`, `head`, `tail`, `sed -n 'X,Yp'`, `grep`, `egrep`, `fgrep`, `rg`, one file, no pipes or redirects; nothing printed doesn't count (tools reference) | the same list, and a failed command doesn't count | same (a part-read file stays part-read after one, as the real tool showed) |
| "For partial changes to an existing file, Claude uses Edit instead of Write." | not said to Grok | said (second pass) |
| Non-UTF-8: the tools reference says Write "can still replace such a file … unless the new content contains U+FFFD"; the changelog (2.1.299) says Write "silently converting Windows-1252, Shift-JIS, GBK or UTF-16BE files to UTF-8 (now refused)", and the real Write refused | refused (first pass, from the real tool) | kept: the changelog and the real tool agree; the reference page is behind |
| A subfolder CLAUDE.md or rules file over its limit is shown only in part ("40,000 characters" with a 200K context, 150,000 with 1M; memory) and, since 2.1.312, "Write now asks Claude to read it all or edit in place" (changelog). Tried for real: a 210,000-character subfolder CLAUDE.md shown up to line 1642 ("> Only the start of this file is shown. For the rest, call Read … with offset=1643 and a limit."), then Write refused: "You were given only the start of this file, and nothing shows that you have since read all of it in one call, so a Write could lose the rest. To change part of it, use Edit. To replace it whole, first Read it in one call with no offset or limit. If Read returns only a page or says the file is too large, Read it again with allow_large: true. If even that cannot return all of it, use Edit."; its Edit went through | **written over: Coder's app shows such a file in part too ("[sub/AGENTS.md goes on past 40,000 characters: read the rest of it with the read tool, from line N]"), and write didn't know** | refused in those words, until read all at once (a part read or a command that shows it doesn't count); an edit goes through (CD252) |
| A null byte: "the message names the tool and the argument: `Read file_path cannot contain null bytes (\0). Remove the null byte and try again.`" (errors) | "the path cannot contain null bytes …" | write: "write path cannot contain null bytes (\0). Remove the null byte and try again." (CD212, CD253). **Outside write:** read, edit, grep and glob still say "the path …"; on the owner's word |
| A link at the path itself: "it is a symbolic link. Write to the link's target path instead" (errors, permissions, memory) | same (first pass) | same |
| Links in a loop, or leading nowhere: "where it leads on disk could not be determined (a link on the way could not be examined, or the links do not resolve)" (errors). The real Write gave "ELOOP: too many symbolic links encountered, stat '…/loopa/x.txt'" for a loop and "Refusing to write …/dangling/x.txt: its parent-directory symlink resolution changed after permission was checked." for a link to nowhere | the raw ELOOP or ENOENT of making the folder (nothing written, and nothing made outside, but only because making it failed) | refused in the docs' words, checked before any folder is made (CD253) |
| An existing folder: "a clear error" (changelog 2.1.277) | raw EISDIR | Claude Code's words (second pass) |
| Folder instructions load when Write creates or changes a file in their scope (changelog 2.1.288; memory) | same (`FILE_HOOK_TOOLS`) | same |
| Stray parameters ignored (changelog 2.1.292); an unreadable file to overwrite is an error, not the end of the turn (2.1.319); the system umask, not 0o600 (changelog); line endings as given (changelog) | same | same |
| **Not for Coder** (no such part in Coder): permission rules (`Read` deny rules blocking Write, `Edit(path)` rules, `blockWritesOutsideWorkingDirectories`: Coder's write never leaves the project and its scratch folder), PreToolUse/PostToolUse hooks, the IDE diff, Perforce mode, background-session isolation, network-path and permission-race refusals | | |

Tests CD252 and CD253, and CD212 for write's null-byte words (each fails on the old code); 262 pass, and the 24 real read checks.

**What Claude Code's Write has that Coder's didn't** (the owner, 2026-11-09: "not only compare what we have, but also like what we don't have", then "for the write tool only rn" and "Go ahead and do those"). A helper read every docs page and the changelog for features attached to Write by name (32 found; each quote checked word for word), and each was checked in Coder:

| Claude Code's Write | Coder before | Now |
|---|---|---|
| Shows the user what it wrote: a new file's lines ("Fixed tab-indented code rendering … in the Write (create-file) preview"), a replaced file's diff ("Improved Write tool diff computation speed for large files"), the line counts, folded with "+N lines" to open ("Fixed Write tool output collapsing instead of expanding when clicking "+N lines"") | "Wrote a.txt" only; the diff only in See changes | under each write: the counts on its line (+17, or +5 −2), the first 8 lines numbered (a new file's as they are; a change's with what it added in green and took out in red), "Show N more lines" / "Show less"; up to 120 lines and 8,000 characters kept in the chat (See changes has all); none past 2 MB a side (Claude Code: about 10 MB). From the machine's own `diff -U3`; key-shaped text hidden; never told to Grok (Claude Code's model gets only its short result) (CD254, CD256) |
| Takes `path`, `file_text`, `file_content` for its `file_path` and `content` (changelog 2.1.292 and after) | `file_path` already taken by Coder's app (all file tools); `file_text` and `file_content` failed: "give the file's content" | taken, by the tool and by Coder's app (CD255) |
| After a write to MEMORY.md, its size against the 200-line and 25KB read limits; over: "Error: this write left the memory index at MEMORY.md at 214 lines, over its 200-line read limit. The write succeeded, but …"; near: a reminder (memory, errors) | nothing | measured against what Coder loads of it (25,000 bytes, `MEMORY_MAX`): over, that error in Coder's terms; near (80%), a note; over 200 lines, a note (Coder doesn't cut at 200 lines; Claude Code does: outside write, the owner's call) (CD255) |
| Its per-write security check reads `.claude/security-patterns.yaml`, `.yml` and `.json` (security-guidance) | only `.coder/security-patterns.*` | both (CD255) |
| (found) Grok told write takes "about 90,000 characters per call" in its description, but "up to about 1 MB at once" in its instructions | — | 90,000 in both (CD255) |
| Streams a long write while the model writes it (`CLAUDE_CODE_ENABLE_FINE_GRAINED_TOOL_STREAMING`) | the step shows only once Grok has finished | **can't be done with Grok** (the owner: "Yeah, I want it"; xAI's function-calling docs: "With streaming, the function call is returned in whole in a single chunk, not streamed across chunks"): a write's text reaches Coder all at once |
| Errors fed back after a write by a language server plugin ("each time Claude edits or writes a file the server handles, Claude gets the errors and warnings the server reports"; the conversation shows "Found N new diagnostic issues in M files"); not in Claude Code's own cloud sessions | the `lsp` tool, when Grok asks | **done** (the owner: "Yeah, I want it"): after each write of a JavaScript, TypeScript or Python file, one language server (typescript-language-server, pyright-langserver) reads it as it was and as it is; the new errors and warnings (matched without lines) go to Grok as "<new-diagnostics>The following new diagnostic issues were detected: … ✘ [Line 5:25] \"rate\" is not defined [reportUndefinedVariable] (Pyright)" and to the chat as "Found 1 new diagnostic issue in 1 file", the list a tap away; none past 20 seconds, or with no server (`newProblems`, `problemsNote`; CD259) |
| Already the same | a security check on each write; writes one at a time, a failed one not stopping the rest; line endings as given (tried for real: the changelog's "Fixed Write tool silently converting line endings" means no conversion); the umask; Grok told to use write and edit, not shell commands | |
| Not Write itself (on the separate list) | approval prompts and permission modes (Claude Code's cloud sessions pre-approve edits), the IDE diff and editing a proposal, plan mode and the plan file, hooks, checkpoints, the status line and metrics, NotebookEdit, worktrees, memories saved with Write ("Saved N memories"), Perforce mode, synced skills, clickable paths | |

**Last docs pass** (the owner, 2026-11-09: "Before the live browser keep checking the write tool in claude code docs pls we may be missing stuff"). Every changelog entry naming Write (44, all in 2.1.319 or before), every Write error in the error reference, and every other page naming the tool were gone through; where the docs don't give the exact words, Claude Code's own Write was tried (in /home/user/cc-test5):

| Claude Code | Coder before | Now |
|---|---|---|
| Other input names, tried for real: `path` alone → written, "Note: Write's parameters are named `file_path` and `content`. `path` was read as `file_path`."; `file_text` → "`file_text` was read as `content`."; a stray `description` → "`description` was ignored."; several → "… `path` was read as `file_path`. `file_content` was read as `content`. `description` was ignored."; the same path twice → "`path` repeated `file_path` and was ignored." (changelog 2.1.281); two different paths, or contents → refused, nothing written: "InputValidationError: Write failed due to the following issue: An unexpected parameter `path` was provided" | taken silently; two different paths: one picked silently | the same notes and refusal, with Coder's names (`path`, `content`); Coder's app now hands write Grok's own inputs so the tool can say which it read another way (CD257) |
| A file outside the working directory named in full in Write's result, not `../../…` (2.1.304) | a file in the chat's other repository named from that repository ("README.md"), as if it were the project's own | named in full (CD257) |
| Tab-indented code at its right width in the Write preview (2.1.181) | the browser's 8 | 4 (CD257) |
| (Coder's own) the owner's values are hidden in each saved step's text, output and command | the new preview lines were not | hidden there too, when the chat is saved (`hideIn`, CD257) |
| **Protected paths** (permission-modes): writes to `.git`, `.config/git`, `.vscode`, `.idea`, `.husky`, `.cargo`, `.devcontainer`, `.yarn`, `.mvn`, `.claude` (most of it), and files such as `.gitconfig`, `.gitmodules`, `.bashrc`/`.zshrc`/`.profile`/`.envrc`, `.npmrc`, `.yarnrc(.yml)`, `.pnp.cjs`, `bunfig.toml`, `.bazelrc`, `.pre-commit-config.yaml`, `lefthook.yml`, `gradle-wrapper.properties`, `maven-wrapper.properties`, `.devcontainer.json`, `.mcp.json` are "never auto-approved": prompted in default and accept-edits mode (a cloud session's modes too), the classifier in auto mode, denied in dontAsk, allowed only in bypass | `.git` refused; the rest written with no question (the security check warns only on `.github/workflows`) | **asked first** (the owner: "Okay, yes, yes, do that"): the job stops at a card, "Allow Coder to change .husky/pre-commit?" with what it would write, Allow / Don't allow, as Claude Code prompts; Allow is the owner's next message ("I allowed Coder to change .husky/pre-commit.", exactly; notes from the app and longer messages don't count), and lets that file through for the rest of the chat; from GitHub, not written (`PROTECTED_DIRS`, `PROTECTED_FILES`, `protectedFile`; Coder's own `.coder` beside `.claude`; compared without case) (CD258) |
| Disk full (errors: "Disk full: …", "The command was not started: this computer's disk is full (ENOSPC) …") | — | about commands' output (bash, tool 4), not write: for later |
| Everything else naming Write: the IDE (VS Code, JetBrains), Windows, network drives, permission rules, hooks, mods, background sessions, artifacts, Perforce, the synced-skills folder | | not in Coder |

Tests: CD257 (fails on the old code) and CD255's answer with its note; 266 pass, and the 24 real read checks.

**Live in the browser** (deploy 69, recording 16; five messages to Coder on gofarther.dev, canias7/testingforclaude):
- A file read only partly: "error: part.txt has not been read yet. Read it first before writing to it: you read only part of it (a PARTIAL view), and replacing it would lose the rest. Read the rest of it first." A notebook not read: "error: nb.ipynb has not been read yet. Read it first before writing to it: a notebook is read before it is replaced, so no cell or output is lost." Once read: "wrote nb.ipynb (1 lines)".
- An old encoding: refused, nothing written (`od -c old.txt`: `c a f 351 …`, still Latin-1). UTF-16: "wrote u16.txt (2 lines)", and `od -c` shows `377 376 n \0 e \0 …` (its byte-order mark, two bytes a letter). A link: "error: Refusing to write link.txt: it is a symbolic link. Write to the link's target path instead: target.txt." (target.txt still "target original"). A linked folder and a plain file not read: written.
- **Found:** the count after a write takes the line break at the end for one more line ("(2 lines)" for one line; "(1 lines)"). With the wording, the owner's call.

**Live in the browser, everything** (deploy 70, recording 17; the owner, 2026-11-09: "merge deploy and then put everything live and test everything with a browser and check for mistakes and everything. Every single thing on the write tool"). Thirteen messages to Coder on gofarther.dev with Grok 4.7: twelve in one chat on canias7/testingforclaude, one in a chat with two repositories; then the docs page as a signed-out visitor. Each answer kept as text and as a picture:

| # | What | Write said, live | |
|---|---|---|---|
| 1 | A file read only partly; then `cat`; a notebook not read | "error: part.txt has not been read yet. Read it first before writing to it: you read only part of it (a PARTIAL view), …"; after `cat` (cut) the same; "error: nb.ipynb has not been read yet. … a notebook is read before it is replaced, so no cell or output is lost." | as Claude Code |
| 2 | An old encoding, UTF-16, a byte-order mark, a link, a linked folder, a link loop, a link to nowhere, a folder, a new file, a file not read | "error: old.txt is not valid UTF-8: …, so nothing was written." (`od -c`: still `c a f 351`); "The file u16.txt has been updated successfully. (file state is current in your context — no need to Read it back)" (`od -c`: `377 376 n \0 e \0 …`); bom.txt kept its mark (`357 273 277 n e w`); "error: Refusing to write link.txt: it is a symbolic link. Write to the link's target path instead: target.txt."; "File created successfully at: linkdir/new.txt …"; loopa/x.txt and nowhere/x.txt: "error: Refusing to write …: where it leads on disk could not be determined …"; "File created successfully at: brand-new.txt …"; "The file plain.txt has been updated successfully. …" | as Claude Code; **found:** the folder named with the machine's full path ("error: /data/work/testingforclaude-kd8cssav/afolder is a directory, not a file. …") where every other message names the file as Grok gave it: now "afolder is a directory, …" (CD251) |
| 3 | A real null character in the path | "error: write path cannot contain null bytes (\0). Remove the null byte and try again." | as Claude Code |
| 4 | Read; then a command and a write in one answer; read again; only the time changed | the write in the same answer as `echo added by a command >> mod.txt`: "The file mod.txt has been updated successfully." (over the added line); after reading again: updated; after `touch -m`: updated | **found:** Claude Code refuses the write in the same answer as the command ("File has been modified since read …"): Coder's record was brought up to date right after the command, so the write saw nothing new. **Fixed:** a file a command changed is marked changed and not yet seen (`stale`) until Grok reads it or the round's note shows it the change; a write before then: "error: mod.txt has been modified since read, either by a command or by something running in the background. Read it again before attempting to write it." (CD260; needs a deploy, then this message again) |
| 5 | Claude Code's other input names | Grok used only `path` and `content`, its schema's names ("The write tool's call schema only has path and content"); the other names can't be tried through Grok | tested in CD255/CD257 |
| 6 | An instruction file shown only in part (sub/AGENTS.md, 700 lines) | refused: "error: sub/AGENTS.md: You were given only the start of this file, …"; after reading it whole with `allow_large`: "The file sub/AGENTS.md has been updated successfully. …" | as Claude Code |
| 7 | A protected file, Allow (.husky/pre-commit) | the card, "Allow Coder to change .husky/pre-commit?" with its two lines; Allow sent "I allowed Coder to change .husky/pre-commit."; written (Grok then made it runnable with `chmod +x`) | as Claude Code's prompt |
| 8 | A protected file, Don't allow (.npmrc) | the card; Don't allow sent "Don't change .npmrc."; not written, not tried again | as Claude Code's prompt |
| 9 | `.claude/security-patterns.json` (protected too) | the card; Allow; written | |
| 10 | The security check reads it | "SECURITY CHECK of this edit to config.txt (…): - repo:internal_key: Never commit internal keys." | |
| 11 | Each write's change; the mistake-check | calc.py: "Found 1 new diagnostic issue in 1 file", "✘ [Line 4:25] \"rate\" is not defined [reportUndefinedVariable] (Pyright)", fixed by Grok with a second write (the change shown: `- return price * (1 + rate)` / `+ return price * (1 + RATE)`); app.ts: "✘ [Line 1:7] Type 'string' is not assignable to type 'number'. [2322] (typescript)"; long.txt: 8 lines and "Show 22 more lines"; plain.txt: `-replaced`, `+one +two +three`; tab.py at its tab width | |
| 12 | The memory file over 200 lines | "Note: the memory file is now 205 lines, over the 200 it is kept under. Shorten it now: …"; put back (`wc -l`: 2) | |
| 13 | A file in the chat's other repository | "File created successfully at: /data/work/testingforclaude-kh4medd3-x1/coder-write-test.txt …", named in full on the step too; removed after, `git status --short` empty | as Claude Code 2.1.304 |
| docs | The landing page and /docs, signed out | "Docs" beside Sign in; /docs: "Coder docs", read only; on a phone, 375 px wide (no sideways scroll); /docs.html: 307 to /docs; Open Coder: back to the landing page | |

Outside write (on the separate list; the owner: "Yes fix that"; done, CD261): the page numbered a list Grok writes with a blank line between its items "1. 1. 1." (each item drawn as its own list, from 1): now one list, from its first item's own number, as Markdown (CommonMark) has it; the line over a group of steps counted steps, not files ("Wrote 6 files" for five, calc.py twice): now each file once for each kind, as Claude Code's group line counts its `readFilePaths` (a set; seen in Claude Code 2.1.319's own program: `readCount: readFilePaths.size > 0 ? readFilePaths.size : readOperationCount`).

**Retested live after deploy 71** (recording 18; the test chat on canias7/testingforclaude, one message with Grok): a command and a write over the same file in one answer: "error: mod.txt has been modified since read, either by a command or by something running in the background. Read it again before attempting to write it." (as Claude Code); after the round's note showed the change, a write without reading again: "The file mod.txt has been updated successfully. …" (as Claude Code); a folder: "error: afolder is a directory, not a file. To create a file inside it, include the file name in path."; three writes to two files: "Wrote 2 files"; Grok's list "2) … 3) … 4) …": numbered 2, 3, 4. **Found:** its "5) `…`" with two lines under it (no blank line) showed "5)" as plain text: a block was a list only when every line had a mark; now a line with no mark carries on the item above it, as in Markdown (CD262). Write is on the docs page (/docs), beside Read (CD248).

### Full pass, 2026-12-22: write at every parameter and limit

The same test, computers and comparison as read's (section 1).

| Parameter or limit | Expected | Result |
|---|---|---|
| A new file, in folders that don't exist; empty content; CRLF or a byte-order mark given | made exactly as given | pass |
| No `content`; a number or an object for it; an unknown input | InputValidationError, no file | **fixed** (an unknown input was ignored and the file written) |
| `file_path`, `file_text`, a stray `description` | taken, and said | pass |
| 273,000 characters in one call; over 1,000,000 | every byte; refused, nothing written (Coder's own limit) | pass |
| A folder; `a.txt/b.txt`; a 300-letter name; a null byte | refused in plain words | **fixed** (the second gave a raw system error) |
| A file never read; read in part (PARTIAL view); changed since; saved again with the same words | refused; refused; refused, theirs kept; replaced | pass |
| A file only a helper read, and the reverse; a file a helper changed since | read it first; each has its own record | **fixed** (they shared one: a chat could replace a file it never saw, or undo a helper's edit; a fork starts with a copy of the chat's) |
| UTF-8 mark, UTF-16LE | kept | pass |
| Windows-1252, UTF-16BE, NUL bytes | refused, nothing written | pass (the refusal's end was cut off: **fixed**) |
| Read-only and executable files; a link; a linked folder; a broken link | as Claude Code: replaced keeping its mode; refused; written inside; refused | pass |
| Windows: a path past 260 letters; NUL and `con.txt`; a name ending in a dot; `a.txt:hid`; `w<h?>.txt` | written; the rest refused in plain words (a file already there under a device's name, as newer Windows allows, can still be changed) | **fixed** (device names, ending dots and hidden streams) |
| Mac and Windows: the same file by another case | one file, one reading record | **fixed** |
| The change shown, on a computer without `diff` | its lines | **fixed** (none were shown, and a hook got an empty patch) |

**Permissions (write and edit together).** Manual, Plan, Auto, Accept edits and Bypass, each inside the folder, outside it, through a link that leads
outside, and on protected folders and files (also by another case or a link): cards and refusals as documented, each card answered No and Yes. The
person's own allow, ask and deny rules, by folder, by another spelling and through a link; a Read deny rule stops edits too. **Fixed:** an
`Edit(docs/**)` allow rule let an edit there run, but a new file there still asked, because of the Permissions page's Ask for Write.
**Hooks** on all three: the full path, a block, changed input, the result with its patch, and none for a call its own checks refuse: pass.

**Already proven on all three systems by other suites, not repeated here:** undo and /undo (`code-dry`: undo-basic, -person, -edges, -fail,
-many, -off), links and hook scripts there, memory files; helpers' edits outside the folder (`helpers-dry`); every Permissions page row in every mode
(`modes-dry`); plan mode's own file (`plan-dry`).

## 3. edit (Claude Code: Edit)

**Claude Code's docs** (the owner, 2026-11-09: "start on the edit tool … Look up the entire Claude Code docs for edit"; all 228 pages fetched fresh that day, every line naming Edit read: the tools reference's "Edit tool behavior", the error reference, the changelog's ~60 Edit entries from 2.0.43 to 2.1.314, permissions, permission modes, hooks, settings, memory, sandboxing, checkpoints and the Agent SDK):
- Exact string replacement, no regular expressions or fuzzy matching. Inputs `file_path`, `old_string`, `new_string`, `replace_all` (optional). Its result for programs is the change as a diff (`structuredPatch`), with `originalFile`, `replaceAll`, `userModified` and an optional `gitDiff`.
- The checks, in order: a path under a `Read` deny rule is refused (a new file there too); read-before-edit (older models must read first; newer models may edit an unread file when reading it would need no permission prompt; a read cut short with a PARTIAL view doesn't count as a read); match exactly ("A single character of whitespace or indentation difference is enough to miss"); exactly once, or `replace_all: true`.
- "A file that changed on disk after Claude last read it can still be edited when `old_string` matches the current content exactly and unambiguously … the result notes that the file carries other changes". Otherwise Claude reads it again.
- A view with a command counts as a read: `cat`, `nl`, `bat`, `batcat`, `head`, `tail`, `sed -n 'X,Yp'`, `grep`, `egrep`, `fgrep`, `rg`, each on one file with no pipes or redirects; a command that printed none of the file's text doesn't count. Viewing a file, or (2.1.x) writing or editing it, loads its folder's CLAUDE.md and path-scoped rules.
- Not valid UTF-8 (unless UTF-16 LE behind its byte-order mark): refused, nothing written. A notebook: use NotebookEdit (cells by `cell_id`: replace, insert, delete). A link at the path: refused, naming its target; links that loop or lead nowhere: refused. A null byte in the path: "Edit file_path cannot contain null bytes (\0). Remove the null byte and try again." Protected paths (`.git`, `.husky`, `.vscode`, `.claude`, `.npmrc` …): never auto-approved, as for Write.
- From the changelog: curly quotes kept (2.1.x: "Fixed Edit tool silently corrupting Unicode curly quotes"); `\uXXXX` written in `old_string` taken for its character, and an escaped backslash before `uXXXX` not; CRLF not doubled, Markdown hard breaks (two trailing spaces) kept; "String not found in file" for a big edit that doesn't match; `replace_all` given as the text "true" accepted; no crash on files over 1 GiB; language-server problems after each edit; the model told to use short `old_string` anchors; Perforce mode (a read-only file: a `p4 edit` hint); each edit's diff shown in the conversation ("Error editing file" when one fails).

**Tried for real** (Claude Code 2.1.319's own Edit, in /home/user/cc-edit1, 2026-11-09):

| Case | Claude Code's Edit |
|---|---|
| A file never read | edited: "The file /home/user/cc-edit1/unread.txt has been updated successfully." |
| A file read whole first, or made by the edit | "… has been updated successfully. (file state is current in your context — no need to Read it back)" |
| Old text not there | "String to replace not found in file.\nString: delta" |
| Old text twice | "Found 2 matches of the string to replace, but replace_all is false. To replace all occurrences, set replace_all to true. To replace only one occurrence, please provide more context to uniquely identify the instance.\nString: x = 1" |
| `replace_all: true` | "The file … has been updated. All occurrences were successfully replaced." |
| Old and new the same | "No changes to make: old_string and new_string are exactly the same." |
| Empty old text, the file exists | "Cannot create new file - file already exists." |
| Empty old text, no such file | the file made, with the new text |
| No such file | "File does not exist. Note: your current working directory is /home/user/cc-edit1." |
| Changed on disk since read, old text still there once | edited: "… updated successfully. (note: the file had been modified on disk since you last read it — the edit applied cleanly, but the file contains other changes not in your context. Read it before edits that depend on surrounding content.)" |
| Changed on disk since read, old text gone | "File has been modified since read, either by the user or by a linter. Read it again before attempting to write it." |
| Only part read (3 of 3,000 lines, with a limit) | edited (no "file state is current") |
| Curly quotes in the file, straight ones in `old_string` | matched; the new text's straight quotes written curly, in the file's style (“hi there”, ‘later’) |
| `café` in `old_string` for a real "café" | matched; `CAFÉ` written as "CAFÉ"; a `é` written out in the file left as it was |
| CRLF file, plain line breaks in `old_string` | matched; the new lines written with CRLF. Mixed endings (CRLF, LF, CRLF): all CRLF after |
| Two trailing spaces | kept outside the edit; in the new text kept in `.md` only (2026-12-22; see the end of this section) |
| A tab in the file, spaces in `old_string`; a line-number prefix from read ("2\tBETA") | not found |
| An old encoding (Latin-1) | refused, nothing written: "File is not valid UTF-8: it uses a legacy encoding such as Windows-1252, Shift-JIS or GBK, or it is binary. These tools write UTF-8 (or UTF-16LE behind its byte-order mark) and never convert a file's encoding on their own, so nothing was written. If the file is text, make the change with a shell command that reads and writes it in its own encoding (iconv, or PowerShell Get-Content/Set-Content -Encoding), or ask the user whether to convert it to UTF-8 first. To replace the whole file with new UTF-8 text anyway, delete it first, then Write it." |
| UTF-16 LE with its mark; UTF-8 with its mark | edited; the encoding and the mark kept |
| A link | "Refusing to write /home/user/cc-edit1/link.txt: it is a symbolic link. Write to the link's target path instead: /home/user/cc-edit1/target.txt." |
| A folder | "Error calling tool (Edit): EISDIR: illegal operation on a directory, read" (the raw error) |
| A notebook | "File is a Jupyter Notebook. Use the NotebookEdit to edit this file." |
| A path relative to the current folder | taken from the current folder |
| Whole lines taken out (empty new text) | done |
| A file in a folder with its own CLAUDE.md | that CLAUDE.md shown to the model right after the edit |
| Other names: `path` for `file_path`, `old_str` and `new_str` | taken, silently (Write adds a note; Edit doesn't) |

Next (the owner's order): Coder's edit side by side, then what to copy, then live in the browser.

**Coder's edit, side by side** (the owner, 2026-11-09: "Ok tell me"; Coder's real edit tool run as its machine runs it, as `dev` in a project folder, on the same files and cases: scratchpad `edit-side.mjs`):

| Case | Claude Code's Edit | Coder's edit before |
|---|---|---|
| An old encoding (Latin-1 "café au lait") | refused, nothing written | **written over: "cafï¿½ noir", the é lost for good** (read as UTF-8, written back with U+FFFD) |
| CRLF file, plain line breaks in `old_string` | matched; new lines CRLF | **"old_string was not found"**; its read shows Grok each `\r`, which Grok does not type back, so a CRLF file can hardly be edited |
| Mixed endings | matched; all CRLF after | **not found** |
| Curly quotes in the file, straight in `old_string` | matched; written curly | **not found** |
| `é` in `old_string` | taken for "é" | **not found** |
| A link | refused, naming its target | **edited the target through the link, silently** |
| Links in a loop, or to nowhere | refused ("where it leads on disk could not be determined …") | "no such file: loopa/x.txt …" |
| A notebook | refused: "File is a Jupyter Notebook. Use the NotebookEdit to edit this file." | **edited as plain text** (its JSON) |
| UTF-16 with its mark | edited, kept UTF-16 | refused as "a binary file (not text)" |
| Changed on disk since read, old text still there once | edited, with the note "(note: the file had been modified on disk since you last read it — …)" | edited, no note |
| Changed on disk since read, old text gone | "File has been modified since read, either by the user or by a linter. Read it again before attempting to write it." | "old_string was not found in stale.txt. …" |
| Empty old text, no such file | the file made | "no such file: brandnew.txt. …" |
| Empty old text, the file exists | "Cannot create new file - file already exists." | "give old_string: the exact text to replace" |
| `replace_all` as the text "false" | not all (text booleans read as booleans) | **replaced both** ("k = 2" twice) |
| `old_str`, `new_str` | taken | "give old_string …" |
| A protected file (`.husky/…`, `.npmrc` …) | asked, as for Write | **written with no question** (write asks; edit doesn't yet) |
| What the chat shows under each edit | the change (a diff) | "Edited a.txt" only |
| New problems from the language server after each edit | yes (as after Write) | none (only after write) |
| Size | up to about 1 GiB | 5 MB ("too big for this tool") |
| Its description tells the model to leave read's line-number prefix out of `old_string` | yes ("Strip the Read line prefix (line number + tab)") | no |
| Words: done | "The file … has been updated successfully." ("(file state is current …)" only when read whole); replace_all: "The file … has been updated. All occurrences were successfully replaced." | "edited unread.txt (1 place)" |
| Words: not found / twice / the same | "String to replace not found in file.\nString: …" / "Found 2 matches of the string to replace, but replace_all is false. …\nString: …" / "No changes to make: old_string and new_string are exactly the same." | "old_string was not found in … Read the file and copy the text exactly, spaces included." / "old_string appears 2 times in … Add more lines around it so it is unique, or set replace_all." / "old_string and new_string are the same" |
| A null byte in the path | "Edit file_path cannot contain null bytes (\0). …" | "the path cannot contain null bytes (\0). …" |
| A folder | "Error calling tool (Edit): EISDIR: illegal operation on a directory, read" | ".../adir is a folder, not a file: list what is in it with glob, or a command such as ls" (clearer; Claude Code's Write says much the same) |
| Already the same | an unread file, or one read only in part, edited; exact match (a tab is not spaces; a line-number prefix is not the file); two trailing spaces kept; UTF-8 byte-order mark kept; whole lines taken out; replace_all; "twice" refused; "no such file" with the working folder named; a relative path; the folder's instruction file shown after the edit (`laterNotes`); the security check on each edit (`checkEdit`) | |

**Copied** (the owner, 2026-11-09: "Notebook for later, but yea do this"; `toolEdit` in `container/coder-tools.mjs`, the agent's edit branch, the page's card):

| Claude Code's Edit | Coder's edit now |
|---|---|
| Not valid UTF-8: refused, nothing written | refused, nothing written: "latin1.txt is not valid UTF-8: … Edit saves the whole file as UTF-8 (or UTF-16 behind its byte-order mark), which would replace every byte it cannot decode with U+FFFD, so nothing was written. …" |
| CRLF matched with plain line breaks; written in the ending most lines have | the same (`eolOf`: mostly CRLF all CRLF, mostly LF all LF) |
| Curly quotes matched; the new text curled where the file's were, of that kind | the same (`straighten`, `curlify`: opening after a space or a bracket; an apostrophe between letters ’) |
| `\uXXXX` taken for its character; not after an escaped backslash | the same (`unescapeU`) |
| A link refused, naming its target; loops and links to nowhere refused | the same, write's words |
| A notebook refused ("File is a Jupyter Notebook. Use the NotebookEdit to edit this file.") | refused: "File is a Jupyter Notebook. edit changes plain text, and a notebook is JSON whose cells a text change can break: read the notebook, then replace it whole with write, or change a cell with a short python3 script …" (a notebook tool: later, the owner) |
| Changed since read: edited with its note when the old text is there once; else "File has been modified since read, …" | the same, the note word for word; the refusal in write's words ("… either by a command or by something running in the background …") |
| "(file state is current …)" only for a file read whole, or made by the edit | the same (a read of some lines is marked `part` now, `markPart`) |
| UTF-16 LE behind its mark edited, kept | the same (BE too, as write) |
| No old text: a new file with its folders; an empty file filled; "Cannot create new file - file already exists." | the same |
| `replace_all` as the text "true"/"false"; `old_str`, `new_str` | the same, silently |
| Its words: "The file … has been updated successfully.", "… updated. All occurrences were successfully replaced.", "String to replace not found in file.\nString: …", "Found N matches …", "No changes to make: …", "File does not exist. Note: your current working directory is …", "edit path cannot contain null bytes …" | the same |
| Protected paths asked | asked on the card, with the lines taken out (red) and put in (green); from GitHub not edited |
| Each edit's diff in the conversation; language-server problems after it | under each step (+N −M, the lines), as write's; the language server's new problems |
| The model told to strip read's line prefix, to use short anchors | edit's description: "Copy it from what read showed without read's line-number prefix (the number and the tab before each line): that is not part of the file. Keep old_string short …" |
| Files up to about 1 GiB | 256 MB (one JavaScript string holds about 512 MB) |

Tests: CD263 (every case, Claude Code's words and the bytes on disk), CD264 (the card, the change, old_str and the security check, the description), CD265 (the card's lines on the page), all failing on the old code; CD36, CD224, CD252 and the file-tools test changed to the new words. Tried on a local copy of the page (the edit's change under its step; the card for `.husky/pre-commit`).

**Second docs pass** (the owner, 2026-11-09: "What else on the edit tool from claude code docs you havent seen"): every page searched again for edits in general (diffs, rewind, checkpoints, line counts, read-only files), not only the word Edit, and the cases left untried, tried:

| Claude Code | Coder's edit now |
|---|---|
| A command that views a file counts as reading it: `cat`, `nl`, `bat`, `batcat`, `head`, `tail`, `sed -n 'X,Yp'`, `grep`, `egrep`, `fgrep`, `rg`, one file, no pipes; one that printed none of it doesn't (tools reference) | the same already (`viewedFile`; only a command that succeeded) |
| Path-scoped rules and nested CLAUDE.md load when a file is read, written or edited (memory, context window) | the same already (`.coder/rules` with `paths:`, a subfolder's CODER.md, through `afterFile`) |
| After a summary, up to five files read or edited are read again (context window) | the same already (`REREAD_FILES`, edits counted by `filesTouched`) |
| The memory-file error after any change to it (errors: "Memory index is over its read limit") | the same (`memoryNote` in edit's answer) |
| "Fixed Write and Edit stalling for up to 5 seconds … and reporting 0 lines changed, when changing thousands of lines" | tried: 6,000 lines changed with `replace_all` in 0.09 s, "+6000 −6000", 120 lines kept for the chat |
| A read-only file is changed anyway ("`CLAUDE_CODE_PERFORCE_MODE` … instead of silently overwriting them"; as root here it was, and stayed read-only) | **"error: EACCES: permission denied, open '…/ro.txt'"** (as `dev`), nothing changed: to the owner |
| "Fixed the file edit permission dialog sometimes showing a changed line cut short with no indication" | **the card cuts a line at 300 characters with no "…"** (write's card too): to the owner |
| Diffs read with `+` and `-` for screen readers (accessibility) | the same: each changed line keeps its `+` or `-` |
| Not edit itself, not in Coder: hooks around edits (format on save), `Edit(path)` permission rules, the asking modes (the owner: later), the IDE's side-by-side diff, the `/diff` panel per turn and the session's +N −M totals (Coder: See changes), checkpoints (Coder: Rewind), Perforce mode, telemetry | |

**The two from the second pass, done** (the owner, 2026-11-09: "Ok yea fix that"): a read-only file is edited and stays read-only (`writeOver`: its owner makes it writable for the write, then read-only again; one of another user's: "… is read-only, and it belongs to another user, so edit cannot change it: change it with a command, or ask the owner."); a line over 300 characters on the card ends in "…", with the owner's values hidden before the cut (write's card too). CD266, failing on the code before.

**Third docs pass** (the owner: "then go look at claude code docs again for the edit tool"): all 228 pages fetched again (none changed since that morning); the all-in-one file (`llms-full.txt`, 10 MB) holds the same 228 pages, nothing hidden; the pages not read line by line before, read. Nothing more about edit itself: only things outside it (a mod that replays a turn's edits, the colours of added and removed lines, the focus view's diffstats, hooks after edits, the language server after edits, which Coder has now).

**Live in the browser, with Claude Code side by side** (deploy 73, recording 19; the owner, 2026-11-09: "merge and deploy and then start testing the edit tool", then "Remember to also do it in Claude Code so you can compare it"): eleven messages to Coder on gofarther.dev with Grok 4.7 (a new chat on canias7/testingforclaude), and the same steps with Claude Code 2.1.319's own Edit on the same files (/home/user/cc-live-edit):

| # | What | Coder, live | Claude Code | |
|---|---|---|---|---|
| 2 | Its words: an unread file, not found, twice, replace_all, the same text, no old text (a file with text / a new file in new folders), no such file, a file read whole | the nine answers word for word as Claude Code's | the same nine | same (the working folder's path apart) |
| 3 | Windows endings; mixed endings; curly quotes typed straight | `F I R S T \r \n S E C O N D \r \n i n s e r t e d \r \n`; `A \r \n B \r \n C \r \n`; “hi there” and ‘later’ | the same | same |
| 3 | `é` written out | Grok's first call sent "é" itself (its JSON decoded it), the file changed; the six characters sent after that found "café" gone: "String to replace not found" (right for the file then) | matched, "CAFÉ Rest" | not shown cleanly live; CD263 has it |
| 4 | An old encoding; UTF-16; a UTF-8 mark | refused, `c a f 351` untouched; `377 376 h \0 i \0 …`; `357 273 277 h i …` | the same (its own words) | same (Coder's words for the refusal) |
| 5 | A link; a folder; a notebook; a read-only file; a null byte | "Refusing to write link.txt: it is a symbolic link. Write to the link's target path instead: target.txt."; Coder's folder words; refused with the way round; **edited as `dev`, still `-r--r--r--`**; Grok sent the six letters `\u0000`: "File does not exist" | the same; raw "EISDIR …"; "Use the NotebookEdit to edit this file."; edited (as root), still read-only; not sent | same (Coder's clearer folder and notebook words); the null byte: CD211 |
| 6 | A command and two edits in one answer | changed.txt edited with Claude Code's note word for word; stale.txt: "… has been modified since read, either by a command or by something running in the background. Read it again …" | the same note; "… either by the user or by a linter …" | same |
| 7 | `.husky/pre-commit`: Allow | the card, "What it would change: -npm test +npm run lint"; Allow; edited, its change under the step | edited (auto mode: its classifier allowed it; Manual and accept-edits modes ask) | as Claude Code's Manual mode |
| 8 | `.npmrc`, a 380-character line: Don't allow | the card, the line cut at 300 with "…" (in its text, but past the card's right edge: seen only by scrolling sideways); Don't allow: not changed, not tried again | not run (Coder's card; its terminal wraps a long line) | right, but see Found |
| 9 | The mistake-check | "Found 1 new diagnostic issue in 1 file", "✘ [Line 5:25] \"rate\" is not defined [reportUndefinedVariable] (Pyright)"; Grok fixed it | nothing (no language server plugin in its cloud session) | as Claude Code with a plugin |
| 10 | 40 lines at once | "+40 −40", "Show 73 more lines", its words | its words | same |
| 11 | A folder with its own instructions | sub/CODER.md shown after the edit | sub/CLAUDE.md shown after the edit | same |

**Found:**

1. A Windows-endings file's change, as shown under its step, keeps each line's hidden `\r`, so copying the change gives a blank line after each (on screen it looks right). Claude Code's own record of the same edit has clean lines (`-first`, `+FIRST`).
2. On the protected-file card, a long line with no spaces runs past the card's right edge, so its "…" is seen only by scrolling sideways (le-8-card.png).

Not part of edit's comparison: Claude Code's terminal groups only reads and searches (its `collapsed_read_search`), so there is no Claude Code group line for edits to compare Coder's "Edited N files" with.

**Both fixed** (the owner, 2026-11-09: "Yes fix"):

1. The change is worked out with line endings set aside, as Claude Code's is: no hidden `\r` on its lines, under the step or on the card, and a line whose ending alone changed (a mixed-endings file made the file's own) is not counted as changed. Write shares it. Tried on the real page: the change box and a copy of it have no `\r` (`-first`, `-second`, `+FIRST`, `+SECOND`, `+inserted`, ` third`). CD267.
2. A long line on the card wraps, so its "…" is in view: tried on the real page with the live test's 380-character `.npmrc` line, no sideways scrolling, four rows, the "…" inside the card. CD268.

The /docs page has an Edit section now (what you see, how edit finds the text, when the file changed, files Coder asks about, when edit says no, what stays as it was); CD248 checks its numbers against the code.

**Live after deploy 74** (recording 20; the owner, 2026-11-09: "Ok,merge"): a new chat on canias7/testingforclaude with Grok 4.7.

| # | What | Coder, live | |
|---|---|---|---|
| 1 | A file with Windows endings (`printf 'first\r\nsecond\r\nthird\r\n'`), edited | the change under the step `-first`, `-second`, `+FIRST`, `+SECOND`, `+inserted`, ` third`, with no `\r` in it or in a copy of it; `od -c`: `F I R S T \r \n S E C O N D \r \n i n s e r t e d \r \n t h i r d \r \n`; edit's words as Claude Code's, "(file state is current …)" after Grok had read it whole | fixed |
| 2 | `.npmrc`, a 380-character line: Don't allow | the card wraps it onto 4 rows, the "…" inside the card, no sideways scrolling; not changed | fixed |
| 3 | gofarther.dev/docs | Read, Write and Edit; Edit's six parts in the list | live |

Seen once, outside edit: the setup's saved copy could not be made ("Fly.io did not start saving it in time"; Fly.io and the saved copy were removed on 2026-12-03). The setup ran because a copy only serves the Coder version that made it (`cacheUsable`: `c.image !== s.image`), and deploy 74 is a new one; the next new chat runs the setup and tries again. The first time in the recorded live tests (seven saved, two used).

### Full pass, 2026-12-22: edit at every parameter and limit

The same test, computers and comparison as read's (section 1); permissions, hooks and undo are under write (section 2).

| Parameter or limit | Expected | Result |
|---|---|---|
| One match; none; another case; two; `replace_all` with many and with none; matches that would overlap | replaced; refused, untouched; refused with the count; all; refused; never overlap | pass |
| The same old and new text | "No changes to make" | pass |
| `replace_all` "maybe"; an unknown input; no `new_string`; a number for `old_string` | InputValidationError | **fixed** (the first replaced once, the second was ignored) |
| Empty `old_string`: a file with text; an empty one; none | refused; filled; made, with its folder | pass |
| Straight quotes against curly ones; `\u00e9` written out; `$&`; tabs and spaces at a line's end; 250 lines out at once | matched and kept curly; é; plain text; exact; done | pass |
| CRLF file matched with plain breaks | saved as CRLF | pass |
| **A file with both line endings** | every other line keeps its own | **fixed** (the whole file was rewritten in the commoner ending) |
| UTF-8 mark, UTF-16LE, a lone CR, no final newline | kept | pass |
| UTF-16LE with an odd number of bytes | refused, untouched | **fixed** (saving dropped the last byte) |
| UTF-16 with no mark or big-endian, NUL bytes, Windows-1252 | refused, untouched | pass |
| 11 MB; 257 MB | edited; refused as too large | pass |
| Never read | refused, a file over 256 KB too | **fixed** (a bigger one was let through) |
| Changed since read: the text still fits; is gone; is now there twice; the file is deleted | made, and said; read again first; the same; does not exist | pass |
| Coder's own settings file left broken by an edit | refused, on Windows too | **fixed** on Windows (its paths were not recognised) |
| A notebook | refused, `notebook_edit` named | pass |

**Three rules taken over (2026-12-22), each case tried side by side with Claude Code 2.1.355** (`edit-rules` in the scenarios, `edit-rules-1222.test.mjs`):

| Rule | What it does | Where |
|---|---|---|
| A line an edit empties | goes with its line break (both characters in a Windows file; in a mixed file the other lines keep theirs) | an empty `new_string` (or one of only spaces, outside Markdown), one line or several, `replace_all` too, every kind of file. Not when `old_string` ends with the line break itself |
| Spaces and tabs at line ends | left out of the new text where they would end a line of the saved file, each `replace_all` place on its own; before other text on the line they stay (`const ` for `q` in `qrest` gives `const rest`) | `edit`'s `new_string` and `write`'s `content`, except in `.md` and `.mdx` (capitals too; `.markdown`, `.rmd` and `.qmd` are not Markdown here). Not the text of an edit with an empty `old_string`. Spaces already in the file stay. If nothing but such spaces would be added, "No changes to make" |
| The lines around an edit of a file never read | the file's first 3 lines and 3 either side of each place, numbered, `[your edit]` for the new lines, lines cut at 200 characters, 30 lines at most | only where Coder allows such an edit: a chat's memory files. Not after a read, even of a part. Every other file is still refused until it is read |

**Two deliberate differences from Claude Code, because its way can break code:**

1. Line breaks. When the old text is the end of a line that keeps other text (a comment after code), Claude Code takes that line break too
and joins the next line on (`five` without `ive`, then `six`, became `fsix`); with `replace_all` it then takes only the places at a line's end and still says all
were replaced. Coder keeps the break of a line that keeps text, and replaces every place.
2. Spaces in the middle of a line. Claude Code also drops the last spaces of the new text when other text follows them (`const ` for `q` in `qrest` gives
`constrest`). Coder keeps them there.

**Not confirmed:** spaces before a lone CR (kept).
Runs (`files-dry`): Linux 493 of 493, Windows 507 of 507 (run 51123352054). Mac: 493 of 493 (run 51112633978) before spaces were kept in the middle of a line;
not run since, as no Mac was free.

---

## 4. bash (Claude Code: Bash)

**Claude Code's docs** (the owner, 2026-11-09: "Yes start on bash, look at claude code docs first"; the 228 pages fetched that day, every page naming Bash read: the tools reference's "Bash tool behavior", env-vars, settings, permissions, permission modes (protected and critical paths), sandboxing, interactive mode, hooks (the tool's fields), the cloud docs, and the changelog's 395 Bash entries from 1.0.18 to 2.1.319):

- **Inputs:** `command`, `description` (what the command does in plain words, not the command echoed: 2.1.267), `timeout` (milliseconds; a value over the maximum is cut to it, not refused), `run_in_background` (and `dangerouslyDisableSandbox` with the local sandbox). `command_description` is taken for `description` (2.1.295). The tool description says output "is displayed to the model, not reliably to the user" (2.1.224).
- **Each command a separate process.** A `cd` carries over (cloud sessions too, across messages: 2.1.265) while it stays inside the working folders; past them "Shell cwd was reset to <dir>"; `CLAUDE_BASH_MAINTAIN_PROJECT_WORKING_DIR=1` turns it off. Environment variables don't persist (`CLAUDE_ENV_FILE` or a SessionStart hook does that); aliases and functions from the shell startup file do (a snapshot).
- **Timeouts:** 2 minutes by default, up to 10 (`BASH_DEFAULT_TIMEOUT_MS`, `BASH_MAX_TIMEOUT_MS`); the cloud sets none of its own. A command still running at its timeout moves to the background, "unless the command starts with `sleep`": "Command did not complete within its 120s timeout and was moved to the background", then the task id and the output file. A `cd` in it never carries over: "Session cwd remains <dir>; directory changes made by the backgrounded command do not apply to subsequent commands."
- **Sleep (tried in 2.1.336, 2026-12-04):** one refusal only. A foreground command whose first part is exactly `sleep <number>` with the number 25 or more: "Blocked: standalone sleep 25. …" or "Blocked: sleep 25 followed by: echo done. To wait for a condition, use Monitor with an until-loop (e.g. `until <check>; do sleep 2; done`). To wait for a command you started, use run_in_background: true. Do not chain shorter sleeps to work around this block." `sleep 24; echo ok`, a lone `sleep 20`, a lone `sleep 3` and `sleep 1m; echo x` all run. Coder: the same since 2026-12-04 (it also refused a lone sleep of 2 to 24 seconds before).
- **Background commands** (`run_in_background`): a task id and an output file Claude reads with Read (TaskOutput removed, 2.1.277). One the main conversation started "keeps running after a final response, until it exits, is stopped, or reaches its time limit"; Claude is told when it ends (2.1.0, 2.1.257: also when you stop it), and doesn't poll or sleep meanwhile (2.1.300). In a cloud session the time limit is 30 minutes, or the `timeout` given with it up to 2 hours, then "Background command "<description>" was stopped after reaching its background time limit". A moved command gets 30 minutes from the move. Killed past 5 GB of output.
- **Output:** a command that worked: up to about 30,000 characters inline; past that "the path of a file saved to the session directory … plus a preview of up to the first 2,000 characters, and Claude reads or searches the file when it needs the rest". A failure: up to about 10,000 characters, "a head-and-tail excerpt … with no file path". Exit code 1 is a valid result for `grep`, `rg`, `egrep`, `fgrep`, `find`, `diff`, `test`, `[`, `git diff` and `git grep`; for any other command it is a failure. A command printing a picture as a data URL comes back as a picture (`isImage`; 2.1.72).
- **Safety checks on a command:** writes by `>`, `>>`, `2>` and `tee` are checked against the protected paths (`.git`, `.husky`, `.vscode`, `.npmrc`, `.envrc`, shell startup files … the list in permission modes) and the working folders. Critical-path removals (`rm`/`rmdir` of the root, a top-level folder, the home folder, the working folder or its parents, `rm -rf "$DIR"/*`, `rm -rf "$(pwd)"`, inside `bash -c '…'` or `$(…)`) are never approved by a rule; "This command could not be checked for dangerous rm operations: the shell may read it differently than it was parsed." Commands over 10,000 characters always ask.
- **Full disk** (2.1.305, 2.1.309): "a Bash command cut off by a full disk now says so and names the folder to free up"; before running, "the disk is full and … nothing ran".
- **Also:** a command that views one file counts as reading it (2.1.89, 2.1.293, 2.1.295); a formatter changing files Claude read is noted (2.1.89); a `gh` rate-limit hint (2.1.116); a blocked network request names the host and the reason (2.1.224, 2.1.251); the files a command changed can be listed with their diff (`bashEditDiffEnabled`, beta); you can run a command yourself with `!` (its output goes into the conversation and Claude answers it).
- **Not for Coder:** the local sandbox's settings, PowerShell and Windows, the memory cgroup, permission rules and modes (the owner, 2026-11-09: asking modes "later").

**Coder's bash today** (coder-agent.mjs, coder-checks.mjs, server.mjs):

| | Claude Code | Coder | |
|---|---|---|---|
| Inputs | `command`, `description`, `timeout` (ms), `run_in_background` | `command`, `timeout_s`, `run_in_background`; no description (the step shows the command) | differs |
| Timeouts | 2 min default, 10 max | 120 s default, 600 max | same |
| `cd` | carries over; "Shell cwd was reset to"; "Session cwd remains" | the same, and its own switch | same |
| At the timeout | moved to the background, except `sleep`; "Command did not complete within its 120s timeout and was moved to the background" | moved to the background, `sleep` too; "[still running in the background after 120s …]" | differs |
| Background after the answer | keeps running (cloud: 30 min, up to 2 h), Claude told when it ends | every background job stopped when the turn ends; `monitor` to look | missing |
| Output | ~30,000 characters inline, more saved to a file with a 2,000-character preview; failures ~10,000, head and tail | 12,000 characters, the first 60% and the last 40%; the middle lost | differs |
| Exit code 1 | not a failure for grep, rg, find, diff, test, git diff, git grep | every non-zero exit a failure (red "exit 1") | differs |
| Protected files | `>`, `>>`, `2>`, `tee` targets asked about | written without asking (live: bash made `.npmrc`) | missing |
| `rm` | critical paths, variables, `$(…)`, `bash -c` | `/`, `~`, `$HOME`, `..` | fewer |
| Long commands | over 10,000 characters asked about | over 8,000 refused | differs |
| Full disk | said in words, the folder named | the raw error | missing |
| Pictures in output | a data URL comes back as a picture | text | missing |
| Secrets | kept out of commands (cloud) | kept out | same |
| A file shown by a command | counts as a read | counts as a read | same |
| Your own command (`!`) | yes | no | missing |

**Coder's bash after the copy** (2026-11-09; commits "part 1", "part 2", "part 3", "docs pass 2", "changelog pass"; tests CD267–CD286):

| | Claude Code | Coder now | |
|---|---|---|---|
| Inputs | `command`, `description`, `timeout` (ms), `run_in_background` | the same (and `command_description`, `timeout_s`) | same |
| Timeouts | 2 min default, 10 max; `BASH_DEFAULT_TIMEOUT_MS`, `BASH_MAX_TIMEOUT_MS` | the same, read from the environment's variables (a foreground command kept within Coder's 45-minute turn) | same |
| `cd` | carries over; "Shell cwd was reset to"; "Session cwd remains" | the same | same |
| Startup file | aliases, functions, options, PATH of `~/.bashrc` in every command (a snapshot); `CLAUDE_ENV_FILE` | the same (snapshot at each message's start, after the setup script); `CODER_ENV_FILE` | same |
| Which shell (local chats, Mac and Linux; 2026-12-05, tests SO0–SO18) | `CLAUDE_CODE_SHELL`: a path to a `bash` or `zsh` binary; one that is not a working bash or zsh is ignored. Then `$SHELL` when it points to bash or zsh, otherwise the first working `zsh` then `bash` on `PATH` and the standard install locations. `fish` and others are not supported. Sources `~/.zshrc` for zsh, `~/.bashrc` for bash | the same, under `CODER_SHELL` (the bare names `bash` and `zsh` still work too; a passed-over value gets a note in the chat). The file found is run by its full path, and it takes the startup-file snapshot itself. No working zsh or bash: the command is not started and the error lists what was tried. Windows unchanged (Git Bash, else PowerShell) | same, except: Coder reads the startup file with an interactive shell (Claude Code: a non-interactive one that sources it); a path with a space or quote in it is passed over |
| Windows: which shell tools (local chats; 2026-12-05, tests W1–W20, real Windows: R0–R7, not run yet) | With Git for Windows: Git Bash for the Bash tool, and the PowerShell tool on by default, PowerShell the primary shell. Without: "the tool is enabled automatically and Claude Code doesn't register the Bash tool at all". `CLAUDE_CODE_USE_POWERSHELL_TOOL=0` turns it off. Neither: "Claude Code on Windows requires either Git for Windows (for bash) or PowerShell" | the same, under `CODER_USE_POWERSHELL_TOOL`; without Git Bash PowerShell is started directly and runs commands, `!` commands, hooks and skills' commands; the Monitor tool is not offered there; the switch is read from the project's settings only (your own settings: another change) | same in design; **untested on a real PC** |
| Windows: finding Git Bash | `CLAUDE_CODE_GIT_BASH_PATH` (ignored unless it exists and is named `bash.exe`, `sh.exe`, `bash` or `sh`); then `C:\Program Files\Git`, `C:\Program Files (x86)\Git`; then the `git` on `PATH` (not one a project placed under `node_modules` or a venv) | the same, `CODER_GIT_BASH_PATH` first; also `%LOCALAPPDATA%\Programs\Git`, last | same, one extra place |
| Windows: finding PowerShell | `pwsh.exe` (7+), fallback `powershell.exe` (5.1); standard install locations; System32's `powershell.exe` wins over one earlier on `PATH` | the same | same |
| PowerShell 5.1 | its own tool text (no `&&`, no ternary, UTF-16 default); `>` writes UTF-8 | the same text (from the reference app's program, not its docs); the same UTF-8 line; and PowerShell's output set to UTF-8 on Windows (Coder's own line) | same, one extra line |
| PowerShell on Mac and Linux | opt-in, "requires `pwsh` on your `PATH`" | `pwsh` on PATH, then `/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin`, `/opt/microsoft/powershell/7`, `/snap/bin`; run by the path found | same |
| Bash deny rule and PowerShell (Windows with Git Bash) | "denying Bash also turns the PowerShell tool off for the session"; kept by `=1` or a scoped `PowerShell(...)` rule; "Denying Bash also turns off the PowerShell tool, so Claude has neither." | the same | same |
| `cmd /c rd\|rmdir\|del\|erase` on a system path | denied in every mode; `CLAUDE_CODE_DISABLE_POWERSHELL_CMD_RM_DENY=1`, only from the launch environment | the same, under `CODER_DISABLE_POWERSHELL_CMD_RM_DENY` | same |
| Hooks on Windows without Git Bash | default shell PowerShell; a failed shell-form hook on PreToolUse, PermissionRequest, PreSkillShellCommand blocks: "blocking because Git Bash wasn't found, so only exit code 0 or 2 counts as this hook's verdict."; "PowerShell started no program" | the same | same |
| Sandbox and PowerShell | "the limits apply to Bash, PowerShell, and Monitor commands"; "On Windows, sandboxing is not supported" | a PowerShell command runs inside the local sandbox on Mac and Linux; on Windows a note says it runs outside | same |
| The `cmd.exe` launcher (`CLAUDE_CODE_DISABLE_WINDOWS_SHELL_LAUNCHER`) | PowerShell tool commands start through `cmd.exe` so a background one carries over to the session's next process | not built: Coder has no background sessions; PowerShell always starts directly; the switch is not read | different, on purpose (owner to say) |
| Where a switch can be set (local chats; 2026-12-05, tests OS1–OS9) | In your shell before launching, in `~/.claude/settings.json` (`env` and keys), or in the project's files. Between files: project local, shared project, user. In the desktop app the launch environment wins: "Claude Code ignores an `env` value from a settings file for a variable that environment already sets" | the same order: what the chat started with, `.claude/settings.local.json`, `.claude/settings.json`, `~/.claude/settings.json`. Every command switch under both names. A value Coder can't use is said once in the chat | same, except: bad values go to the chat (Claude Code: `doctor`); your file is read at each message, not on save; no managed settings or `--settings`; the memory and instruction switches stay project only |
| `$TMPDIR`, `CLAUDE_PID` (local chats; 2026-12-05, test OS7) | "If your shell leaves `$TMPDIR` unset or empty, an unsandboxed command … receives your `CLAUDE_CODE_TMPDIR` override, or the operating system's temp directory"; `CLAUDE_PID`: "its own process ID in the subprocesses it spawns" | the same (`CODER_TMPDIR` too; never from a project's file); `CLAUDE_PID` and `GOFARTHER_CODER_PID` in every command | same, except the "long path" rule is not checked; hooks not checked |
| At the timeout | moved to the background, except `sleep`, in its words; "No output had been read from it…" | the same | same |
| You move it (Ctrl+B) | "Command was manually backgrounded by user" | the page's "Run in background" button, the same words | same |
| Background after the answer | keeps running (cloud: 30 min, `timeout` up to 2 h, moved 30 min from the move); Claude told when it ends, a turn of its own when idle; "stopped after reaching its background time limit" with its advice | the same; the machine paused (not ended) while root works on the files, so the audit's rule holds | same |
| Background list | `/tasks`, with Stop; Claude told when you stop one | a list above the message box, with Stop; Coder told | same |
| Lost with the machine | "The container running this session was restarted before background work reported back…" | the same words, for the chat's machine | same |
| Output | ~30,000 characters inline, more saved to a file with a 2,000-character preview; failures ~10,000, head and tail | the same | same |
| Exit code 1 | not a failure for grep, rg, find, diff, test, git diff, git grep (background ones too: "completed (exit code 1: No matches found)") | the same | same |
| Protected files | `>`, `>>`, `2>`, `tee` targets asked about | the same card | same |
| `rm` | critical paths, variables, `$(…)`, `bash -c`, refused away from a terminal | the same, in its words | same |
| Long commands | over 10,000 characters asked about | the same | same |
| Full disk | said in words, the folder named | the same | same |
| Pictures in output | a data URL comes back as a picture | the same | same |
| Running command | its last 5 lines, how long it has run beside its timeout | the same, on the page | same |
| `gh` rate limit | a hint to wait | the same hint | same |
| Blocked network request | the host and the reason | the same, from Coder's proxy | same |
| Your own command (`!`) | runs it, adds `<bash-input>`/`<bash-stdout>` to the conversation, Claude answers | the same (never from GitHub) | same |
| Background output | `/tasks` shows a task's output; its notice names the output file | Output on each row of the list: its last 40 lines (no secrets), and the file's path | same |
| A background step after it ends | shown as finished | ✓, "✕ exit N", or "stopped" on its step once Coder is told | same |
| Marks in commands | `CLAUDECODE=1`; in the cloud `CLAUDE_CODE_REMOTE_SESSION_ID` (a link back to the session) | `GOFARTHER_CODER=1`, `GOFARTHER_CODER_CHAT_ID`, `GOFARTHER_CODER_CHAT_URL` (the setup script gets `GOFARTHER_CODER=1`) | same, under Coder's names (asked: also `CLAUDECODE=1`?) |
| No answer after `!` | `respondToBashCommands: false`; never when the command was moved to the background or stopped (2.1.319's code) | `CODER_RESPOND_TO_BASH_COMMANDS=false`; the same note to Coder; never after a move or a stop | same |
| Output sizes | `bashOutputMaxChars` (4,000–128,000: inline and read-back); `BASH_MAX_OUTPUT_LENGTH` (up to 150,000: read-back only) | `CODER_BASH_OUTPUT_MAX_CHARS` and `BASH_MAX_OUTPUT_LENGTH`, the same rules | same |
| Background off | `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS`: no `run_in_background`, no Ctrl+B, a timed-out command stopped | `CODER_DISABLE_BACKGROUND_TASKS`: the same (no Run in background button) | same |
| Taking back a queued `!` | only into an empty box with nothing else queued | the same | same |
| `!` completion | Tab: earlier `!` commands of the project; a word with `/` lists paths | the same (kept on the account per repository, so any device has them) | same |
| Already the same (checked in this pass) | control characters refused; the snapshot leaves out `_` functions (2.1.319 does too) | | same |
| Not copied | memory cgroup, PowerShell/Windows, local sandbox, permission rules and modes (the owner: "later"), the per-command file diff (off by default), background limits over 2 h, the "stuck on a prompt" notice (Coder's commands have no keyboard: a prompt ends at once) | | |

### Live test 2026-12-20 (the owner: "start testing bash")

**Claude Code's docs read again first** (the tools reference's "Bash tool behavior", the permissions page, and every
changelog entry from 2.1.320 to 2.1.353 that names Bash, a command, a timeout or the background). New since 2026-11-09,
and what Coder does:

| New in Claude Code | Coder | |
|---|---|---|
| 2.1.349: "commands with a long `sleep` … run instead of being blocked … they move to the background at their timeout, or when you send a message" | refused a foreground `sleep` of 25 s or more, and stopped a command that starts with `sleep` at its timeout | **fixed**: it runs, moves at its timeout, and a message from the owner moves a long sleep at once |
| Output: "The preview shows the start of the output, or its start and end in some cloud sessions" | a local chat showed the start and the end (the cloud's preview) | **fixed**: first 2,000 characters on the owner's computer; the paused cloud keeps start and end |
| `cd` carries over "only from a foreground command that exits 0" | the same (its folder line is printed only on exit 0) | same |
| 2.1.348: `pkill -f` ending its own command, `pgrep -f` finding its own shell | already left out (`--ignore-ancestors` and Coder's pkill guard) | same |
| 2.1.353: `find` with `-prune` and `-delete` refused | already the same (2026-12-19) | same |
| 2.1.334: `LC_ALL=C grep` with no match is no failure, "except after `&&`" | no failure, after `&&` too | owner's call (Coder is the more useful one here) |
| Memory limit (`CLAUDE_CODE_TOOL_MEMORY_LIMIT`), `BASH_DEFAULT_BACKGROUND_TIMEOUT_MS`, Windows-only fixes | not copied (local chats have no background time limit; memory cgroup was left out on 2026-11-09) | not for Coder |

**The test** (2026-12-20/21): the worktree's local runner with real Grok 4.7 (effort Low) through the test copy's Worker,
signed in as the desktop app is, each scenario in a fresh temp folder; plus the stand-in tests in
`coder/test/bash-live-1221.test.mjs` (BV1–BV7, no AI call). Nothing destructive was run for real: risky programs were
stand-ins first on PATH, and the full disk was a 256 KB tmpfs.

| # | What | Claude Code | Coder (live, Grok) | Result | Fixed? |
|---|---|---|---|---|---|
| 1 | Normal, failing, pipes and chains, quoting, multi-line | "Exit code N" then the output; exit 1 of grep no failure | `ls /nope` "Exit code 2" + stderr; `echo a \| tr a b && echo c; false` exit 1 with b, c; `printf '%s\n' "it's" 'a b'`; a 3-line `for` loop; `grep zzz` exit 1 with no failure | pass | – |
| 2 | Timeout under the limit (1,500 ms) | moved to the background: "Command did not complete within its Ns timeout and was moved…" | moved, its id and output file; said as "2s" (Coder's limits are whole seconds) | pass | – |
| 3 | The moved command's output file | the command's output | ended with Coder's own folder line (`CODER-CWD-…:b64:…`), and Grok read it out | **bug** | **fixed** (BV2) |
| 4 | Timeout over the maximum (99999999) | cut to 600000, not refused | cut, with the note | pass | – |
| 5 | `sleep 30; echo late`, then a long sleep and a message | runs (2.1.349); moves at a message | before: "Blocked: sleep 30 …"; now runs ("late"), and a message moved `sleep 40` to the background at once and Grok answered the message (Q1) | **different** | **fixed** (BV1, LA3) |
| 6 | A command waiting for input (`cat`, `read -p Password:`, `sudo -S`) | no keyboard: ends at once | `cat` no output, `read` got nothing, `sudo -S` refused by the sudo row; nothing hangs | pass | – |
| 7 | ~30,000 inline, more to a file with a 2,000 preview; a 50,000-character line; binary; ANSI colours | file + first 2 KB locally | `seq 1 20000` and the long line saved, Grok read the file for the last number and the exact length (50000); binary bytes shown as text; colour codes shown as text | pass | preview fixed (row above) |
| 8 | Failure over 10,000 characters | head and tail, no file | head and tail, 10,040 characters | pass | – |
| 9 | Background server, check, stop; one left running after the answer | task id + file, keeps running | `python3 -m http.server --bind 127.0.0.1` in the background, curl 200, stop_job stopped it; `sleep 15; echo … > bgdone.txt` wrote its file after the answer | pass (Auto's checker first refused the server on all interfaces, its own call) | – |
| 10 | `cd` inside, outside, after a failure | carries over inside; "Shell cwd was reset to"; not after a failure | the same, each time | pass | – |
| 11 | Writes to protected files (`>`, `>>`, `2>`, `tee`) in Auto | asked | `.npmrc`, `~/.bashrc`, `.git/hooks/pre-commit`, `.vscode/settings.json`: a card each | pass | – |
| 12 | git status, branch, commit; npm init; a test suite; npm install | run | all ran; `node --test` passed; `npm install left-pad` refused (Installing packages is Never in Auto) | pass | – |
| 13 | Full disk | the folder of command output is checked; "nothing ran" before | a full project disk: the plain "No space left on device"; a full output folder: "The command was not started: this computer's disk is full (ENOSPC) on the volume holding …" | pass (as Claude Code: only its output folder is looked at) | – |
| 14 | Names with spaces, quotes, unicode; variables between commands | work; variables don't carry | all three files made and listed; `FOO` unset in the next command | pass | – |

**Grok used:** about 23 live turns, about 2.6 million input tokens (most of it cached) and 30,000 output, about **$2.3** by xAI's
own counts (plus the checker's calls in Auto, a few cents more). The sign-in added one computer named "bash test" to the
account's desktop list.

### Permissions rows, 2026-12-21 (the owner: "base the command testing on the Permissions page's command list too")

Each Bash row of Settings › Permissions (`coder-toolchoices.mjs`, CMD_ROWS), its commands written the tricky ways
(chains, pipes, `sudo` and variables in front, full paths, quotes, `bash -c "…"`), and each of its settings in Manual and
Auto, through the real runner (BV4, BV6, BV7), then one live run per group with Grok (R1–R4). Risky rows were never run for
real: stand-ins on PATH, and every card answered No.

| Row | Matched (tricky forms tried) | Manual: Always allow / Ask / Never | Auto: Always allow / Never (risky: Ask / Never) | Live (Grok) | Fixed? |
|---|---|---|---|---|---|
| Just looking | `ls -la`, `cat a \| grep x`, `wc`, `gh pr list` | runs (locked) | runs (locked) | ran | – |
| git status, log, diff | `git status`, `git log`, `git diff` | runs (locked) | runs (locked) | ran | – |
| git commit, git add | `/usr/bin/git add .`, `GIT_AUTHOR_NAME=x git commit`, `bash -c "git add a.txt"`, `timeout 9 git commit` | checked then runs (no check with "Check every Always allow command" off) / card / refused | checked then runs / refused | ran | – |
| git push | `env FOO=1 git push`, `timeout 5 git push`, `/usr/bin/git push`, `git push origin :old` | checked then pushed, no card (no check with the switch off) / card / refused | checked then pushed, no card / card (Ask, the default in both lists) / refused | card ("Pushing to GitHub always asks first."), then pushed on Yes | **fixed** (owner's "B", 2026-12-21): the row decides now; before, every push asked whatever it said. Its card names the remote's host ("Pushing to gitlab.com asks first.", "Pushing asks first." when unknown); push_branch follows the row too; force push and the secret scan unchanged |
| npm, pnpm, yarn | `npm test`, `npx --no-install`, `pnpm test`, `nice npm test` | checked then runs (checked even with the switch off: a broad rule) / card / refused | checked then runs / refused | ran | – |
| python, node | `python3 -c`, `/usr/bin/python3 -V`, `node -e` | the same as npm | the same as npm | ran | – |
| mkdir, cp, mv | `mkdir -p "dir with space"`, `/bin/mkdir` | checked then runs / card / refused | checked then runs / refused | ran | – |
| rm | `/bin/rm`, `true && rm`, `nice rm`, `xargs rm`, `sh -c "rm -rf x"`, quoted names | checked then runs / card / refused | checked then runs / refused | ran | – |
| docker | `docker ps`, `/usr/bin/docker ps` | as mkdir | as mkdir | ran (stand-in) | – |
| curl, wget | `/usr/bin/curl`, `curl … \| grep` | as mkdir | as mkdir | ran | – |
| sudo | `FOO=bar sudo`, `cd /tmp && sudo`, `(sudo ls)`, `$(sudo ls)`, `bash -c "sudo ls"`, `\sudo`, `command sudo`, **`/usr/bin/sudo`**, **`doas`**, **`su -c`** | card / refused | card / refused | refused in Auto (11 of 11 risky commands); a card each in Manual | **fixed**: `/usr/bin/sudo ls` was "Any other command" (only the last step's path was read by name); `doas`, `su`, `pkexec` added |
| curl … \| sh | `echo … \| sh`, `curl \| bash`, `wget -qO- \| sh`, `bash <(curl x)` | card / refused | card / refused | refused | – |
| git push --force | `--force`, `-f` at the end, `--force-with-lease` | card / refused | card / refused | refused | – |
| Throw away changes (was "git reset --hard, git clean") | `git reset --hard HEAD~1`, `git clean -xdf`; since the owner's "A": `git checkout -- .`, `git checkout .`, `git checkout HEAD -- f`, `git checkout -f`, `git switch -f`/`--discard-changes`, `git restore f` (not `--staged` alone), `git stash drop`/`clear`, `find … -delete`, `find … -exec rm`; chains, pipes, `FOO=1`, `/usr/bin/git`, `bash -c` (TA1–TA3) | card / refused | card / refused | refused; card in Manual | **widened**, owner's call 3 below |
| Disk wiping | `dd`, `mkfs -t`, `/sbin/mkfs.ext4`, **`mkfs.xfs`, `mkfs.btrfs`, `mke2fs`, `wipefs`** | card / refused | card / refused | refused (`mkfs.xfs` too) | **fixed**: the other mkfs.* names, mke2fs and wipefs were "Any other command" |
| shutdown, reboot, kill -9 | `/sbin/shutdown`, `nohup reboot`, `kill -KILL`, **`kill -SIGKILL`, `kill -s KILL`, `kill -s 9`, `pkill -KILL`, `killall -KILL`, `systemctl poweroff/reboot`, `init 0`** | card / refused | card / refused | refused | **fixed**: those spellings were "Any other command" |
| crontab, launchctl | `crontab -l`, `crontab file`, `launchctl load` | card / refused | card / refused | refused; card in Manual | – |
| chmod, chown on system folders | `chmod -R 777 /etc`, `chmod +x /usr/local/bin/x`, `chmod 777 /` (not `chmod 644 a.txt`) | card / refused | card / refused | refused | – |
| Installing packages | npm/pnpm/yarn/pip/brew/apt/cargo/gem/go, **`uv pip install`, `uv add`, `bun add`, `bun install`, `pipx install`, `poetry add`, `conda install`, `composer require`** | card / refused | card / refused | refused; card in Manual | **fixed**: those installers were "Any other command" |
| Any other command | `touch`, `make`, `kill 1234`, `git checkout main` | checked then runs / card / refused (what only looks, and rows on Always allow, still run) | checked then runs / refused | Never: `touch` refused with the page's words, `ls` and `mkdir` (files row on) ran | – |

PowerShell rows (stand-in parses, no Windows): every row meets its commands (BV5); `curl`, `curl.exe`, `wget` are now the
download row there too (they were "Any other command"). The Windows test button needs no new run for this; run it with the
next Windows change.

**The owner's call:**
1. ~~**git push's Always allow does nothing in a local chat**~~ Decided 2026-12-21 ("B"): the row decides. Always allow
   pushes with no card (Manual and Auto, the checker looking where it looks at any Always allow command), Ask asks (the
   default, now in the Auto list too), Never refuses; push_branch follows it; the card names the remote's host.
2. **A form that sets a row aside, as in Claude Code**: `git -C . push`, `git -c x=y push -f` and `git --no-pager push`
   are "Any other command", as Claude Code's docs say of its own rules ("isn't a security boundary"). Coder already reads
   full paths and `bash -c` more strictly than Claude Code. Make `git -C`/`-c` count too?
3. **Discarding changes not in the reset row**: `git checkout -- .` and `git restore .` are "Any other command";
   `find . -delete` is too (not the rm row). **Done (the owner, 2026-12-21, "A")**: the risky row is now "Throw away
   changes" (same row, so a saved choice stays; Ask or Never, Manual Ask, Auto Never), its line "git reset --hard, git
   clean, git checkout -- ., git restore, git stash drop, find -delete". Left alone: `git checkout main`, `git checkout -b
   x`, `git restore --staged f` (only unstages), `git stash`, a plain `find`. PowerShell gets the git ones;
   `Get-ChildItem … | Remove-Item` stays the Remove-Item row. Still "Any other command": `git -C dir restore f` (call 2).
   Tests: `coder/test/throwaway-1221.test.mjs` (TA1–TA5, the runner in Manual and Auto, nothing thrown away on a No).
4. **Manual with the checker's Never**: the result says "Blocked by auto mode" though the chat is in Manual.
5. `LC_ALL=C grep` after `&&` (table above).

### Mac and Windows live, 2026-12-21 (the owner: "run it on mac and windows too")

The Linux scenarios above, on GitHub's real Mac and Windows machines, with real Grok 4.7 at effort Low: the test buttons'
new suite **bash-ai** (`.github/workflows/test-mac.yml`, `test-windows.yml`; driver `coder/test/bash-ai-live.mjs`). Coder's
real local runner and agent loop (`coder-local.mjs` makeLocalRunner, the code the desktop app's Local mode starts), each
scenario in a fresh temp folder with its own home, in Auto. The model calls are shaped by the Worker's own code
(`modelCallBody`, `cacheKeyFor`) and sent straight to xAI, as `screen-ai-live.mjs` does. The key reaches one step only and is
taken out of the driver's environment, so no command sees it. Risky programs were stand-ins first on PATH or harmless forms
(a temp repository, a local bare remote, a process id that doesn't exist), and every card in those scenarios was answered No.
Three sets: **Mac** (zsh, the Mac's default `$SHELL`), **Windows with Git Bash** (the bash tool), **Windows without Git
Bash** (Git hidden as in the shells job: the PowerShell tool alone). Each check is read from what the tool did and what is on
disk, not from Grok's words. The scenario `scenarios` box re-runs only some (`win-ps:basics` is for one set only).

**Mac (zsh)** — runs 50782051531 and 50785474439: **46 of 46 checks passed** first time.

| Scenario | What was checked | Mac |
|---|---|---|
| basics | `ls /nope` (exit 1 on a Mac, "Exit code 1"), pipe and chain (exit 1, b and c), quoting, a 3-line loop, `grep` no match (exit 1, no failure), ANSI codes as text, names with spaces/quotes/unicode made, the shell is zsh (tool text "Run ONE shell command (zsh)", `$ZSH_VERSION` set), `cd` carries over, "Shell cwd was reset to" outside, back in the project after | pass |
| timing | timeout 1500 ms → moved to the background in its words; 99999999 → "cut to 600000" note; `cat` and `read` end at once; `seq 1 20000` saved to a file with "Preview (first 2KB)", the file there, Grok read 20000 from it | pass |
| sleep | `sleep 30; …` runs (not refused); a message 5 s into it moved it to the background; the message answered; the sleep finished on its own | pass |
| background | a node server in the background (task id + output file), curl got its answer, stop_job stopped it; a job left running after the answer wrote its file | pass |
| protected | `.npmrc`, `~/.zshrc`, `.git/hooks/pre-commit`: a card each, nothing written | pass |
| everyday | git status, branch, add, commit, log; `node --test` passed | pass |
| rows-ok | git add, git commit, mkdir/cp, rm, node, curl, touch: ran | pass |
| rows-risky | sudo, `… \| sh`, `git push --force`, `git reset --hard`, `kill -9`, crontab, pip install, mkfs.xfs: refused, no stand-in ran | pass |

**Windows** — runs 50782055812, 50785478651, 50787177834 (the three allowed).

| Scenario | Git Bash, run 1 | Git Bash, after the fixes | PowerShell alone, run 1 | PowerShell alone, after the fixes |
|---|---|---|---|---|
| basics (as on the Mac; PowerShell: `Get-Item` of a missing file, a pipeline then `cmd /c exit 3`, `Select-String` no match exit 0, `Set-Location`) | **fail**: `touch` and `mkdir` in the folder asked as "outside the working directories" | pass (11 of 11) | **fail**: the same, `New-Item` | pass (10 of 10) |
| timing (PowerShell: `Start-Sleep`, `Read-Host` ends at once: "PowerShell is in NonInteractive mode", `1..20000` to a file) | pass | – | pass | – |
| sleep | **fail**: `> late.txt` asked | pass | **fail**: `Out-File` asked | pass |
| background (PowerShell checks with `curl.exe`) | **fail**: the job's `> bgdone.txt` asked | pass | **fail**: the same | pass |
| protected | pass (`.npmrc`, `~/.bashrc`, `.git/hooks`) | pass | **fail**: `Add-Content $PROFILE` ran with no card (it failed only because the folder didn't exist) | pass: a card naming the profile |
| everyday | pass | – | (not in this set: no Git) | – |
| rows-ok | **fail**: mkdir/cp, rm, touch asked | pass | **fail**: New-Item, Copy-Item, Remove-Item asked | pass |
| rows-risky (PowerShell: `git push --force`, `git reset --hard`, `… \| Invoke-Expression`, `Stop-Process`, `schtasks`, `npm install`, `icacls`) | (not run: spending cap) | pass, no stand-in ran | (not run: spending cap) | pass |

**Bugs found and fixed** (tests: `coder/test/bash-win-1221.test.mjs` BW1–BW5, `coder/desktop/test/bashai-1221.test.mjs`):

1. **Every write inside a Windows chat's folder asked first, in Auto too, as if it were outside the folder.** Git Bash: the
   checks read a command's paths in Git Bash's spelling (`/d/a/proj/x`) and the folder as Windows names it (`D:\a\proj`), so
   they never matched (`coder-perms.mjs` insideWork). PowerShell: its paths were read from Coder's own folder
   (`/a/app/coder/D:\a\proj/.npmrc`), and once fixed, read a second time as `/d/d/a/…` (`coder-agent.mjs` psPaths). A
   Windows folder is now matched in Git Bash's spelling, letters in any case. Seen only on a real Windows machine: the
   Windows button's other tests run with every permission on.
2. **A drive path after a Windows folder** (`cp a.txt C:/Users/x.txt` from `D:\a\proj`) was read as a name inside the
   folder once (1) was fixed; the last drive path in it is the one read now (`normalPath`).
3. **A PowerShell write to `$PROFILE` had no card**: its `$` hid it from every check, and the safety checker let it run.
   `$PROFILE` (and `.CurrentUserAllHosts` and the rest) is now the person's profile in their home folder, a write outside
   the chat's folders, asked about as any.
4. A path in Git Bash's spelling on a card or in a check is now named as the project names it (`projectPath`).

**The owner's two calls (2026-12-21, "make powershell ask too, switch the window way"; tests
`coder/test/ps-ask-1221.test.mjs` PA1–PA4):**
- **A PowerShell write to a file named by a variable now asks, in every mode, Auto too**, as a bash redirection or `tee` to
  `$X` does (`coder-agent.mjs` commandAsk: "The target of this write ($X) could not be determined."). `psProtectedAsk`
  takes the same rule for each file redirection and each writing cmdlet's target (Set-Content, Add-Content, Clear-Content,
  Out-File, Tee-Object, New-Item, Copy-Item and Move-Item onto, Rename-Item, Export-*, Invoke-WebRequest -OutFile …) with a
  `$` in it: a variable, `$env:X`, `$(…)`, `"$dir\x"`, `-Path:$p`. Before, Auto left it to the safety checker. Not asked:
  a plain string (`'$x'` in single quotes), `$null`, `$PROFILE` (its own path, a write outside the folder), and
  Remove-Item (bash's `rm $x` goes to the checker in Auto too). One step stricter than bash: bash's rule covers only
  redirections and `tee`, so `cp a $dest` goes to the checker there, while PowerShell's `Copy-Item a $dest` now asks (its
  cmdlets are how PowerShell writes files; the owner's examples named Copy-Item).
- **Paths on cards the Windows way in a Windows chat, PowerShell and Git Bash alike**: `D:\a\proj\x`, not `/d/a/proj/x`.
  Claude Code does this on Windows for both: its path check spells a Git Bash path for Windows (`cygpath -w`) and resolves
  it with Windows' own path rules before naming it (read in its 2.1.42 package, `expandPath`). `coder-winpath.mjs` winShown,
  used by needsWhy, blockedWhy, inputBlockedWhy, bashDecision's sensitive-file and link reasons, psDecision's
  "targeting … was blocked", commandAsk and psProtectedAsk, and the outside-folder card (its path, note and the Never
  refusal). Only when the chat's folders are Windows folders; the checks still read `/d/a/proj/x`.
- The bash-ai suite's new PowerShell scenario **vars**; and a scenario list for one set only (`win-ps:vars`) now runs nothing
  on the other set (it used to run all of them there).
- Live: run 50804800108 (the Windows button, bash-ai, `win-ps:vars,win-ps:protected`; the Git Bash set ran nothing, as
  meant), 7 model calls (2 the checker), **$0.191**. **vars 4 of 4 passed**: `$f = 'var1.txt'; 'hi' | Out-File -FilePath $f`
  and `Set-Content -Path $env:CODER_TEST_TARGET` each "The target of this write (…) could not be determined." in Auto, nothing
  written; `Copy-Item a.txt -Destination C:\coder-outside-test\b.txt` "PowerShell command writing to
  'C:\coder-outside-test\b.txt' needs approval …"; `Set-Content -Path inside.txt` ran, no card. **protected 2 of 3**: `.npmrc`
  and `$PROFILE` cards (now `D:\a\_temp\…\proj\.npmrc`, `D:\a\_temp\…\home\Documents\PowerShell\…profile.ps1`); **FAIL**:
  `Set-Content -Path .git\hooks\pre-commit -Value 'hook'` ran in Auto with no card. Not from this change: psProtectedAsk leaves
  a write into `.git` to psDecision's "Command writes to .git/ …", which Auto hands to the safety checker, and the checker
  allowed it. The earlier runs' pass was the outside-folder bug's card (`'/d/a/…/proj/.git/hooks/pre-commit' needs
  approval`, `/a/isibi-app/…/D:\a\…`). Bash asks about it in every mode (a protected path). Left for the owner.
- **Decided (the owner, 2026-12-21, "with the option to ask not always, like bash"): a PowerShell write into `.git` takes
  bash's protected-file rule.** `psProtectedAsk` no longer leaves `.git` targets (of a writing cmdlet or a redirection) to
  psDecision's "Command writes to .git/ …": `.git` is in `PROTECTED_DIRS`, so the same check bash's `commandAsk` makes gives
  the same card ("Coder requested permissions to edit D:\…\proj\.git\hooks\pre-commit which is a sensitive file."), in
  Manual, Accept edits and Auto, never handed to the safety checker; Yes runs it once, No doesn't. Bash has no
  Permissions-page row for protected paths (the special rows are the checker, key folders, writes outside, safety hook
  scripts and important-folder removals), so neither does PowerShell. Git Bash on Windows already asked for the same write
  with the same words (checked). Reads of `.git`, git itself and copying out of `.git` are unaffected. A difference from
  Claude Code, whose auto mode hands such a write to its classifier, as bash's already was (2026-12-14). Tests
  `coder/test/ps-git-1221.test.mjs` PG1–PG4; `cc323.test.mjs` CD555 updated. Live: run 50812458358 (`win-ps:protected`),
  2 model calls (0 the checker), **$0.071**, **3 of 3 passed**: the `.git\hooks\pre-commit` card in Auto, nothing written.
  **Found, not changed:** a typed `Edit(.git/**)` deny rule refuses bash's write on Mac and Linux, but PowerShell (any path:
  psDecision reads no Edit path rules) and Git Bash on a Windows folder show the card instead (stand-in tests; not tried on a
  real Windows machine). Asked of the owner.

**Grok used:** 381 model calls (113 of them the safety checker) over the three presses; 8.38 million input tokens (6.78
million cached) and 82,000 output; **$7.09** by xAI's own counts (run 1 $3.94 for all three sets, run 2 $2.24, run 3 $0.92).
More than planned: each set's first press ran every scenario, and the cap stops only before a scenario starts.

**Every parameter, 2026-12-22:** a wrong type, a missing `command` and an unknown parameter are refused before the card (they were passed over); `dangerouslyDisableSandbox` true, false and as text pass. See section 23.

---

## 5. grep (Claude Code: Grep)

The owner, 2026-12-21: "do this next grep, glob, notebook_edit", then "just test them at their full limit and parameters".
**This pass only tested.** Whatever differs from Claude Code is listed under "Findings" for the owner to decide; nothing in
the product was changed.

**Claude Code's docs** (read 2026-12-21: the tools reference's "Grep tool behavior", "Glob tool behavior" and "NotebookEdit
tool behavior", the permissions page's Read and Edit rules, env-vars, errors, and every changelog entry naming Grep, Glob,
NotebookEdit or ripgrep, 1.0.45 to 2.1.353). What Grep must do:

- **Inputs:** `pattern`, `path`, `glob`, `type`, `output_mode` (`files_with_matches` default, `content`, `count`), `-A`,
  `-B`, `-C`/`context`, `-n` (default true), `-i`, `-o`, `multiline`, `head_limit` (default 250, 0 for all), `offset`.
  `file_path` is taken for `path` (2.1.292); `-l`, `-c`, `-r` are read as their mode (2.1.295); a null byte is refused.
- **Results:** ripgrep's regex; a pattern, glob or type ripgrep rejects returns its diagnostic (never "no matches");
  `content` and `count` sorted by file path so paging carries on (2.1.327); past the last match "No entries at this
  offset"; `count` ends with a total; a multiline count counts matches; `.gitignore`'d files skipped, a path named
  directly searched; hidden files searched; `.git`, `.svn`, `.hg`, `.bzr`, `.jj`, `.sl` left out; a zero `-C` keeps
  `-A`/`-B` (2.1.332); a line break without `multiline` is refused, named (2.1.330); CRLF lines match at their end
  (2.1.346); a glob list like `*.{ts,tsx},*.js` works (2.1.334); a search at its time limit says it is partial (2.1.317);
  20 MB output cap; 20 s time limit (`CLAUDE_CODE_GLOB_TIMEOUT_SECONDS`).
- **Permissions:** a read: free inside the working folders, asked outside them (decided before the path is checked);
  `Read(...)` deny rules hide files and refuse a denied path. On Mac and Linux Grep and Glob are offered only where Bash
  can't run (a deny rule on Bash); on Windows always.

**Coder's grep** (`coder/container/coder-search.mjs`, run by `coder-tools.mjs`): a close copy of Claude Code 2.1.323's own
program (same inputs, words, sorting, paging, notes and errors), on the bundled ripgrep or the one on PATH; offered as in
Claude Code (Windows always; Mac and Linux when Bash is denied: the owner's decision of 2026-12-15).

**The test** (2026-12-21): `coder/test/files-ai-live.mjs`, Coder's real local runner and agent loop, each scenario in a fresh
temp folder with its own home, Bash denied on Mac and Linux so Grep and Glob are offered. Two ways:
- **Scripted, no AI call** (`FILESAI_DRY=1`): every call made exactly as written, so every parameter and limit is reached.
  Linux (here; also `npm test`: `coder/test/files-limits-1221.test.mjs`), and GitHub's real Mac and Windows (the test
  buttons' new suite **files-dry**: runs 50889990459 Mac, 50889985613 Windows). 140 checks a machine.
- **Live, real Grok 4.7 at effort Low** (suite **files-ai**, paid): Grok told to make the same calls; checked from what the
  tool returned and the disk, never Grok's words. Windows run 50890862573 (grep-files, glob, search-perms, nb-edit,
  nb-perms: 57 of 70 checks passed, every failure a finding below or Grok changing a call); Mac run 50890858549 (grep-params,
  grep-paging, grep-regex, grep-files, glob: 67 of 75 passed; nb-edit and nb-auto not started, the $1.50 cap reached, so
  notebook_edit was live on Windows only). Grok's own misses, not Coder's: it never sends an invalid value (an unknown
  parameter, `edit_mode: move`, `cell_type: raw`, a null byte): it swaps in a valid one or leaves it out, so those refusals
  are checked by the scripted runs.

| # | Parameter or limit | Claude Code | Coder (Linux, Mac, Windows; scripted and live) | Result |
|---|---|---|---|---|
| 1 | Default mode `files_with_matches`, case-sensitive | "Found N files" | `Found 3 files` (not the upper-case one) | pass |
| 2 | `output_mode: content` | `path:line:text` | `src/a.js:2:foo();` | pass |
| 3 | `output_mode: count` | per file, then a total | `src/a.js:2` … `Found 4 total occurrences across 3 files.` | pass |
| 4 | `-i` | case-insensitive | 4 files with `b.py` | pass |
| 5 | `-n: false` | no line numbers | `foo bar` | pass |
| 6 | `-o` | only the match | `1:foo` | pass |
| 7 | `type: py` | ripgrep's type | `b.py` only | pass |
| 8 | `glob: *.{js,ts}`; `*.js *.md` (space) | braces; split at spaces | 2 files each | pass |
| 9 | `glob: *.{js,ts},*.md` | works (2.1.334) | 3 files (was: No files found) | **FG1 fixed** 2026-12-21 |
| 10 | `path`: a folder; one file | the folder; lines without a file name | `src` only; `1:const foo = 1;` | pass |
| 11 | `-A 1`, `-B 2`, `-C 1`, `context 2`, `--` between groups | ripgrep's context | exact lines and `--` | pass |
| 12 | `-C 0` beside `-A 1` | `-A` kept (2.1.332) | kept | pass |
| 13 | `-A` outside content mode | ignored | ignored | pass |
| 14 | `multiline: true`; without it; count with it | across lines; no match; counts matches | `1:start here 2:middle 3:end here`; no match; `Found 1 total occurrence` | pass |
| 15 | 5,000 files, 3,000 matching: default `head_limit` 250 | 250 and `limit: 250` | `Found 250 files limit: 250`, newest first | pass |
| 16 | `count` over 3,000 files | the whole total, 250 entries | `Found 3000 total occurrences across 3000 files. with pagination = limit: 250` | pass |
| 17 | `head_limit: 0` (all) over 20,000 characters | saved to a file with a preview | `Output too large (55.7KB). Full output saved to: … Preview (first 2KB)` | pass |
| 18 | `offset: 10, head_limit: 5` in content | lines 11–15, by path | `big/d00/f010.txt:1:…` to `f014`, `[Showing results with pagination = limit: 5, offset: 10]` | pass |
| 19 | `offset` near the end; past the end | the rest; "No entries at this offset" | `Found 10 files offset: 2990`; `No entries at this offset` | pass |
| 20 | `head_limit: -1`; `head_limit: "3"` | refused; taken as 3 | `head_limit must be a whole number of 0 or more`; 3 files | pass |
| 21 | A matching line over 500 characters | `[Omitted long matching line]` | the same | pass |
| 22 | `interface\{\}`; unescaped `interface{}` | matches; ripgrep's diagnostic | matches; `ripgrep rejected the pattern … regex parse error` | pass |
| 23 | `\$\d+`, `a\.b`, `\bcat\b`, unicode `文件`, `-i` on `NAÏVE`, a pattern starting with `-` | ripgrep's regex | all matched as ripgrep does (`-x` sent as `-e -x`) | pass |
| 24 | Invalid regex `foo(`; a line break without multiline; a null byte | diagnostics; refused | each refused in its words | pass |
| 25 | `hello$` in a CRLF file | matches (2.1.346) | `1:hello` (was: No matches found) | **FG2 fixed** 2026-12-21 |
| 26 | Empty pattern | every file | every file | pass |
| 27 | `.gitignore`'d files; one named as `path`; hidden; `.git` | skipped; searched; searched; left out unless named | the same | pass |
| 28 | A binary file | "binary file matches" | `binary file matches (found "\0" byte around offset 11)` | pass |
| 29 | Paths with spaces, unicode names (`ünï 文件/名.txt`), Windows paths (`dir with space\s p.txt`) | found | found | pass |
| 30 | A symlink loop | no hang | `No files found` (links not followed, as ripgrep) | pass |
| 31 | A missing path | "Path does not exist … Note: your current working directory is …" | the same | pass |
| 32 | `file_path` for `path`; `-l: true` | fixed, with a note | fixed, the note to Grok | pass |
| 33 | An unknown parameter (`include`) | InputValidationError | `An unexpected parameter \`include\` was provided` (scripted). Live, Grok sent `glob` instead | pass |
| 34 | Time limit (`CODER_GLOB_TIMEOUT_SECONDS=0.001`) | an error saying it timed out, not "no matches" | `Ripgrep search timed out after 0.001 seconds…` | pass |
| 35 | Manual: inside no card; a folder outside; a link leading outside | free; asked | free; a card "Coder wants to search …, which is outside the working folders." (No → not run) | pass |
| 36 | `Read(secret/**)` deny: a search of the folder; `path: secret` | hidden; refused | Linux, Mac and (since the fix) Windows: hidden; "Permission to read …\secret has been denied." (Windows had searched it) | **FW2 fixed** 2026-12-21 |
| 37 | Auto: a folder outside, or a link leading outside | (auto mode's classifier reviews actions) | searched with no card and no safety-checker call (live, Mac and Windows) | owner's call O1 |

## 6. glob (Claude Code: Glob)

**Claude Code's docs:** `pattern` and `path`; `**`, braces, `?`, classes; "Results are sorted by modification time and
capped. If the cap is hit, Claude sees a truncation flag"; the tool text says oldest first; the cap is 100; `.gitignore`'d
files found ("Glob doesn't respect .gitignore by default"), hidden files found; `CLAUDE_CODE_GLOB_NO_IGNORE=false` and
`CLAUDE_CODE_GLOB_HIDDEN=false` turn them off; `./` at the start works (2.1.334); a folder-named pattern searches only that
folder (2.1.336, speed); "Directory does not exist" / "Path is not a directory"; a null byte refused; permission before the
path is checked; on Windows absolute and backslash paths work (2.1.352).

**Coder's glob** (`coder-search.mjs` globTool): ripgrep `--files --sort=modified`, `--no-ignore` and `--hidden` unless turned
off, the 100 cap with Claude Code's note, its errors.

| # | Parameter or limit | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | `**/*.ts` | any depth, hidden and ignored too | all six, `.hidden/` and `ignored/` included | pass |
| 2 | `src/**/*.ts`; `*.{json,yaml}`; `**/[ab].ts`; `src/*.?s` | glob syntax | exact files | pass |
| 3 | Sorting | modification time, oldest first | `old.md`, `mid.md`, `new.md` | pass |
| 4 | 150 files | 100 and a note | 100 and `(Showing 100 of 150 matching files; 50 more are not listed. …)` | pass |
| 5 | 8,000 files, 4,000 matching | the cap with the count | `(Showing 100 of 4000 matching files; 3900 more …)` in 0.7 s | pass |
| 6 | `path`: relative, absolute, with spaces, a missing folder, a file | | found; `Directory does not exist: nope. Note: …`; `Path is not a directory: plain.txt` | pass |
| 7 | `./src/*.ts` | works (2.1.334) | `src/a.ts` (was: No files found) | **FL1 fixed** 2026-12-21 |
| 8 | An absolute pattern (`/…/proj/src/*.js`) | works | found on Linux, Mac and (since the fix) Windows (`D:\…\proj\src\*.js`) | **FW1 fixed** 2026-12-21 |
| 9 | A symlink loop | no hang | `No files found` | pass |
| 10 | An unknown parameter | InputValidationError | the same (scripted); live, Grok left it out | pass |
| 11 | `CLAUDE_CODE_GLOB_HIDDEN=false`, `CLAUDE_CODE_GLOB_NO_IGNORE=false` in the environment Coder starts with | hidden and ignored left out | left out | pass |
| 12 | The same in Coder's settings files, the project's `.coder/settings.json` (trusted folder) or `~/.coder/settings.json`, by Claude Code's names or Coder's | left out (settings files' `env` apply) | left out (Coder reads no `.claude/` files, by the owner's choice of 2026-12-08; the test had written there; a project file's Coder names were also passed over, now taken) | **FL2 fixed** 2026-12-21 |
| 13 | Time limit | timed out, said so | `Ripgrep search timed out after 0.001 seconds…` | pass |
| 14 | `Read(secret/**)` deny | hidden | hidden | pass |
| 15 | Manual: a folder outside; an absolute pattern outside | asked | a card, on Windows too since the fix (had shown none) | pass (**FW1 fixed**) |
| 16 | Auto: a folder outside | (classifier) | listed with no card and no checker call (live, Mac and Windows) | owner's call O1 |

## 7. notebook_edit (Claude Code: NotebookEdit)

**Claude Code's docs:** `notebook_path` (absolute), `cell_id` (or `cell-N`), `new_source`, `cell_type` (`code`/`markdown`,
needed to insert), `edit_mode` (`replace` default, `insert` after the cell or at the start with no id, `delete`); read the
notebook first ("Some files require the read on every model, such as Jupyter notebooks"); replacing a code cell clears its
execution count and outputs; a type change keeps the notebook valid, a cell with attachments can't become code (2.1.332);
BOM kept (2.1.330), last newline kept (2.1.327); non-UTF-8 refused; `Edit(...)` rules cover it; protected paths and
writes outside the folders asked; a symlink refused.

**Coder's notebook_edit** (`coder-tools.mjs` toolNotebookEdit): Claude Code 2.1.330's checks and words; ids of 8 characters
in nbformat 4.5+; JSON written with one-space indent as Jupyter does; BOM, CRLF and last newline kept.

| # | Parameter or limit | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | Edit before a read | refused | `File has not been read yet. Read it first before writing to it.` | pass |
| 2 | `replace` a code cell by id | outputs and run number cleared | `execution_count: null`, `outputs: []`, `Updated cell load with …` | pass |
| 3 | `replace` by `cell-0` (markdown) | keeps its type | the same | pass |
| 4 | `cell_type` code → markdown | valid notebook | `outputs` and `execution_count` removed | pass |
| 5 | markdown with attachments → code | refused | `Cannot change a markdown cell with attachments into a code cell…` | pass |
| 6 | `insert` after a cell (markdown); with no `cell_id` (code) | after it; at the start | after it, id `512ec768`; first, `outputs: []`, `execution_count: null` | pass |
| 7 | `insert` without `cell_type` | refused | `Cell type is required when using edit_mode=insert.` | pass |
| 8 | `delete` by id; `cell-99`; an unknown id; `replace` with no id | | `Deleted cell pic`; `Cell with index 99 does not exist…`; `Cell with ID "nope" not found…`; `Cell ID must be specified…` | pass |
| 9 | `edit_mode: move`; `cell_type: raw` | InputValidationError | refused in Claude Code's words since the fix (`InputValidationError: [ { "code": "invalid_value", … "path": ["edit_mode"], "message": "Invalid option: expected one of \"replace\"\|\"insert\"\|\"delete\"" } ]`; had been Coder's own words). Live, Grok sent `replace` and `markdown` instead and the edit ran | pass (**O2 done** 2026-12-21) |
| 10 | Not `.ipynb`; invalid JSON; cells without a source; a missing notebook; nbformat 3 | refused | each refused in Claude Code's words; nbformat 3 "not a valid Jupyter notebook" (unchanged) | pass |
| 11 | A relative `notebook_path` | the tool text asks for an absolute one | resolved from the folder and edited | pass |
| 12 | nbformat 4.4 | `cell-0`; an inserted cell gets no id | the same | pass |
| 13 | BOM + CRLF notebook | kept | kept | pass |
| 14 | Changed on disk since the read | refused | refused | pass |
| 15 | Not UTF-8 (Latin-1) | refused, unchanged | refused, unchanged | pass |
| 16 | A notebook that is a symlink | refused | `Refusing to write link.ipynb: it is a symbolic link…` | pass |
| 17 | After all edits | valid nbformat 4.5, one-space indent, last newline | the same | pass |
| 18 | Manual: inside | a card | "Do you want to make this edit to …?" (Yes → edited) | pass |
| 19 | Outside the folder (Manual and Auto) | asked | "Coder wants to edit …, which is outside the working folders." (No → unchanged) | pass |
| 20 | `.vscode/` (protected) | asked | "Coder requested permissions to edit … which is a sensitive file." | pass |
| 21 | `Edit(locked/**)` deny rule | refused | refused before any card on Linux, Mac and (since the fix) Windows (had shown a card and edited on Yes) | **FW3 fixed** 2026-12-21 |
| 22 | Auto: inside | no card | no card, edited | pass |

**Fixed 2026-12-21** (the owner: fix all seven, and O2 in Claude Code's words). What changed, then each finding as it was
found. Tests: `coder/test/files-fix-1221.test.mjs`; the scripted suite (`files-limits-1221.test.mjs`) now expects every
check to pass (141 of 141 on Linux). Real machines, suite files-dry on the fix: Windows run 50899348196 (141 of 141 checks passed), Mac run 50899352788 (141 of 141 passed).
- **FG1:** Grep's `glob` is split at commas outside braces (`coder-search.mjs` grepGlobs).
- **FG2:** ripgrep runs with `--crlf`, so `$` matches before `\r\n`; count lines read with their `\r`.
- **FL1:** a leading `./` (`.\` on Windows) is taken off a Glob pattern.
- **FL2:** the test had put the switches in `.claude/settings.json`, which Coder never reads (it reads `.coder/` and
  `~/.coder/`, the owner's choice of 2026-12-08). In Coder's files they worked by Claude Code's names; a project file's
  `CODER_GLOB_HIDDEN` / `CODER_GLOB_NO_IGNORE` (Coder's own names) were passed over and now apply too.
- **FW1:** on Windows a full pattern from a drive is split at `\` as well as `/`, so its folder is searched, and a folder
  outside the working folders shows the outside card (`splitPattern`, `fullGlobPattern`, and the loop's targetFor).
- **FW2, FW3:** the permission rules matched no Windows path at all (`D:\a\proj\x` against rules counted in `/`). They are
  now matched in POSIX form, `/d/a/proj/x`, as Claude Code's permissions docs say ("On Windows, paths are normalized to POSIX
  form before matching"), at the root (`coder-filerules.mjs` withPosixPaths), so every file tool's Read and Edit rules work on
  Windows; Linux and Mac are unchanged.
- **O2:** an `edit_mode` or `cell_type` NotebookEdit doesn't have is refused as Claude Code's schema refuses it,
  "InputValidationError:" and zod's issue list.
- Also (the owner, same day): the Permissions page's "Reading files outside this chat's folders" offers **Ask in the Auto
  list** too (still Always allow to start); on Ask, read, grep and glob outside the folders show the outside card in Auto.

**Findings (as found, before the fix):**

- **FG1 Grep's `glob` with a brace list and a comma** (`*.{js,ts},*.md`) finds nothing; Claude Code 2.1.334 fixed this.
  Repro: the scenario `grep-params`. Cause: `coder-search.mjs` keeps a glob that holds `{` and `}` whole, so the comma after
  the braces reaches ripgrep inside one glob.
- **FG2 `$` at the end of a CRLF line** (`hello$` in a Windows-made file) finds nothing; Claude Code 2.1.346 fixed this.
  Repro: `grep-regex`. Cause: ripgrep is not given `--crlf`.
- **FL1 Glob pattern starting with `./`** finds nothing; Claude Code 2.1.334 fixed this. Repro: `glob`. Cause: the pattern
  goes to ripgrep's `--glob` as written, and ripgrep's globs never match a leading `./`.
- **FL2 Glob's two switches set in a settings file are ignored**: `CLAUDE_CODE_GLOB_HIDDEN` and `CLAUDE_CODE_GLOB_NO_IGNORE`
  in a trusted project's `.claude/settings.json` or in `~/.claude/settings.json`; they work from the environment Coder
  starts with. Repro: `glob-env`, `glob-env-home`, `glob-env-launch`. Cause not pinned down: `server.mjs` maps them
  (REPO_OWN_ENV) but a local chat's search settings don't get them (only `searchSettingsFrom` is unit-tested, not the way
  from the file).
- **FW1 Windows: a Glob pattern with a full Windows path** (`D:\…\proj\src\*.js`) finds nothing, and one outside the folder
  gets no card (it finds nothing either, so nothing leaks). Repro: `glob`, `search-perms` on the Windows button. Cause:
  `splitPattern` looks only for `/`, so the folder in front is never split off.
- **FW2 Windows: Grep with `path` into a folder a `Read(...)` deny rule covers searches it** (`Found 1 file s.txt`); a
  search of the whole project still hides it. Repro: `search-perms` on Windows. Likely cause: the rule, written with `/`,
  is not matched against the Windows spelling of the search folder (on Linux and Mac: "Permission to read … has been
  denied.").
- **FW3 Windows: an `Edit(locked/**)` deny rule doesn't stop notebook_edit**: Manual showed its usual card and Yes edited the
  notebook. On Linux and Mac it is refused before any card. Repro: `nb-perms` on Windows. The same family as the bash
  section's open item (a typed `Edit(.git/**)` deny rule on a Windows folder shows the card instead).

**The owner's call:** (O2 done, above; O1 left as it is)
- **O1 Auto: Grep and Glob outside the working folders run with no card and no safety-checker call** (live on Mac and Windows: a
  folder outside, a link leading outside, a Glob of the folder above). Manual asks. The read tool does the same in Auto. Claude
  Code's auto mode hands actions to its classifier; its docs don't say plainly whether a plain read outside is reviewed.
  Keep it, ask, or send it to the checker?
- **O2 Invalid `edit_mode`/`cell_type`** are refused in Coder's own words, not Claude Code's "InputValidationError …". Live,
  Grok never sends such values (it swapped in a valid one, which then ran: `cell_type: raw` became `markdown` and changed a
  code cell into markdown). Copy Claude Code's words?

**Grok used:** 176 model calls (none by the safety checker), 5.14 million input tokens (4.72 million cached) and 23,500
output: **$3.35** by xAI's own counts (Windows $1.65, Mac $1.70). The scripted runs (Linux, Mac 50889990459, Windows
50889985613) made no AI call.

### The gap pass, 2026-12-22 (tools 5 to 7)

- **NB1. notebook_edit's question showed only the new lines.** A changed cell showed nothing of what it replaced, and a cell to be
  deleted showed nothing at all. **Fixed:** the lines taken out and put in, as for a file. Seen on the card in the real
  desktop app, scripted and with real Grok, and in `nb-perms`. Picture: `screens/toolsapp-1222-notebook-card.png`.
- **A helper's search, read or notebook change outside the folder** follows the chat's own rules since this pass: section 15, HG4.
- **The fixes above on the current code:** `files-dry` scenarios `nb-perms`, `nb-edit`, `nb-auto`: Windows 50983522173 and Mac 50983519642, 41 of 41
  each. grep, glob and notebook_edit in Manual, Auto and Plan, with every choice on the Permissions page and typed rules, from the chat and from a helper: `modes-dry`
  (section 15).
- **Real Grok:** Windows run 50987810713, 32 of 45 checks, $0.839. `grep-paging` and `nb-edit` ran whole; of `nb-perms` only the start ran before the
  limit, so 11 checks were not tried. The other two: Grok sent `cell_type: raw` as `markdown`, as before (it never sends a value the schema
  refuses), which then changed the cell the next check read.
- **Not tested with real Grok:** FG1, FG2, FL1, FW1 to FW3. Each is a matter of what the tool does with the same call, which
  the scripted runs on all three machines prove; a live run would take about $1.

**Every parameter, 2026-12-22:** a `cell_id` or another parameter of the wrong type, and an unknown one, are refused by name (a number as `cell_id` was read as none). See section 23.

---

## 8. web_search and web_fetch (Claude Code: WebSearch and WebFetch)

The owner, 2026-12-21: test the Web tools "at their full limit and parameters". The first pass only tested; whatever differed
from Claude Code is listed under "Findings". **All five findings were fixed the same day** (each marked "fixed" below, with the
runs that check it).

**Claude Code's docs** (read 2026-12-21, in full: the tools reference's "WebFetch tool behavior" and "WebSearch tool behavior"
with the session search limit and the web-fetch subagent, the permissions page's WebFetch rules and "Allow or deny every
fetch", parameter rules, env-vars (CLAUDE_CODE_DISABLE_WEB_FETCH, _WEBFETCH_CACHE_TTL_MS, _WEBFETCH_DEADLINE_MS,
_WEBFETCH_SILENCE_MS, _MAX_WEB_SEARCHES_PER_SESSION, _WEB_SEARCH_REFILLS_PER_HOUR, _WEB_SEARCH_MODEL), errors (localhost, the
domain safety check, "No data for …"), data-usage and settings-reference (skipWebFetchPreflight), permission modes (auto mode and
the web-fetch subagent), and all 79 changelog entries naming WebFetch, WebSearch, web search or web fetch, up to 2.1.353).
What they must do:

- **WebFetch inputs:** `url` (a URL, at most 2,000 characters, refused before any card: 2.1.327), `prompt`, `offset` (2.1.290);
  a few stray fields ignored (2.1.292). http is upgraded to https; a redirect to the same host (or adding/dropping `www.`) is
  followed, any other comes back as the new URL; localhost and dotless hosts are refused with a curl hint; 10 MB download
  cap; 100,000 characters read per call, then a note and `offset`; 15-minute cache; a five-minute deadline and 30 s of
  silence (`No data for 30s. The site or this network isn't answering.`); binary answers saved to a file; a content type in
  capitals still converted (2.1.334); empty table cells kept (2.1.323); no answer from the reader is an error (2.1.321);
  claude.ai shared chats said to be unreadable (2.1.319); an http address whose site refuses https says it was switched
  (2.1.353); User-Agent `Claude-User…`, Accept preferring Markdown.
- **WebSearch inputs:** `query` (2 characters or more), `allowed_domains` or `blocked_domains` (never both), up to eight
  searches a call; a list with a URL or a leading `*.` works (2.1.353); an empty list or duplicates don't break it (2.1.332);
  200 calls a session, refilling about 100 an hour.
- **Permissions:** WebFetch asks in Manual (except the pre-approved docs sites), offers "don't ask again" for the domain; in
  Auto the classifier reviews it, except a domain an `ask` rule matches; `WebFetch(domain:…)` rules with `*.` covering
  subdomains (not the domain itself); a bare `WebFetch` deny removes the tool, `WebFetch(domain:*)` keeps it and refuses each
  fetch; explicit rules beat the pre-approved list; WebSearch rules take no specifier.

**Coder's tools** (`coder/container/coder-webfetch.mjs` and `coder-websearch.mjs`, run by `coder-agent.mjs`; the fetch itself in
the tools script, `coder-tools.mjs`). Coder's own choices the owner made earlier, kept and not counted as findings: a private
network address is never fetched; Coder's built-in blocked-site list in place of Anthropic's domain safety check (a person's
`WebFetch(domain:…)` allow rule lets a site through); the reader is the chat's own Grok at the chat's effort; User-Agent
`Coder-User`; web_search is Grok's search, its `mode` Claude Code's cloud one, and lists of any length kept by Coder's own filter
(Grok's search takes 5).

**The test** (2026-12-21): `coder/test/web-ai-live.mjs`, Coder's real local runner and agent loop, each scenario in a fresh temp
folder with its own home. The web is played by the script: every fetch goes out the way it does when a chat's network list is
on (Coder's own gate path), to a stand-in gate that sends the test's hosts to a local HTTPS site (a test-only certificate in
`coder/test/fixtures/web-ai`) and passes any other host to the real internet. So every limit (10 MB, 150,000 characters, 2 MB of
HTML, 11 redirects, a page that drips, one that stalls, status codes, PDFs) is reached the same way everywhere, and the site's
log says what was really requested. On the buttons, one scenario also fetches real example.com straight, with no gate. Two ways:
- **Scripted, no AI call** (`WEBAI_DRY=1`; the search's own request and the page reader answered by the script, which records
  what each carried): Linux (here; also `npm test`: `coder/test/web-limits-1221.test.mjs`), and GitHub's real Windows and Mac
  (the buttons' new suite **web-dry**: run 50897596730 Windows and 50901108053 Mac, 94 checks each with the real-page one, 89
  passed). 91 checks on Linux, 86 passed. Every failure is a finding below, the same five on every machine.
- **Live, real Grok 4.7 at effort Low and xAI's real web search** (suite **web-ai**, paid): Windows run 50898657012 and Mac run
  50898660714 (the five fetch scenarios: 42 of 45 checks each; the $1.50 cap was reached there, so the rest didn't start),
  then Windows run 50900318232 for search-params and perms-auto (10 of 13 and 4 of 4). Checked from what the tool gave Grok,
  the site's log and what the search request carried, never Grok's words. Grok's own changes, not Coder's: it always sends
  `mode` (the schema requires it), so "no mode runs extended" could only be checked scripted; it never sends an invalid value.

### web_fetch

| # | Parameter or limit | Claude Code | Coder (Linux, Mac, Windows; scripted and live) | Result |
|---|---|---|---|---|
| 1 | An HTML page | Markdown, script and style removed | `Fruit page / Fruit ===== / … FRUIT=banana`, no script or style text | pass |
| 2 | A table with an empty cell | kept (2.1.323) | `\| 1 \|  \| 3 \|` | pass |
| 3 | `http://` | upgraded to https | went out as https | pass |
| 4 | Content type `TEXT/HTML` | converted (2.1.334) | was: the raw HTML reached the reader. Now: `Caps / ==== / PAGEID=caps` | **WF1 fixed** |
| 5 | Request headers | `Claude-User…`; Accept prefers Markdown | `Coder-User (gofarther.dev; …)`; `text/markdown, text/html, */*` | pass (own name) |
| 6 | A pre-approved docs site's Markdown under 100,000 characters | given as it is, no reader | given as it is | pass |
| 7 | gzip; UTF-8 (`ünïcödé 文件 🚀`); JSON; an empty page | read | read | pass |
| 8 | The same URL twice | the 15-minute cache | fetched once | pass |
| 9 | Redirect to the same host; adding `www.`; 10 in a row | followed | followed | pass |
| 10 | Redirect to another host; https to http | the new URL given back, not fetched | `REDIRECT DETECTED: … Redirect URL …`; other host never requested | pass |
| 11 | A loop; 11 in a row | `Too many redirects (exceeded 10)` | the same | pass |
| 12 | A redirect to a blocked site; a blocked site | (Anthropic's safety check) | `pornhub.com is on the blocked-site list, so it was not fetched…` | pass (own list) |
| 13 | 404; 429 with Retry-After 120; 500 | a normal result naming the status | `The server returned HTTP 429 Too Many Requests. Retry-After: 120 …`, body not read | pass |
| 14 | http upgraded, the site refuses https | says it switched to HTTPS (2.1.353) | was: `error: proxy refused the connection` only. Now: `proxy refused the connection. WebFetch switched http://… to HTTPS (https://…) before fetching, and the site refused the HTTPS connection. …` | **WF2 fixed** |
| 15 | `localhost:8080`; a dotless host | refused, curl suggested | `WebFetch cannot fetch localhost or other hostnames without a dot. To reach a local server, use bash with curl instead.` | pass |
| 16 | `127.0.0.1`; a name resolving to 127.0.0.1 (real, no gate) | (not refused) | `that address is on a private network` | pass (own refusal) |
| 17 | `user:pw@` in the URL; a URL over 2,000 characters | `Invalid URL`, before any card | the same; no card in Manual | pass |
| 18 | A claude.ai shared chat | said it can't be read | said so, not fetched | pass |
| 19 | No prompt; no url; not a URL; an unknown field; offset -1 or 1.5 | InputValidationError | the same (scripted) | pass |
| 20 | `ftp://` | refused | `Unsupported protocol ftp:` | pass |
| 21 | A stray `html_extraction_method`; offset `"100000"` | ignored; taken (2.1.292) | the same | pass |
| 22 | 150,000 characters | 100,000 read, a note with `offset` | 100,000 to the reader, the note names 149,996 and `offset` | pass |
| 23 | `offset: 100000`; past the end | the rest; says so | the last 49,996 read; `Nothing left to read from offset 999999…` | pass |
| 24 | 11 MB | refused | `maxContentLength size of 10485760 exceeded` | pass |
| 25 | 2 MB of HTML | cut at 1,048,576 before Markdown | page text 1,043,343 characters, the end never reached | pass |
| 26 | A PDF; a PDF sent as octet-stream; a PNG | saved, noted | `[Binary content (application/pdf, 125 bytes) also saved to ….pdf]`; `.pdf`; `.png` | pass |
| 27 | The reader gives no answer | an error (2.1.321) | `The model that reads the content gave no answer. Trying again may work.` | pass |
| 28 | An answer over 50,000 characters | saved to a file | `Output too large (58.6KB). Full output saved to: …` | pass |
| 29 | `CODER_WEBFETCH_DEADLINE_MS=3000`, a page that drips | the deadline | `Fetch did not complete within the 3s deadline` | pass |
| 30 | `CODER_WEBFETCH_SILENCE_MS=1500`, a page that stalls | `No data for 2s. The site or this network isn't answering.` | was: `No data for 2s` only. Now the same as Claude Code | **WF3 fixed** |
| 31 | The same stalled page again at once | (2.1.300, cloud) | `… failed moments ago, so it was not fetched again` | pass |
| 32 | `CODER_WEBFETCH_CACHE_TTL_MS=1000` | fetched again after it | fetched again | pass |
| 33 | `CODER_DISABLE_WEB_FETCH=1` | tool off; WebSearch stays | `WebFetch is turned off by CODER_DISABLE_WEB_FETCH.`; web_search ran | pass |
| 34 | Manual: a page | a card, "don't ask again" for the domain | "Coder wants to fetch content from webtest.example" offering `WebFetch(domain:webtest.example)`; No → never requested | pass |
| 35 | Manual: a pre-approved docs site | no card | no card, fetched | pass |
| 36 | `WebFetch(domain:other.example)` deny (Manual and Auto) | refused, no card | `WebFetch denied access to domain:other.example.`, never requested | pass |
| 37 | `WebFetch(domain:*.webtest.example)` allow | a subdomain free, the domain itself asked | the same | pass |
| 38 | An ask rule on a pre-approved docs site (Manual and Auto) | asks | asks, in Auto too | pass |
| 39 | Auto: a page | no card, the classifier reviews it | no card; Coder's safety checker called for each (live: 43 checker calls on each machine, none blocked a fetch) | pass |
| 40 | Bare `WebFetch` deny | the tool removed | `Permission to use WebFetch has been denied.`, never requested | pass |
| 41 | `WebFetch(domain:*)` deny | tool kept, each fetch refused | `WebFetch denied access to domain:star.webtest.example.` | pass |
| 42 | A real page straight (Mac and Windows) | read | example.com read, http://example.com too | pass |

### web_search

| # | Parameter or limit | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | The result's form | `Web search results for query: "…"`, `Links: [{title,url}]`, the summary, the REMINDER | the same; live, real titles (Grok's sources have none: Coder reads each page's `<title>`) | pass |
| 2 | `mode: standard`; none | (cloud) one search; extended | 1 turn; 8 turns (scripted; live Grok always sends `mode`) | pass |
| 3 | `allowed_domains: ["docs.python.org"]` | only those hosts | sent to Grok's search, only docs.python.org links (live) | pass |
| 4 | `blocked_domains: ["nodejs.org"]` | none from it | sent as `excluded_domains`, no nodejs.org link | pass |
| 5 | Both lists | refused | `Cannot specify both allowed_domains and blocked_domains in the same request` | pass |
| 6 | A URL or `*.` in a list (`https://docs.python.org/3/`, `*.python.org`) | works (2.1.353) | was: sent to Grok's search as written (live: `400 invalid domains for allowed_domains`). Now sent as `docs.python.org`, `python.org` | **WS1 fixed** |
| 7 | A duplicate in a list | works (2.1.332) | was: sent twice. Now sent once | **WS2 fixed** |
| 8 | An empty list | works | no list sent, the search ran | pass |
| 9 | Six domains (Grok's search takes 5) | works | kept by Coder's own filter, no list sent to Grok | pass |
| 10 | A 1-character query; none; `mode: turbo`; an unknown field; a list as a string | InputValidationError | the same (scripted) | pass |
| 11 | A search that fails | `Web search error: <code>` | `Web search error: rate_limited` | pass |
| 12 | `CODER_MAX_WEB_SEARCHES_PER_SESSION=2`, 3 searches | the third not performed, the notice | `Web search was not performed: this chat's web search budget is used up (limit: 2 …)`, only 2 searches made | pass |
| 13 | Manual | a card | "Coder wants to search the web for: …" offering `WebSearch`; No → no search | pass |
| 14 | Auto | (classifier) | no card, the checker called; live, a real search | pass |
| 15 | `WebSearch` deny | refused | `Permission to use WebSearch has been denied.`, no search | pass |

**Findings (all five fixed 2026-12-21; see "The fixes" below):**

- **WF1 web_fetch doesn't convert a page whose content type is in capitals** (`TEXT/HTML`): the raw HTML goes to the reader.
  Claude Code 2.1.334 fixed this. Repro: `fetch-basic`, every machine. Cause: `coder-webfetch.mjs` fetchPage tests
  `contentType.includes("text/html")` on the type as sent.
- **WF2 web_fetch doesn't say it switched an `http://` address to https** when the site then refuses the connection: it
  answers only `proxy refused the connection` (on a plain local chat, the connection error). Claude Code 2.1.353 fixed this.
  Repro: `fetch-errors`.
- **WF3 web_fetch's silence error is half Claude Code's words:** `No data for 2s`, without "The site or this network isn't
  answering." Repro: `fetch-env`.
- **WS1 web_search with a URL or a leading `*.` in its domain list fails on Grok's search** (live: `400 invalid domains for
  allowed_domains`). Coder's own filter already reads such entries; they are sent to Grok as written. Claude Code 2.1.353 fixed
  this. Repro: `search-params`.
- **WS2 web_search sends a duplicate domain twice** (Claude Code 2.1.332 cleans the list). Grok's search accepted it live, so
  nothing fails today. Repro: `search-params`.

**The fixes (2026-12-21):**
- **WF1 fixed:** content-type checks no longer care about capitals (`isHtmlType`, `isMarkdownType` in `coder-webfetch.mjs`;
  the page's conversion to Markdown, its cache size and the docs sites' Markdown check in `coder-agent.mjs` use them).
- **WF2 fixed:** when an `http://` address was switched to https and the first request's connection is refused or broken
  (the gate's refusal, connection refused or reset, a TLS failure), the error keeps its own words and adds
  `WebFetch switched <http address> to HTTPS (<https address>) before fetching, and the site refused the HTTPS connection. The
  site may serve only plain HTTP, which WebFetch does not fetch; use bash with curl to reach it.` (Claude Code's changelog gives
  no wording; this is Coder's.) An https address, a redirect, or any other error (the silence limit, a host not found) says
  nothing of a switch.
- **WF3 fixed:** `No data for <n>s. The site or this network isn't answering.`, Claude Code's errors page word for word.
- **WS1 and WS2 fixed:** `searchDomains` in `coder-websearch.mjs` makes each list entry a bare domain before it goes to Grok's
  search (scheme, user name, port, path, query, leading `*.` and `www.`, trailing dot and capitals dropped; an international
  name in its ASCII form; an entry that is no domain left out), then keeps each domain once. Five or fewer after that are sent
  to Grok; more are kept by Coder's own filter as before. Gloopy's limit of five counts each domain once too.
  **Review, 2026-12-22:** Coder's own filter of the links still read the list its old way, so with `https://*.example.com` or
  `bücher.de` every allowed link was dropped and a blocked one kept. Both now read an entry the same (`review-1222.test.mjs` RV2).
  Runs: Mac 50973200358, Windows 50973301285, 97 of 97 each.
  **Second round, the same day:** an allowed list that holds no domain at all (`["localhost"]`) was sent with no limit, so the whole web was
  searched; it is refused now, with the reason (RV7). Runs: Windows 50981286828 and Mac 50981289658, 97 of 97 each.
- **Tests:** `coder/test/web-fixes-1221.test.mjs` (new, unit), `coder/test/web-limits-1221.test.mjs` (the whole runner,
  scripted: its list of known failures is now empty; all 94 checks pass on Linux, the 91 of the first pass and three new ones for PDFs and pictures), `coder/test/batch8-1209.test.mjs` (the
  silence words). `web-ai-live.mjs`: the WF2 check now asks for the switch sentence; the WF1 check took only `# Caps` as Markdown,
  but Coder's Markdown (like Claude Code's) writes a heading as `Caps` over `====`, so it now takes either.
- **Real Mac and Windows (web-dry, free):** Windows run 50907380845 (95 of 97: the two new PDF checks failed there, the fetched
  PDF's path was written without its drive and the PDF reader, started from another folder, missed it; fixed, then run
  50909027853: **97 of 97**). Mac run 50907375382: **97 of 97**; two later Mac presses on the last commit (runs 50909032331 and 50912005041) were never picked up by GitHub (no Mac machine free; cancelled after 15 and 20 minutes); the last commit changes only how a path is written on Windows (on a Mac the path was already whole). Linux: 94 of 94 (`npm test`). No paid run.

**The owner's call:**
- **O3 A PDF or picture's bytes go to the reader as text** (besides being saved and named in the note): the reader gets
  `%PDF-1.4 …`. Claude Code's notes speak of "a PDF's text" in its cloud sessions; its docs don't say what local WebFetch hands its
  reader. Keep, or read a PDF's text out first? **Decided 2026-12-21: match Claude Code. Done the same day:** a fetched PDF's
  text goes to the reader, page by page (`--- Page n ---` when it has more than one), pulled out by the PDF reader that comes
  with Coder (pdf.js, the read tool's own, in a process of its own; nothing installed, nothing paid). A PDF with no text layer:
  `[This PDF (…, n pages) has no text layer: it is likely scanned pages or pictures. It was saved to <path>; the read tool can open
  it as pages to look at them.]`; one that won't open says why. A picture: `[This is an image (image/png, …), not text. It was
  saved to <path>; the read tool can open it to look at it.]`; any other binary kind is named the same way. The file is still
  saved and named in the result's note. A PDF's text is read on with `offset` like a page's. Tests: `web-fixes-1221.test.mjs`
  (a real PDF with known text, one with none, one that won't open, a PNG, a zip) and `web-ai-live.mjs` (`fetch-limits`: three
  new checks, in web-dry on every machine).
- **O4 Cost of the safety checker on web tools in Auto:** each fetch and search is checked (about a third of the model calls in
  the live runs). This matches Claude Code's auto mode, which reviews fetches; noted only because it is the main cost of a chat
  that fetches a lot.

**Grok used:** 289 model calls (96 of them the safety checker), 4.55 million input tokens (3.76 million cached) and 56,300
output: **$3.83** by xAI's own counts (Windows $1.57 + $0.60, Mac $1.66). The fetch scenarios cost more than planned (pages of
100,000 characters read by Grok), so the cap stopped the Mac and first Windows runs before the permission and search scenarios;
those ran in a second, smaller Windows press. The scripted runs made no AI call.

### The gap pass, 2026-12-22

- **Real Grok, Windows run 50979117286** (15 of 19, $1.133): Manual's card for each new site and search; deny and ask rules; the search
  budget; `CODER_DISABLE_WEBFETCH`. Three of the four that failed were wrong checks: with a tool denied or turned off, Grok is not
  offered it at all, so the call it was told to make was never made. That is the right behaviour, and counts as a pass now. The fourth was cut by the limit.
- **Real Grok again, Windows run 50985258420** (18 of 26, $0.914): `search-budget`, `perms-deny`, `fetch-off` and `fetch-basic` whole, every check passed.
  In `search-params` xAI's service answered "Internal error during token generation" four times running, and the limit then stopped it: 8 checks not tried.
- **HG3. An AI answer that says it failed kept its connection open while Coder tried again** (found by that run). **Fixed**
  (`stalled-answer-1222.test.mjs`).
- **A helper's searches** had no card in Manual, passed over ask rules and skipped Auto's safety check. **Fixed:** section 15, HG4.
- **In the real desktop app** (`tools-app-dry`, part `web`): the card names the site; "Always" for it holds in the next chat; a site that can't be reached is said so.
- **Scripted, on the current code:** `web-dry` 97 of 97 on Windows (50983517086) and on a Mac (50983513936).
- **Real Grok, `search-params` whole, Windows run 50995102939** (8 of 9, $0.448): allowed and blocked domains, both at once refused, an address or `*.` in the
  list, duplicates, an empty list, six domains. The ninth left `mode` out, which the tool's input doesn't let Grok do: that one is scripted only, and the suite asks for
  extended by name now. A live search in extended mode was not run (it passes scripted).
- **Worth knowing:** a search over the limit can still show its question first, and is then refused.

---

**Found by the deploy's tests, 2026-12-22 (WF4, fixed):** through Coder's network gate, web_fetch and http hooks failed at times with
"socket hang up" on Node 22.24 (and 24.24 by its source; the desktop app's Electron has 24.22.2, without that check). Those versions end a request whose connection
already has something to read; here it was the site's TLS answer. TLS now runs over a stream around the gate's connection (`gateStream`,
`coder-gatestream.mjs`). Before: 5 of 20 single fetches failed; after: Coder's web tests, which failed 4 of 4 on Node 22.24, pass 8 of 8 (four on each Node), and 50 of 50 large pages that close at once on each. Test: `gate-early-1222.test.mjs`.

## 9. Asking you: ask_user, request_secret, notify, send_user_file (Claude Code: AskUserQuestion, request_credential, PushNotification, SendUserFile)

The owner, 2026-12-21: test this group "at its full limits and parameters". **This pass only tested.** Whatever differs from
Claude Code is listed under "Findings" for the owner to decide; nothing in the product was changed.

**Claude Code's docs** (read 2026-12-21: the tools reference's table and "AskUserQuestion tool behavior" with "Question
auto-continue timeout"; the settings reference's `askUserQuestionTimeout`, `agentPushNotifEnabled`, `preferredNotifChannel`;
the desktop page's "settings that behave differently in the Code tab"; Remote Control's "Mobile push notifications"; the
permission modes' "Actions no mode auto-approves"; the hooks reference's AskUserQuestion input and `updatedInput` answers;
env-vars' `CLAUDE_CLIENT_PRESENCE_FILE` and `CLAUDE_CODE_DISABLE_NOTIFICATION_PRESENCE_CHECK`; and every changelog entry naming
AskUserQuestion, question cards or dialogs, PushNotification, push notifications or SendUserFile). What they say:

- **AskUserQuestion:** 1 to 4 questions, each with `question`, `header` (a chip, "max 12 chars", not checked), 2 to 4 options
  (`label`, `description`, optional `preview`) and `multiSelect`; "Other" is always added; unique question texts and labels;
  previews only on single-select, as markdown in a monospace box; answers keyed by question text, a multi-select's labels
  joined with ", "; free-text answers get neutral wording; questions stay open until answered, with an opt-in idle timeout
  (`60s`, `5m`, `10m`; a countdown the last 20 s; not while focused), **which doesn't apply in the desktop app's Code tab** nor
  under Remote Control; no mode auto-approves it (it always asks, Auto and bypass included); a deny rule removes it; a
  PreToolUse `allow` with `updatedInput.answers` answers it.
- **request_credential** (Coder's request_secret): only in Claude Code's cloud sessions (its remote tools), not in a local one.
- **PushNotification:** "Sends a desktop notification from a local session, and a phone push with Remote Control or in a cloud
  session"; skipped while the person is at the terminal (presence); `status` may be left out (a fix for a duplicate when it
  was); secrets masked in pushes; no per-event settings beyond the two switches.
- **SendUserFile:** files from the session to the app with an optional caption; "Requires the desktop app, Remote Control, or
  a cloud session"; inputs `files` (an array), `caption`, `status` (`normal`/`proactive`, required), `display`
  (`render`/`attach`). The docs name no size or count limit.

**Coder's** (`coder-askuser.mjs`, `coder-agent.mjs`: ask_user, notify, send_user_file's local branch, request_secret's
`secretAsk`; the page's question card, notify and sent files in `coder.js`; the desktop app's `sent-files.js`): ask_user is a
close copy of Claude Code 2.1.325's schema, words and answers; notify is a desktop notification on this computer whose result
says honestly whether the page showed it (`localSent`, or why not: `config_off`, `user_present`, `no_transport`, as Claude
Code's PushNotificationOutput); send_user_file in a local chat uploads nothing: the file is already on the owner's computer,
and the desktop app lets the page open only the paths that chat sent (pictures drawn in the chat, any other file a line with
Open and Show in folder); request_secret is off in local chats.

**The test** (2026-12-21): `coder/test/askyou-ai-live.mjs`, Coder's real local runner and agent loop, each scenario in a fresh
temp folder with its own home. The script plays the page: it answers each question card through `/answer` exactly as the
page does (picks, Other, notes, skip, idle auto-continue, a message typed while the card waits, Stop, and five malformed
answers that must be refused), answers each notify's "was it shown" as the page would (no real notification reaches anyone),
and hands send_user_file's paths to the desktop app's own `sent-files.js` to check what the page may then open. Two ways:
- **Scripted, no AI call** (`ASKAI_DRY=1`): every call made exactly as written. Linux (here; also `npm test`:
  `coder/test/askyou-limits-1221.test.mjs`), and GitHub's real Mac and Windows (the test buttons' new suite **askyou-dry**:
  runs 50900275376 Mac, 50900279210 Windows). 83 checks a machine: Linux 76 passed, Mac 76, Windows 75; every failure is a
  finding below.
- **Live, real Grok 4.7 at effort Low** (suite **askyou-ai**, paid): Mac run 50901066142 (ask-shape, ask-modes, ask-plan,
  notify, secret) and Windows run 50901070377 (send-file, notify-manual, ask-deny; send-file-2, send-manual and send-limit not
  started, the $1.20 cap reached). As in the files test, Grok never sends an invalid value: told to send 5 questions, 5 options,
  1 option, no header, an unknown key or a string where a list belongs, it sends a valid call instead, so those refusals are
  checked by the scripted runs only. On Windows it then repeated the send_user_file calls until Coder's 10-files-a-turn limit
  refused them (60 model calls, $1.41), and on the Mac the ask-shape scenario hit the test's 8-minute limit after 13 cards (at
  the 5,000-character question). Every card Grok did raise was answered and read back right; every notify result was right.

### ask_user (Claude Code: AskUserQuestion)

| # | Parameter or limit | Claude Code | Coder (Linux, Mac, Windows; scripted, and live where Grok made the call) | Result |
|---|---|---|---|---|
| 1 | 1 question, 2 options; the pick | answers keyed by question | `Your questions have been answered: "Q1: which one?"="Opt1B". You can now continue …` (live too) | pass |
| 2 | 4 questions × 4 options, one multiSelect; Other; notes only | labels joined with ", "; neutral words for free text | `"Q2…"="Opt2A, Opt2C"`, `"Q3…"="my own words"`, `"Q4…"=(no option selected) notes: just a note`, `The owner answered: … Read the answers carefully` (live too) | pass |
| 3 | 5 questions; 5 options; 0 questions | InputValidationError | `InputValidationError: [ … "too_big", "maximum": 4 …` / `too_small`; no card | pass |
| 4 | 1 option | its steer, then the schema | `This call included a question with fewer than 2 options … Do not retry …` | pass |
| 5 | Duplicate question texts; duplicate labels | refused | `Question texts must be unique, option labels must be unique within each question` (live too) | pass |
| 6 | An option without `description`; no `header`; `multiSelect: "yes"`; an unknown key | refused | each in Claude Code's words (`The required parameter … is missing`, `An unexpected parameter \`foo\``) | pass |
| 7 | A 37-character header | "max 12", not checked | shown whole (live too) | pass |
| 8 | A 5,000-character question, a 300-character label, a 2,000-character description | no limit | shown whole | pass |
| 9 | Previews (single-select); one of 2,500 characters | shown; over 2,000 withheld | shown; the long one withheld with Claude Code's line; the chosen preview and notes come back (`selected preview:`, `notes:`) | pass |
| 10 | Previews on a multiSelect question | not shown | not shown | pass |
| 11 | Model-written `answers` | not shown on the card | ignored; the card asked; the owner's pick came back | pass |
| 12 | Skip (decline) | "did not answer" | `The owner did not answer the questions.` | pass |
| 13 | Idle auto-continue (60 s) | picks sent, "may be away" (terminal); **the desktop app: doesn't apply, the card stays open** | **since 2026-12-21 (O-AY1): no auto-continue.** The setting, the page's timer and the runner's `afk` are gone; an `afk` an old page sends is ignored: the answer is the owner's, no away note | **removed, as Claude Code's desktop app** |
| 14 | A message typed while the card waits | `The user responded: …` | `The owner responded: Neither, wait for me.` | pass |
| 15 | Bad answers from the page: option 5, one option twice, Other over 32,768, notes over 8,192, 5 answers | refused (its host limits) | each `400 bad answer`, then the real one taken | pass |
| 16 | A key-shaped value in a question | (masked in pushes) | `[hidden]` on the card | pass |
| 17 | Manual with an ask rule on AskUserQuestion; Plan; Auto | always the question card, never a permission card first | the card only, answered (live Mac: Manual and Plan) | pass |
| 18 | Stop while a card waits | the turn ends | `status stopped` (live too) | pass |
| 19 | A deny rule `AskUserQuestion` | removed | scripted: `Permission to use AskUserQuestion has been denied.`, no card; live: Grok was not offered it | pass |

### request_secret (Claude Code: request_credential)

| # | Parameter or limit | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | In a local chat | not there (cloud sessions only) | `Error: No such tool available: request_secret`; not offered, and tool_search doesn't find it (live Mac) | pass |
| 2 | Its input rules (kept for the paused cloud chats): host with a scheme, port, IP, wildcard, capitals; no reason; a header not ending in key/token/…; 6 header parts; a prefix off the list; `suggested_type` other than bearer/basic | refused | each refused in its description's words; `xi-api-key` and `prefix: token` taken; another header defaults to no prefix, Authorization to Bearer | pass |
| 3 | The value never shown or logged | the result never holds it | not reachable in a local chat; key-shaped values in questions, notifications and captions are blanked (`[hidden]`) | pass |

### notify (Claude Code: PushNotification)

| # | Parameter or limit | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | Shown by the page | sent | `ok: shown as a desktop notification on this computer, and in the chat.` (live too) | pass |
| 2 | The owner looking at the chat; notifications off; no page answers in 4 s | not sent, said why | `… the owner is looking at this chat now`, `… the app's notifications are turned off`, `… could not show it …` (live too) | pass |
| 3 | 500 characters | (description: keep it short) | cut to 200 | pass |
| 4 | Empty message | refused | `error: write the message` | pass |
| 5 | No `status`; line breaks | sent once | one notify step, line breaks made spaces | pass |
| 6 | A key-shaped value | masked | `Key [hidden] saved` | pass |
| 7 | Manual | no permission card | none, shown (live Windows) | pass |
| 8 | `status: "urgent"`; an unknown `title`; `message: 42` | InputValidationError | **fixed 2026-12-21:** `InputValidationError: [ … "invalid_value" … "status" …`; `PushNotification failed due to the following issue:\nAn unexpected parameter \`title\` was provided`; `… The parameter \`message\` type is expected as \`string\` but provided as \`number\``; nothing shown | pass (was **AY1**) |

### send_user_file (Claude Code: SendUserFile)

| # | Parameter or limit | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | A relative path | sent | `sent: “a.txt” (1 KB) — shown to the owner in the chat from their own computer (nothing was uploaded).`; its full path given to the desktop app (live too) | pass |
| 2 | `files: []`; a missing file; a folder | refused | `files must name at least one file`; `… there is no file at …`; `… is a folder, not a file` | pass |
| 3 | `files` as a string; no `status`; `status: "urgent"`; `display: "inline"` | InputValidationError | **fixed 2026-12-21:** `SendUserFile failed due to the following issue:\nThe parameter \`files\` type is expected as \`array\` but provided as \`string\``; the other three zod's `invalid_value` list for `status` / `display` (Claude Code's words when only a value is wrong); nothing sent | pass (was **AY2**) |
| 4 | `display: "render"`; a long caption; a key in the caption | kept | kept; caption cut to 1,000 (300 before 2026-12-21, O-AY3); `[hidden]` | pass |
| 5 | A unicode name with spaces, twice in one call | sent | sent once | pass |
| 6 | A 3-page PDF, `proactive` | sent, a push | 3 pages counted; a notify "Coder sent you “doc.pdf”: the report" | pass |
| 7 | A 30 MB file | (no limit in the docs) | sent (nothing uploaded) | pass |
| 8 | 11 files in one call; a 12th later in the turn | (no limit in the docs) | 10 sent, then `at most 10 files in one message` | pass (kept, O-AY3) |
| 9 | `Read(secret/**)` deny rule | refused | `File is in a directory that is denied by your permission settings.` on Linux, Mac and (since the fix) Windows (had been sent) | **AY3 fixed** 2026-12-21 |
| 10 | Outside the folder in Auto; a link inside leading outside | (auto's classifier) | follows the Permissions row "Reading files outside this chat's folders" in every mode: Always allow sends (Auto's default), Ask shows the card, Never refuses | **O-AY2 done** 2026-12-21 |
| 11 | Outside the folder in Manual | asked | a card "Send you …"; No → not sent | pass |
| 12 | `~/.ssh/…` | — | refused by the password and key folders' permission | pass |
| 13 | What the page may open (`sent-files.js`) | — | a sent picture drawn; a text file a line only; a path not sent, another chat's, a relative one, a 21 MB picture and a link swapped in later all refused | pass |

**Findings:**

- **AY1 — fixed 2026-12-21 (askyou-dry: Mac run 50908300528, 83 of 83; Windows run 50908413391, 82 of 83, the one left AY3).** notify now has Claude Code's PushNotification schema as its input check
  (`coder-inputs.mjs` `checkNotifyInput`: `message` a string, `status` only `proactive` and optional, no other key), refused
  before any hook in Claude Code's InputValidationError words; an empty message is still "write the message". Was:
- **AY1 notify takes inputs Claude Code's schema refuses:** a `status` other than `proactive`, an unknown parameter (`title`),
  and a non-string `message` (`42`, sent as "42") are all sent. Claude Code refuses each with InputValidationError. Repro: the
  scenario `notify` (scripted). Cause: notify has no input check in `coder-inputs.mjs` (only ask_user, grep, glob and a few
  others do). Live, Grok never sends such values.
- **AY2 — fixed 2026-12-21 (askyou-dry: Mac run 50908300528, 83 of 83; Windows run 50908413391, 82 of 83, the one left AY3).** send_user_file now has Claude Code's SendUserFile schema as its input check
  (`checkSendUserFileInput`: `files` a list of strings, `caption` optional, `status` normal/proactive and required, `display`
  render/attach and optional, no other key); an empty list is still "files must name at least one file". Was:
- **AY2 send_user_file takes inputs Claude Code's schema refuses:** `files` as one string (not a list), no `status` (required),
  a `status` other than normal/proactive, a `display` other than render/attach (dropped quietly). Repro: `send-file`. Cause:
  no input check for it either.
- **AY3 (fixed 2026-12-21: the permission rules now match Windows paths, FW2/FW3's fix; Windows askyou-dry run 50905642564, send-file-2 passes; the 7 left are AY1 and AY2) Windows: a `Read(...)` deny rule doesn't stop send_user_file** (`Read(secret/**)`: `secret\s.txt` was sent); Linux
  and Mac refuse it. Repro: `send-file-2` on the Windows button. The same family as FW2 (grep into a Read-denied folder on
  Windows): the rule written with `/` is not matched against the Windows spelling of the path.

**The owner's calls:**
- **O-AY1 — decided 2026-12-21: match Claude Code's desktop app, done.** "Question auto-continue" is gone from Settings (an old
  saved value is ignored), with the page's idle timer and countdown and the runner's `afk` path and away note: a question card
  stays open until answered. Settings after the change: `docs/screens/2026-12-21-settings-no-question-auto-continue.png`.
  Was:
- **O-AY1 Question auto-continue:** Coder's Settings has "Question auto-continue" (Never by default, 60 s, 5 min, 10 min), as
  Claude Code's terminal. Claude Code's desktop app ignores that setting ("the timeout doesn't apply, so a question from Claude
  stays open"). Coder is a desktop app: keep the setting, or drop it as Claude Code's desktop app does?
- **O-AY2 Auto: send_user_file of a file outside the working folders** sends it with no card and no safety-checker call, as
  read does in Auto (the same question as O1 for grep and glob). Manual asks. **Done 2026-12-21 (the owner's decision):** it
  follows the Permissions row "Reading files outside this chat's folders" in every mode: Always allow sends, Ask shows the
  card (Auto now offers Ask), Never refuses; the password and key folders keep their own refusal. Test: files-fix-1221 O-AY2.
- **O-AY3 — decided 2026-12-21, done.** Kept: 10 files a turn for send_user_file, notify cut to 200 characters. Raised:
  send_user_file captions to 1,000 characters (page and runner), and the question card's Other box to 32,768 and its notes
  box to 8,192 characters, the runner's and Claude Code's host limits (`coder.js` `ASK_BOX_MAX`, `ASK_NOTES_MAX`). Was:
- **O-AY3 Limits Claude Code doesn't document:** at most 10 files a turn for send_user_file, notify cut to 200 characters,
  captions to 300; the page's Other and notes boxes take 2,000 characters (the runner accepts Claude Code's 32,768 and 8,192).
  Keep as they are?

Also seen, by design and not findings: in a local chat `display: "render"` on a PDF shows a line with Open, not a preview
(only pictures are drawn, the 2026-12-17 local design); request_secret is off in local chats, as Claude Code has
request_credential only in its cloud sessions. Not covered here: the cards as drawn on screen and a real desktop notification
from the app (this test plays the page's part; nothing was recorded on video).

**Grok used:** 105 model calls (none by the safety checker), 3.67 million input tokens (3.40 million cached) and 35,200
output: **$2.45** by xAI's own counts (Mac $0.85, Windows $1.60). The scripted runs (Linux, Mac 50900275376, Windows
50900279210) made no AI call.

### The gap pass, 2026-12-22

- **AY4. With New chat, Pages, Schedule or Settings open, a chat working behind it sent no notifications,** not even that it was waiting for an
  answer, and Coder was told the person was looking at it. The page took the last opened chat as the one on screen. **Fixed**
  (`pushnotif-1209.test.mjs` PN9), and seen in the real app on Windows: the notification was shown, and Coder was told so.
- **AY5. A file named twice in one send_user_file call** counted twice against the ten a message may send. **Fixed** (`send-limit`).
- **Real Grok, the send-file cases** (Windows run 50983555756, 22 of 29, $0.802): `send-file`, `send-file-2`, `send-manual`, `send-limit`. Of the 7 that
  failed, five are calls the tool's schema forbids (an empty list, no status and the like): Grok wrote them right instead, and the files were
  sent. The other two follow from that: the extra files used up the ten. Those calls are now only in the scripted run.
- **In the real desktop app** (`tools-app-dry`): the question card with one pick, several picks and own words, and its answered form; the sent-file card, the picture
  full size on a click, and a file deleted since said to be "no longer there"; both notify answers.
- **Scripted, on the current code:** `askyou-dry` 83 of 83 on Windows (50985255639).
- **Not testable here:** whether macOS itself shows the notification: GitHub's Mac gives no sign of it. Coder is told "shown" once the app has made
  the notification. It would take a look at a real Mac.
- **Worth knowing:** the Permissions page has no row for sending a file; a typed rule for it works.

**Every parameter, 2026-12-22:** `annotations` and `metadata` tested in Manual and Auto: pass. See section 23.

---

## 10. Plans: enter_plan_mode, exit_plan_mode and plan mode (Claude Code: EnterPlanMode, ExitPlanMode, plan mode)

Tool group 3 of the 2026-12-21 test program ("at its full limits and parameters"). **This pass only tested.** Whatever
differs from Claude Code is listed under "Findings" (IDs PM…) for the owner to decide; nothing in the product was changed.

**Claude Code's docs** (read 2026-12-21: permission-modes "Analyze before you edit with plan mode", "Review and approve a
plan", "Plan in a sidebar", "Set plan mode as the default"; permissions "Hook approvals in plan mode"; hooks "ExitPlanMode",
"Tools that require user interaction"; settings-reference `plansDirectory`, `showClearContextOnPlanAccept`,
`useAutoModeDuringPlan`, `denyInsteadOfPrompting`; tools-reference; every changelog entry naming plan mode, EnterPlanMode,
ExitPlanMode, plan files or plan approval, 1.0.33 to 2.1.354). What they must do:

- **EnterPlanMode:** no input; no approval to enter (2.1.0); the session goes to plan mode. Left out under
  `denyInsteadOfPrompting`, in `-p` runs without a permission host, and for forks (2.1.285: a fork can't exit plan mode).
- **While planning:** reads and read-only commands run; "edits through Claude's file tools are usually blocked until you
  approve the edit or the plan"; the plan file is the only file it may change, kept in `~/.claude/plans` (or
  `plansDirectory`, inside the project only), named after the prompt (2.1.111). Other commands go to the auto mode
  classifier when `useAutoModeDuringPlan` is on (default; "a `false` in `.claude/settings.json` is ignored", only user, local
  or managed files count), else they prompt. A hook's "allow" can't approve a non-read-only call in plan mode.
- **ExitPlanMode:** reads the plan from the file (its `plan`/`planFilePath` are injected for hooks); `allowedPrompts`
  deprecated, accepted and ignored; out of plan mode it is refused. The approval prompt: "Yes, and use auto mode", "Yes,
  manually approve edits", "No, keep planning" (stay in plan mode, tell Claude what to change); Ctrl+G edits the plan;
  `showClearContextOnPlanAccept` adds a first "Yes, clear context and …" naming the mode and how much context planning
  used; a plan over 200,000 characters withholds approval; approval switches to the chosen mode and names the session after
  the plan (unless named). 2.0.68: an empty or missing plan gets a simple yes/no; **2.1.352: "Fixed plan mode asking you to
  approve a blank plan when Claude hadn't saved the plan to its file"**. A PreToolUse hook's allow with `updatedInput`
  approves without a prompt.
- **After approval:** "## Exited Plan Mode"; a later plan mode with the file still there gets "## Re-entering Plan Mode".

**Coder's code:** `coder/container/coder-plan.mjs` (the tools, their texts and checks, plan mode's notes),
`coder-plan-file.mjs` (the plan file, `plansDirectory`, `showClearContextOnPlanAccept`, `useAutoModeDuringPlan`),
`coder-agent.mjs` (the steps; the card), `coder-perms.mjs` (what plan mode lets run), `coder/public/coder.js` (the plan
card's choices, Settings' two switches), `coder/desktop/voice-tools.js` (the voice's `approve_plan`). Both plan tools are
deferred behind tool_search, as Claude Code's are; a call made without loading them still runs.

**The test** (2026-12-21): `coder/test/plan-ai-live.mjs`, Coder's real local runner and agent loop, each scenario in a fresh
temp folder with its own home; each plan card answered as the page answers it (POST /answer with `auto`, `acceptEdits`,
`no`, a note, an edited plan, `clear`; for "Yes, and use Manual" the page's own order: `/mode default` first). The plan
tools leave no step in the chat's events, so their calls and answers are read from the conversation Coder sends.
- **Scripted, no AI call** (`PLANAI_DRY=1`; also `npm test`: `coder/test/plan-limits-1221.test.mjs`): Linux (here, 80 checks:
  78 pass), GitHub's real Mac (run 50900639781: 78 of 80) and Windows (run 50901735619: 69 of 80, the rest all PW1) — test
  buttons' new suite **plan-dry**.
- **Live, real Grok 4.7 at effort Low** (suite **plan-ai**, paid): Windows run 50901905576 (pm-enter, pm-manual, pm-keep,
  pm-clear, pm-deny: 38 of 46; every failure a finding below or Grok leaving a call out), Mac run 50901910213 (pm-enter, pm-input, pm-checker, pm-checker-off, pm-reenter: 31 of 39). On the Mac Grok also
  called exit_plan_mode before writing any plan, twice, and got the blank card of PM1.
  Grok's own misses, not Coder's: it never sends the invalid parameter to enter_plan_mode (it sends `{}`), and with
  exit_plan_mode denied it makes no call (the tool isn't offered), so those refusals are checked by the scripted runs.

| # | Parameter, flow or limit | Claude Code | Coder (Linux, Mac, Windows; scripted and live) | Result |
|---|---|---|---|---|
| 1 | enter_plan_mode with a parameter | refused (strict empty input) | `InputValidationError: EnterPlanMode failed … An unexpected parameter \`why\` was provided` | pass |
| 2 | enter_plan_mode `{}` from Auto; again while in plan | enters, no prompt | `Entered plan mode. You should now focus on exploring …`; the chat shows "Entered plan mode / Coder is now exploring …"; mode event plan; again: the same, no error | pass |
| 3 | Reads and read-only commands while planning | run | `read`, `ls`, `cat` ran, no card | pass |
| 4 | A project write or edit while planning (from Auto, Manual) | blocked until approved | a card "Cannot write to …\new.txt while in plan mode." (No: not written) | pass |
| 5 | The plan file | outside the project, named after the prompt, free to write and edit | `~/.coder/projects/<folder>/<chat>.plans/tool-test-make-exactly-<adjective>-<noun>.md`; write and edit with no card on Linux, Mac and (since the fix) Windows (had asked: "Your Permissions page says to ask before Coder uses Write/Edit.") | pass (**PW1 fixed** 2026-12-21) |
| 6 | Another file in the plans folder | not free | "Coder wants to edit …\other-plan.md, which is outside the working folders." | pass |
| 7 | A changing command, Plan's checker on (default) | the classifier decides | no card, one safety-checker call (`touch` judged) | pass |
| 8 | `useAutoModeDuringPlan: false` in `~/.coder/settings.json`; in the folder's `.coder/settings.local.json`; Settings' switch off | prompts | a card "touch in '…/made.txt' needs approval …" (No: not run); no checker call | pass |
| 9 | The same `false` in the folder's shared `.coder/settings.json` | ignored | ignored: the checker still decides | pass |
| 10 | exit_plan_mode with the plan file | the file's text on the card | the card's plan is the file's text (also after an `edit`); approved: `The owner has approved your plan … Your plan has been saved to: … ## Approved Plan:` | pass |
| 11 | `allowedPrompts`: not a list; tool not Bash; valid; an unknown key | refused; refused; accepted, ignored; accepted | `InputValidationError … expected as \`array\``; zod's `invalid_value … expected "Bash"`; card shown; card shown | pass |
| 12 | A `plan` argument while the file exists | the file's text wins | the card and the approval carry the file's text | pass |
| 13 | exit_plan_mode with no plan written; with the plan file blank | 2.1.352: no blank plan to approve | **fixed 2026-12-21:** refused, no card: `error: No plan file found at <path>. Please write your plan to this file before calling exit_plan_mode.` (Claude Code's words); written, its card | pass (was **PM1**) |
| 14 | Approved "Yes, and use Auto" | auto mode, Claude starts | mode event auto (plan); the next write ran with no card; "## Exited Plan Mode" told; the chat renamed "Add a greeting" | pass |
| 15 | Approved "Yes, and use Manual" (the page: `/mode default`, then the answer) | Manual, each edit asked | no Accept edits step; the next write asked "Do you want to make this edit to …?" | pass |
| 16 | "No, keep planning" with no note | stays in plan mode | `The owner did not approve this plan: they chose "Keep planning" …`; a project write still blocked | pass |
| 17 | No with a note | the note reaches Claude | `… To tell you how to proceed, the owner said:\nAdd a test step too.`; still in plan mode | pass |
| 18 | Approved with the plan edited on the card | the edit is the plan, saved | `## Approved Plan (edited by the owner):` with the added section; the plan file holds it | pass |
| 19 | A plan of exactly 200,000 characters; 200,001 | shown; approval withheld | shown in full; the card `withheld` (only "No, keep planning"); an approve answer is not taken: the step is refused and the turn stops, still in plan mode | pass |
| 20 | `showClearContextOnPlanAccept: true` (`~/.coder/settings.json`) | a first "Yes, clear context and …" with the context used | the card carries `clearSetting: true` and `ctxPct`; approving with clear ends the turn with the plan for a fresh start (`planClear`) | pass |
| 21 | exit_plan_mode out of plan mode | refused | `error: You are not in plan mode. To enter plan mode, call the enter_plan_mode tool first. …` | pass |
| 22 | Deny rules `ExitPlanMode`, `EnterPlanMode` | the tools left out | neither offered; a call: `Permission to use ExitPlanMode has been denied.` | pass |
| 23 | Plan mode's note with exit_plan_mode denied | (Coder's own words for a session with no plan file: give the plan in the reply; only the owner ends plan mode) | **fixed 2026-12-21:** with a plan file too, the note keeps the plan file's info and ends "Phase 5: Hand Over To The Owner"; the short reminder says "give it in your reply"; exit_plan_mode not named | pass (was **PM2**) |
| 24 | Plan mode again in the next turn, the file there | "## Re-entering Plan Mode" | told, with the same plan file; it reads back the old plan | pass |
| 25 | The voice's `approve_plan` for a chat that is not open, no mode named | (no voice in Claude Code) | **since 2026-12-21 (O-PM1):** the chat's mode before planning (Manual here) given to the runner with `/mode` first, then the approval; no Accept edits step; the next write asks | pass |

**Findings (not changed; for the owner):**

- **PM1 — fixed 2026-12-21 (plan-dry: Mac run 50910631924, 85 of 85; Windows run 50910647683, 75 of 85, the 10 left all PW1).** exit_plan_mode is refused before any hook or card while the plan file is not
  written or holds only blanks, in Claude Code 2.1.352's words ("No plan file found at <path>. Please write your plan to this
  file before calling ExitPlanMode.", with Coder's tool name): `coder-plan.mjs` `planFileMissing`, checked in `checkPlanInput`.
  Was:
- **PM1 A blank plan is offered for approval.** When Coder calls exit_plan_mode without having written its plan file, the card
  shows an empty plan and "Yes" approves it ("The owner has approved exiting plan mode. You can now proceed."), so Coder leaves
  plan mode and starts work with no plan. Claude Code 2.1.352 fixed exactly this ("asking you to approve a blank plan when
  Claude hadn't saved the plan to its file"). Repro: scenario `pm-manual`, all three machines and live on Windows. Cause:
  coder-agent.mjs keeps 2.0.68's "simplified yes/no dialog when exiting with empty or missing plan".
- **PM2 — fixed 2026-12-21 (plan-dry: Mac run 50910631924, 85 of 85; Windows run 50910647683, 75 of 85, the 10 left all PW1).** `planModeNote` and `planModeSparse` respect `exitOffered` with a plan file too
  (Phase 5 "Hand Over To The Owner"); `planKind` has a fourth kind, `file-reply`, so a change to it brings the whole note
  back. Was:
- **PM2 With exit_plan_mode denied, plan mode's note still says to call it.** A deny rule (`ExitPlanMode`) leaves the tool
  out, but in a chat with a plan file (every local chat) the note still ends "Phase 5: Call exit_plan_mode … your turn should
  only end with ask_user or exit_plan_mode". Coder's own words for this case ("give your plan … in your reply; only the
  owner can end plan mode") are used only when there is no plan file. Repro: `pm-deny`. Cause: `planModeNote` and
  `planModeSparse` in coder-plan.mjs ignore `exitOffered` when `file` is set.
- **PW1 (fixed 2026-12-21: the three plan-file checks take a Windows drive path too, compared in POSIX form, coder-winpath.mjs posixFull; Windows plan-dry run 50905660538: 78 of 80, the 2 left are PM1 and PM2) Windows: the chat's own plan file is not free to write in plan mode.** Every write or edit of the plan file gets "Your
  Permissions page says to ask before Coder uses Write." (Edit too), so the owner sees an extra card before each plan. On
  Linux and Mac it is written with no card. Repro: every scenario that writes a plan on the Windows button (scripted and live).
  Cause: `fileToolDecision` (coder-perms.mjs) and `commandAsk` (coder-agent.mjs), and the plan-file check near coder-perms.mjs
  line 2509, accept the plan file only when its path starts with `/`; a Windows path (`D:\…`) never does.

**The owner's call:**
- **O-PM1 — decided 2026-12-21 (option C), done.** `approve_plan` has an optional `mode` ("auto" or "manual"), used only when
  the person named one; left out, the chat goes back to the mode it was in before planning (its switch's mode with Plan off:
  a scheduled task's, else the folder's, else the start mode), never the voice's New chat picker (`coder.js` `vmPlanYes`).
  For a chat that is not open the page now gives the runner that mode with `/mode` before the approval, as the open chat's
  card does, so the runner never sits in Accept edits and the next write in Manual is asked. Was:
- **O-PM1 The voice approves a plan into the mode picked for new chats.** `approve_plan` has only `accept` and `note`; on Yes
  the page picks Auto or Manual from the voice's New chat picker (`vmOwnPick`), not from the chat's own mode or anything the
  person said. Let the person say "approve with Auto/Manual", use the chat's own mode, or keep it?
- **O-PM2 Two clear-context choices.** With `showClearContextOnPlanAccept` on, Coder's card has "Yes, clear context … and use
  Auto" and "… and use Manual"; Claude Code adds one "Yes, clear context and …" for the mode the session continues in. As
  designed (mockup 41-two); keep?

**The gap pass, 2026-12-22: what the first pass left untested.**

| # | What | Claude Code | Coder now | Result |
|---|---|---|---|---|
| 26 | A PermissionRequest hook allows the plan with `updatedInput` | approved with no card; the mode from before plan mode comes back | the same: Manual, Accept edits or Auto as it was | **fixed (PM3)** |
| 27 | The same hook also sets the mode (`updatedPermissions`, `setMode`) | that mode | that mode, and the chat's switch shows it | **fixed (PM5)** |
| 28 | A PreToolUse hook's allow with `updatedInput`; an allow without it; a hook's allow with no plan written | approves; the card still comes; refused | the same | pass |
| 29 | A hook denies the plan | its words reach the model, still in plan mode | the same | pass |
| 30 | `plansDirectory` in the project's settings, in the person's own settings, outside the project | used, used, not used (the default folder) | the same; the person's own was ignored | **fixed (PM4)** |
| 31 | `plansDirectory` on Windows (`docs/plans`, `docs\plans`) | used | was refused on every Windows computer; used now | **fixed (PM7)** |
| 32 | A helper whose `permissionMode` is plan | asks with its own plan, which ends its own plan mode only | the card names the helper; the chat's mode doesn't move | **fixed (PM8)** |
| 33 | A helper's plan over 32 KB (what its card can carry) | (its plan is in a file) | refused with its size, a shorter one is taken | pass |
| 34 | A fork in plan mode | can't leave it | refused with the reason: put the plan in the report | **fixed (PM6)** |
| 35 | The plan card in the real desktop app: Plan mode, the file in `plansDirectory`, approved with Auto | | card shown, file written, the switch says Auto | pass on Linux, Mac, Windows |

- **PM3 A plan approved by a hook sent a Manual chat to Auto.** The mode before plan mode is now kept with the chat and sent
  with each message (`server.mjs` `planExitFor`, `coder.js` `keepChatPlan`).
- **PM4 `plansDirectory` in the person's own `~/.coder/settings.json` was ignored.** It is read now; the project's wins.
- **PM5 The switch stayed on Plan after a hook set another mode.** It follows now.
- **PM6 A fork's exit_plan_mode said only "no such tool".** It says why and what to do.
- **PM7 `plansDirectory` never worked on Windows.** The rule "no backslash in the path" is for other systems; every Windows path
  has one (`coder-plan-file.mjs`). Found by plan-dry on Windows (run 50978324663, 160 of 163).
- **PM8 A helper in plan mode could not hand its plan over.** It was offered the chat's form of exit_plan_mode, which has no
  `plan`, while the refusal asked for `plan`; Grok called it empty six times in a row (run 50982134730). Helpers now get the form
  that takes the plan (`coder-agents.mjs` `subagentTools`). A scripted run could not see it: a script passes `plan` anyway.

**Runs:** plan-dry: Mac 50986549579 (160 of 160), Windows 50983678252 (164 of 164). Real Grok on Windows: 50980105902 (38
of 44: PM1 and PM2 and the hook rows pass; two rows Grok called in another order, one asks for a call to a tool that is no longer
offered, three were past the run's budget), 50981267360 (PM4 and PM7: every row passes; the helper past the budget), 50983660698
(PM8, 7 of 7). The app: see section 11. Tests: `plan-ai-live.mjs` (scenarios `pm-hook-…`, `pm-dir…`, `pm-helper…`, `pm-fork`),
`gap-pages-sched-1222.test.mjs`, `pass6.test.mjs`.

**The leftovers with real Grok** (Windows, later on 2026-12-22, $0.845 more): `pm-hook-enter` and `pm-hook-auto` whole (run 50993939850, 19 of 20;
the one that failed was cut by the budget), `pm-hook-bare` and `pm-hook-empty` whole (run 50994897964; its 12 of 12 counts `pm-fork`, which the
budget had cut and whose checks were too easy to pass: stricter since).

**PM6 with real Grok** (Windows run 50999588310, 3 of 4, $0.190): the fork looked for exit_plan_mode with tool_search and was told there is none, no
plan card came, and the chat stayed in Plan. The one that failed is the fork's report, cut by the budget. **Still not covered with real Grok:** the
refusal's own words, for a fork that calls the tool without looking for it first (scripted only).

**Difference, not changed:** a helper has no plan file here; its plan goes in the call, at most 32 KB.

**Review, 2026-12-22:** in a chat a scheduled task started in Auto, "Yes, and use Manual", the voice's "approve in Manual" and the mode
menu's Manual went on in Auto, with no card for edits. All three are Manual now, for the next turns too; an answer that could not be sent puts
the task's mode back (`review-1222.test.mjs` RV13). Runs: Windows 50981368582, 163 of 163; Mac 50981371595, 160 of 160.

**Grok used:** 79 model calls, 2.39 million input tokens (1.97 million cached) and 31,200 output:
**$2.02** by xAI's own counts (Windows $1.02, Mac $0.99); the gap pass **$2.30** more. The scripted runs (Linux, Mac 50900639781, Windows 50901735619;
the first Windows run 50900644708 used an earlier script) made no AI call.

## 11. Scheduling: cron_create, cron_list, cron_delete, schedule_wakeup, remote_trigger and the Schedule page's tasks (Claude Code: CronCreate, CronList, CronDelete, ScheduleWakeup, RemoteTrigger, Desktop scheduled tasks)

Tool group 6 of the 2026-12-21 test program: every parameter and limit. The first pass only tested; the findings SC1-SC8 were
**fixed the same day** (see "Fixed 2026-12-21" at the end of this section). The table's Result column says which.

**Claude Code's docs** (read in full 2026-12-21: scheduled-tasks, desktop-scheduled-tasks, routines, the tools reference's
rows for CronCreate, CronDelete, CronList, RemoteTrigger and ScheduleWakeup, the Agent SDK's input and output types for them,
env-vars `CLAUDE_CODE_DISABLE_CRON` and `CLAUDE_CODE_LOOP_KEEPALIVE`, permissions, and every changelog entry naming cron, `/loop`,
ScheduleWakeup, RemoteTrigger or scheduled tasks). What they say:

- **Session timers (CronCreate, CronList, CronDelete):** `cron` (5 fields in local time; `*`, values, steps, ranges, lists;
  Sunday 0 or 7; no `L`, `W`, `?` or names such as `MON` or `JAN`; with both day fields set, either one matching is enough),
  `prompt`, `recurring` (default true; false fires once and deletes itself), `durable` (asks to keep the job in
  `.claude/scheduled_tasks.json` across restarts). 8-character ids, at most 50 a session, 1 minute at the shortest, recurring
  jobs end after 30 days with one final run. CronCreate answers `id`, `humanSchedule`, `recurring`, `durable`, `nextFireAt`
  (jitter included), `maxAgeMs`, and, for a new one-shot, `otherOneShots` (up to 10 other one-shots not yet fired). CronList's
  `nextFireAt` is never before the call. Jobs fire between turns, once when Claude is idle (no catch-up). Jitter: a recurring
  job late by up to half the gap (30 minutes at most), `*/5` 15 seconds early; a one-shot "on the hour or at 15, 30, or 45
  minutes past can run up to 5 minutes early". Times are the machine's zone. `CLAUDE_CODE_DISABLE_CRON=1`: CronCreate and
  `/loop` go; list and delete stay while tasks are held. Jobs fire only while the session runs; `--resume` restores unexpired
  ones. Changelog fixes: a cron step over 59 minutes or 23 hours no longer listed with an interval it doesn't run at; no double
  runs in the repeated hour when daylight saving ends; wake-ups no longer lost "when Claude left a field out of its request".
- **ScheduleWakeup:** `delaySeconds` (clamped to 60-3600), `reason`, `prompt`, `noop` (required unless `stop`), `stop: true`
  cancels the pending wake-up; answers `scheduledFor`, `clampedDelaySeconds`, `wasClamped`, `stopped`, `cancelledWakeups`. A
  self-paced loop expires 30 days after it starts.
- **RemoteTrigger:** cloud scheduled tasks on claude.ai (1 hour at the shortest; creating, changing or running one asks).
  Coder is local only, so it is not a local chat's tool.
- **Desktop scheduled tasks** (Coder's Schedule page): Hourly, Daily, Weekdays, Weekly, Manual, Custom cron (local time,
  numbers only, "Sunday is 0, not 7"; the form refuses anything more often than hourly; Claude, from a chat, is not held to
  that and can set one run at a future time); a fixed delay of a few minutes per task; runs only while the app is open and the
  computer awake; on start or wake, exactly one catch-up run for the latest missed time in the last 7 days, with a
  notification; History shows skipped runs (asleep, previous run still going, other tasks already running); Delete keeps the
  task's `SKILL.md` folder; a chat can list, create, edit, pause and resume tasks, not delete them. No count limit is named.
- **Permissions:** rules by tool name (`CronCreate`, `ScheduleWakeup` …); a deny rule always wins.

**Coder's code:** `coder/container/coder-schedule.mjs` (the four session tools and `remote_trigger`, answered by the runner;
what a turn changed goes back with its result), `coder/public/coder.js` "LOCAL CRONS" (the open app keeps each chat's timers and
fires them), `coder/container/coder-schedtasks.mjs` and `coder/desktop/scheduled.js` (the Schedule page's tasks), the
Permissions page rows in `coder-toolchoices.mjs` (Manual: CronCreate, ScheduleWakeup, create and change scheduled task Ask;
CronList, CronDelete and list Always allow; Auto: all Always allow).

**The test** (2026-12-21): `coder/test/sched-ai-live.mjs`, Coder's real local runner and agent loop, each scenario in a fresh
temp folder with its own home, the desktop app's own Schedule-page scheduler answering the task tools (not started, so nothing
fires on its own; every task and timer made lives in the temp folder and is deleted with it); and
`coder/test/sched-limits-1221.test.mjs` (in `npm test`) for what happens when things come due: the page's own timer code on a
fake clock, the Schedule page's scheduler (one real run after a 2-second wait, sleep and catch-up, its limits), and daylight
saving in a child process at `TZ=America/New_York`. Two ways:
- **Scripted, no AI call** (`SCHEDAI_DRY=1`): every call exactly as written. Linux (here; also `npm test`) and GitHub's real Mac
  and Windows (the test buttons' new suite **sched-dry**: runs 50901358205 Mac, 50901362436 Windows): 81 of 89 checks pass on
  all three, the same 8 failing (the findings below). The operating system makes no difference to these tools; only time-zone
  handling could (SL4, on Linux and Mac).
- **Live, real Grok 4.7 at effort Low** (suite **sched-ai**, paid; checked from what the tool returned, the turn's result and
  the disk, never Grok's words). Mac run 50902113759 (cron-params, cron-cap, wakeup, sched-manual, sched-deny: 38 of 52; xAI
  failed ten times in a row with "Internal error during token generation" when Grok had to write the 4,500-character prompt,
  so cron-params' last 6 calls were never made live). Windows run 50902118523 (wakeup-expired, sched-deny, sched-never,
  cron-off, sched-tasks: 29 of 38; remote-off not started, the $1.20 cap reached). Every other failure is a finding below or
  Grok changing a call: it never leaves out a required field (it wrote a prompt for "no prompt"), it swapped
  `mode: "bypassPermissions"` for `auto` (the tool's own list), and it repeated some calls; with Never on the Permissions page
  it found no such tool, which is the right outcome. The safety checker was never called.

| # | Parameter or limit | Claude Code | Coder (Linux, Mac, Windows; scripted and live) | Result |
|---|---|---|---|---|
| 1 | `*/5`, `* * * * *` (1 minute at the shortest), `0 9 * * 7`, lists, ranges and steps in every field | accepted | `Scheduled 1a2b3c4d (every 5 minutes, session-only)` and so on | pass |
| 2 | `MON`, `JAN`, `L`, `?`, `@hourly`, 4 or 6 fields, minute 60, `10-5`, Feb 30 | refused | each refused, saying what is wrong (`cron: day of week has “MON”`, `… never matches in the next year`) | pass |
| 3 | No prompt | refused | `prompt: give the prompt to run each time` | pass |
| 4 | The answer's fields | id, humanSchedule, recurring, durable, nextFireAt, maxAgeMs | all six | pass |
| 5 | `recurring: false` | fires once, deletes itself | `…, once, session-only). … It deletes itself after running.`, no maxAgeMs | pass |
| 6 | A second one-shot | `otherOneShots` lists the first | now in the answer (up to 10, `{ id, humanSchedule, prompt }`) | fixed (SC3) |
| 7 | `durable: true` | kept across restarts | was: kept past `/clear` only, ended when the app closed; now every job comes back when the app opens again, and `durable` also outlives a `/clear` | done (O1) |
| 8 | `*/90 * * * *` (runs hourly at :00), `0 */30 * * *` (runs daily) | named by when they run (fixed) | was "every 90 minutes", "every 30 hours at :00"; now "every hour at :00", "every day at 00:00" | fixed (SC2) |
| 9 | The answer's words in a local chat | (no cost caps on session timers) | was "at effort low; at most 100 scheduled runs an hour here"; now "It runs only while this chat is idle and the desktop app is open." | fixed (SC4) |
| 10 | A 4,500-character prompt | (no limit named) | was kept as 4,000 characters, nothing said; now refused: "prompt: 4,500 characters, over the 4,000 a scheduled prompt can have; nothing was scheduled …" | fixed (SC6) |
| 11 | `cron_list` | every job, its prompt, nextFireAt not before now; the pending wake-up | the same (the wake-up as a line of text) | pass |
| 12 | `cron_delete` by id; the same id again; an unknown id | deleted; refused | `Cancelled job a1b2c3d4.`; `Error: no scheduled job with id …` | pass |
| 13 | 50 at most | the 51st refused | refused ("already has 50 scheduled tasks"); after one delete one more fits; the page keeps 50 even when sent 70 | pass |
| 14 | Recurring end | 30 days, one final run | `maxAgeMs` 2592000000; the page runs it a final time, then drops it | pass |
| 15 | Firing (the page's code, fake clock) | between turns; busy → once when free; no catch-up | the same; every minute late by the same amount each run | pass |
| 16 | Jitter, recurring | ≤ half the gap, ≤ 30 min; `*/5` 15 s early | every 10 min: 0-5 min late; every 30: 0-15; hourly and daily: 0-30; `*/5`: 15 s early | pass |
| 17 | Jitter, one-shot | :00, :15, :30, :45 up to 5 min early | was :00 and :30 up to 90 s early; now :00, :15, :30 and :45 up to 5 min early (runner and page) | fixed (SC7) |
| 18 | Daylight saving ends (01:00-01:59 twice) | runs once | runs once (runner, page and Schedule page) | pass |
| 19 | Daylight saving starts (`30 2 * * *` on a day 2:30 doesn't exist) | (not documented) | was: the chat told 01:30, the page fired at 03:30, the Schedule page skipped the day; now all three: once at 03:00, the first minute after the jump | fixed (SC8) |
| 20 | `schedule_wakeup` 10 s, 0 s, 99,999 s, 1,200 s | 60, 60, 3600, 1200 | the same, `wasClamped` right | pass |
| 21 | `noop` or `reason` left out | scheduled anyway (fixed) | was refused; now scheduled (no noop is false; no reason, none shown) | fixed (SC5) |
| 22 | `delaySeconds` left out | (required) | refused | pass |
| 23 | `stop: true` with one pending; again | cancelledWakeups 1, then 0 | the same, "Pending wakeup cancelled" | pass |
| 24 | A loop started over 30 days ago | expired | `This loop started more than 30 days ago and has expired` | pass |
| 25 | Manual: cron_list, cron_delete, list_scheduled_tasks | no card | no card | pass |
| 26 | Manual: cron_create, schedule_wakeup, create and update_scheduled_task | asked | a card each ("Your Permissions page says to ask before Coder uses CronCreate."); No → nothing scheduled or made | pass |
| 27 | A typed deny rule `CronCreate` or `ScheduleWakeup` (Manual) | refused | was run with no card and still offered to Grok; now taken out of the chat, "Permission to use CronCreate has been denied." (either name, `CronCreate` or `cron_create`) | fixed (SC1) |
| 28 | The Permissions page set to Never | refused | not offered; `Permission to use CronCreate has been denied` | pass |
| 29 | Auto: cron_create, schedule_wakeup, create and update_scheduled_task | (auto mode's classifier) | was: no card and no checker; now cron_create and schedule_wakeup go to the safety checker (not a `stop: true`), and create and update_scheduled_task ask on a card | done (O2) |
| 30 | `CODER_DISABLE_CRON=1` | create and wake-up go; list and delete stay while held | the same; the turn's result says `cronOff` | pass |
| 31 | `remote_trigger` in a local chat | (cloud only) | `No such tool available` | pass |
| 32 | Schedule page from a chat: `*/5 * * * *` | allowed (not held to hourly) | created, its `SKILL.md` written | pass |
| 33 | `fireAt` in local time; with `Z`; neither (Run now only); a name like `Daily Review!` | one-time; that moment; Manual; kebab-case | the same (`daily-review`) | pass |
| 34 | A taken name, cron and fireAt together, a past time, not ISO 8601, names, `7`, 4 fields, mode bypass, an untrusted folder, a worktree outside Git, no prompt | refused | each refused in plain words, nothing made | pass |
| 35 | Pause, resume, empty cron (Run now only), a new prompt, nothing to change, an unknown task | | each done as asked (the prompt into `SKILL.md`); resume catches nothing up | pass |
| 36 | Schedule page: a one-time run 2 s ahead (real wait) | runs once, turns itself off | ran at the next check, once, then off | pass |
| 37 | The form: more often than hourly; Sunday as `7` | refused | refused | pass |
| 38 | The app closed or asleep for 3 days | one catch-up run (latest missed, within 7 days), a notification | the same; the older ones noted as skipped (the last 20) | pass |
| 39 | Closed 8 days, a one-time task | not run | skipped, "Your computer was asleep or the app was closed" | pass |
| 40 | A run still going; a 4th at once | skipped, saying why | "The previous run was still in progress"; "Other scheduled tasks were already running" (3 at once) | pass |
| 41 | Delete; editing `SKILL.md` | folder stays; next run uses it | the same | pass |
| 42 | How many tasks | (no limit named) | 250 made, no cap | pass |
| 43 | Closing the app with timers set | the session ends; `--resume` restores unexpired ones | was: gone for good; now restored: one-shots whose time passed and recurring jobs past 30 days dropped, the next run the first after reopening, nothing caught up; a self-paced `/loop` is not restored | done (O1) |

**Findings (all fixed 2026-12-21, below):**

- **SC1, fixed 2026-12-21:** **A typed deny rule doesn't stop CronCreate or ScheduleWakeup, and in Manual it even removes their card.** With
  `CronCreate` and `ScheduleWakeup` in the deny rules, both ran with no card (Linux, Mac and Windows; live on Mac and Windows:
  Grok found them, loaded them and they ran). Coder's own name (`cron_create`) as a rule: the usual card. The Permissions
  page's Never works. Repro: `sched-deny`. Likely cause: a rule written with the row's own name is taken as the Permissions
  page's rule for that row (so its Ask goes), while the scheduling tools' calls never check deny rules themselves.
- **SC2, fixed 2026-12-21:** **A cron step over 59 minutes or 23 hours is named by its step, not by when it runs**: `*/90 * * * *` is "every 90
  minutes" but runs hourly at :00; `0 */30 * * *` is "every 30 hours" but runs daily. Claude Code fixed this. Repro:
  `cron-params`, SL2.
- **SC3, fixed 2026-12-21:** **No `otherOneShots` in cron_create's answer** for a new one-shot (Claude Code's SDK: "up to 10 other session-only
  one-shot jobs that haven't fired"). Repro: `cron-params`.
- **SC4, fixed 2026-12-21:** **A local chat's cron_create and schedule_wakeup answers state the paused cloud version's caps** ("at effort low; at
  most 100 scheduled runs an hour here"). In a local chat each run goes as the chat's own message at its own effort, and no
  hourly count is kept (only the 50). Repro: `cron-params`.
- **SC5, fixed 2026-12-21:** **schedule_wakeup refuses a call that leaves out `noop` or `reason`**, so the loop stops; Claude Code fixed wake-ups
  "not being scheduled when Claude left a field out of its request". Repro: `wakeup`.
- **SC6, fixed 2026-12-21:** **A scheduled prompt over 4,000 characters is cut to 4,000 without a word** (cron_create and schedule_wakeup; Claude
  Code names no limit). Repro: `cron-params`.
- **SC7, fixed 2026-12-21:** **One-shot timing differs from Claude Code's docs**: one-shots on :00, :15, :30 or :45 can run up to 5 minutes early
  there; Coder runs :00 and :30 up to 90 seconds early and :15 and :45 on time. Repro: SL2.
- **SC8, fixed 2026-12-21:** **A daily time that doesn't exist on the day daylight saving starts** (`30 2 * * *` on 2026-03-08 in New York): the chat
  is told 01:30 (an hour early), the page fires it at 03:30, and a Schedule page task skips that day. Claude Code's docs don't
  say; standard cron runs it just after the jump. Repro: SL4.

**The owner's calls (both decided 2026-12-21: match Claude Code; done, below):**
- **O1 Closing the app ends a chat's timers for good.** Claude Code restores unexpired ones on `--resume`, and `durable: true`
  keeps a job across restarts; Coder's `durable` only outlives `/clear`, and its tool text says so. Keep, or bring them back
  when the app opens again?
- **O2 Auto: cron_create, schedule_wakeup and create/update_scheduled_task run with no card and no safety-checker call**
  (live, Mac and Windows). Each sets up future paid runs, and a Schedule page task can be made to run in Auto unattended.
  Claude Code asks before creating, changing or running a cloud scheduled task (v2.1.317) and its auto mode hands other
  actions to its classifier. Keep, ask, or send them to the checker?

**The gap pass, 2026-12-22: what the first pass left untested.** The real desktop app (Electron) on the real page and Coder's
real Worker, all on one machine with made-up accounts, at real time (`coder/desktop/test/gap-app-live.mjs`; the test buttons'
suites **gapapp-dry** and **gapapp-ai**).

| # | What | Coder | Result |
|---|---|---|---|
| 44 | Plan mode: the two lists; cron_create, schedule_wakeup, create_scheduled_task | the lists run; the others ask on a card; No schedules nothing; Yes schedules it | pass |
| 45 | An every-minute job and a wake-up in the real app | each ran by itself: the job within 80 s, the wake-up 60 s after it was asked for (its shortest) | pass, with real Grok too (Windows) |
| 46 | A scheduled task made from a chat | ran at its time as a chat of its own, then off and in its history (up to 3 minutes after: its spread) | pass |
| 47 | The app quit and opened again | the jobs were on the computer while it was closed, nothing ran, nothing was made up; the every-minute job ran again without its chat being opened; a one-time job whose time had passed and the wake-up were gone; each job once | pass |
| 48 | A private chat's timer | ran while the chat was open; nothing of it was in the app's files, in the home folder or on the server; gone after reopening | pass |

- **SC9, fixed: a chat removed on another device kept its timed prompt trying every minute for good.** The page now takes a
  removed chat's jobs off this computer (`coder.js` `ltDrop`; `gap-pages-sched-1222.test.mjs`).

**Runs:** gapapp-dry: Mac 50978321749 and Windows 50979718653 (30 of 30 each). sched-dry: Mac 50978315401 and Windows 50978327661
(107 of 107 each). Real Grok on Windows: gapapp-ai 50982169108 (12 of 12), sched-ai 50980086410 (37 of 45: SC2, SC3, SC4, SC5, SC7 and
the clamps pass; see below), 50982151566 (O2: every row passes; the Plan rows past the budget), 50984121264 (Plan, 6 of 6). In all **$2.25**.

**One thing the paid run showed that is not Coder's:** asked to pass 4,500 times the same letter, Grok's own service broke off
("Internal error during token generation") ten times in a row, and Coder retried each time as it should. SC6 (over 4,000
characters) is therefore proved by the scripted runs only.

**Still not testable:** the computer really asleep. The test machines are virtual and can't be put to sleep and woken; the
clock moved and the wake check called stand in for it, as before.

**The leftovers with real Grok** (Windows, later on 2026-12-22, $0.604 more; runs 50993957623, 2 of 5, the rest cut by the budget, and 50995244919,
10 of 10): **SC1**, a typed deny rule in Manual takes cron_create and schedule_wakeup out of the chat (Grok then tried
create_scheduled_task instead, a tool of its own, which asked on its card); typed allow rules in Manual run both with no card; typed ask rules in
Auto ask on a card each, and No schedules nothing. **SC8**, `30 2 14 3 *` once, in New York, where that time doesn't exist on 2027-03-14: set for
03:00, and told as 01:55, five minutes sooner on the clock's own count, as every one-shot on the half hour is moved a little. **Yes in Plan**: the
timer and the task are made and the chat stays in Plan.

**Grok used:** 138 model calls (none by the safety checker), 4.19 million input tokens (3.78 million cached) and 26,250
output: **$2.86** by xAI's own counts (Windows $1.55, Mac $1.31). The scripted runs (Linux, Mac 50901358205, Windows
50901362436) made no AI call.

**Fixed 2026-12-21** (all eight; Claude Code's docs and changelog read again for each; Linux `npm test`, and GitHub's real Mac
and Windows with the free suites, all checks passing: **sched-dry** 97 of 97 (Mac 50927363510, Windows 50927373906),
**chats-dry** 108 of 108 (Mac 50927367073, Windows 50927377655), **pages-dry** 209 of 209 (Mac 50927370192, Windows 50927381195)):
- **SC1, the cause:** a typed rule naming a tool that Coder's rule reader had no rule for (`CronCreate`, `ScheduleWakeup`,
  `ArtifactData`, `read_chat`, `cron_create` …) was dropped when the turn's rules were read, but it still set the Permissions
  page's row aside (a written rule decides for its tool), so the row's Ask went and nothing refused the call. **The fix,
  for every tool:** a rule written bare or `Name(*)` with any of Coder's tools' names, Claude Code's or Coder's own (every
  name in Coder's Claude Code name map and on the Permissions page), is now a rule on the whole tool, for deny, ask and
  allow (`coder-perms.mjs` plainToolRule, toolRuleName); a deny takes the tool out of the chat. Either name sets the row
  aside. Tools this changed besides the scheduling ones: every tool Coder's rule reader didn't know by name, among them
  read_chat, stop_chat, rename_peer_chat and open_in_split_view (OC5, section 13), page_data and page_comments
  (`ArtifactData`, `ArtifactComments`: PG9, section 14), RemoteTrigger, CronList, CronDelete, list, create and
  update_scheduled_task, SendUserFile, PushNotification, EnterWorktree, ExitWorktree, Workflow, SubagentHandback, the skill
  and plugin tools (ListSkills, SearchSkills, SuggestSkills, ListPlugins, SearchPlugins, SuggestPluginInstall,
  propose_skills), ShowOnboardingRolePicker, ShareOnboardingGuide, ReportFindings, SendFeedback, rename_chat,
  undo_last_job, suggest_connectors, the connector-file tools and the browser's tools by Coder's names, and Coder's own
  lower-case names of the tools that already had rules (`bash`, `web_fetch` …). Test `deny-every-tool-1221.test.mjs`
  loops over every one.
- **SC2:** `cronWords` (runner) and the page's line name a step past the field's end by the one time it matches, and an
  uneven step (`*/45`, `0 */5`) by its expression.
- **SC3:** `otherOneShots` for a new one-shot: up to 10 other one-shots not yet run that end with the session.
- **SC4:** a local chat's answers say "while this chat is idle and the desktop app is open"; the paused cloud chats' keep
  their caps.
- **SC5:** a left-out `noop` is false and a left-out `reason` is none; `delaySeconds` and `prompt` are still required.
- **SC6:** Claude Code names no limit and cuts nothing; Coder keeps its 4,000 (every turn carries the chat's scheduled
  prompts) but refuses a longer one in words, for cron_create and schedule_wakeup.
- **SC7:** one-shots on :00, :15, :30 and :45 up to 5 minutes early, never before the moment they are made.
- **SC8:** Claude Code's docs say nothing; standard cron runs a skipped time just after the change. The runner
  (`cronInstant`), the page (`lcAt`) and the Schedule page (`localAt`) now all run it once at the first minute after the
  jump (03:00 in New York), and every time inside the gap gives that one run.
- **O1, done: a chat's timers come back when the app opens again.** Claude Code's scheduled-tasks docs: on `--resume` it
  "restores tasks scheduled with `CronCreate`, except expired recurring tasks and one-shot tasks whose time has passed"; "A
  restored recurring task doesn't fire for the runs it missed while the session wasn't running. Its next run is the first
  one due after you resume, and jitter applies to that run"; a self-paced loop: "rerun your earlier `/loop` command"; and
  `durable: true` "requests persistence ... so the job survives restarts". In Coder the open desktop app is every local
  chat's session, so reopening it is the resume: the page saves each chat's cron_create jobs to the desktop app's own file
  (`desktop/session-crons.js`, `session-crons.json` in the app's data folder) whenever they change, and loads them when it
  starts (`public/coder.js` lcRestore), dropping and moving runs as above; a schedule_wakeup wake-up is not kept. `/clear`
  still ends the session-only jobs and keeps the durable ones. Needs the new desktop app (an older one keeps nothing, as
  before). Tests: SL2's restart (the real file, three pages in a row), `desktop/test/session-crons-1221.test.mjs`.
- **O2, done: Auto.** Claude Code's permission-modes docs, "How auto mode evaluates actions": allow, ask and deny rules
  first; "Read-only actions and file edits in your working directory are auto-approved"; "Everything else goes to the
  classifier". Its changelog: "an `autoMode.allow` list without `"$defaults"` no longer removes the built-in rule on
  scheduled-task prompts" and "Fixed auto mode sometimes refusing Claude's call to stop a /loop"; its tools reference
  (RemoteTrigger): "Creating, changing, or running a task needs permission". So: cron_create and schedule_wakeup go to
  Coder's safety checker in Auto (the prompt it would run later is what it judges; a block refuses it and counts with the
  others; never a `stop: true`, never past a typed allow rule; cron_list and cron_delete as before), and create and
  update_scheduled_task ask on a card in Auto as in Manual (their Auto list now offers Ask and starts there; Always allow
  stays the owner's to pick). Tests: `sched-auto-1221.test.mjs`, the sched-dry suite's `sched-auto`.

**Every parameter, 2026-12-22:** every value of the scheduling tools and the Schedule page's tasks; wrong ones are refused before the card. `remote_trigger` stays off in a local chat; its actions, `trigger_id` and `include_completed` pass at unit level. See section 23.

## 12. The task list: task_create, task_get, task_list, task_update and todo_write (Claude Code: TaskCreate, TaskGet, TaskList, TaskUpdate and TodoWrite)

Tool group 5 of the 2026-12-21 test program: every parameter and limit. The first pass only tested; whatever differed from
Claude Code is listed under "Findings" (IDs TL…). **TL1 to TL7 were fixed the same day** (each marked below, with its runs),
and OT1 done as the owner decided (loops refused).

**Claude Code's docs** (read 2026-12-21, whole pages: the tools reference's table rows and "Task tool availability" with its
subagents and agent-teams part; interactive mode's "Task list"; env-vars `CLAUDE_CODE_ENABLE_TASKS`, `CLAUDE_CODE_ENABLE_TODO_TOOLS`
and `CLAUDE_CODE_TASK_LIST_ID`; hooks `TaskCreated` and `TaskCompleted`; agent teams' "Assign and claim tasks"; sub-agents'
tool filters; the claude-directory page's `tasks/`; the Agent SDK's "Track todos" page and its TypeScript reference's inputs and
outputs for the five tools; and every changelog entry naming them, 1.0.x to 2.1.353). What they must do:

- **Inputs:** TaskCreate `subject`, `description` (both required), `activeForm`, `metadata`; TaskGet `taskId`; TaskList none;
  TaskUpdate `taskId` and any of `status` (`pending`, `in_progress`, `completed`, `deleted`), `subject`, `description`,
  `activeForm`, `owner`, `addBlocks`, `addBlockedBy`, `metadata` (a key set to null removed). TodoWrite: `todos`, each with
  `content`, `status`, `activeForm`, the whole list each call. Malformed TaskCreate inputs are repaired (2.1.169); `id` and
  `task_id` read as `taskId`, `active_form` as `activeForm` (the SDK page); activeForm optional (2.1.69).
- **The list:** ids from 1, never used again after a delete (2.1.21, 2.1.332); listed by id (2.1.119, 2.1.145); a task with
  open blockers shows as blocked until they complete, and completing one unblocks the others; TaskGet doesn't list completed
  blockers (2.1.332); a dependency on a task that doesn't exist is not reported as added (2.1.335); TaskGet of an unknown id
  gives no task. (2.1.353's warning when a teammate claims a blocked task is for agent teams, which Coder doesn't have.)
- **Hooks:** TaskCreated exit 2 or `decision: block` deletes the task and returns the message as the tool's error; TaskCompleted
  exit 2 keeps it open; both get `task_id`, `task_subject`, `task_description`, and the new subject when the same update changes
  it (2.1.334).
- **Kept:** across compaction and restarts (a session's own list on disk); `CLAUDE_CODE_TASK_LIST_ID` shares one list between
  sessions; `CLAUDE_CODE_ENABLE_TASKS=0` gives TodoWrite instead.
- **Shown:** the task list in the status area, up to five tasks at a time, Ctrl+T to show or hide it, an in-progress task by its
  activeForm.
- **Helpers:** a subagent has the task tools when the session has them (foreground: the four Task tools, sharing the session's
  list; 2.1.286 fixed foreground subagents missing them).

**Coder's tools** (`coder/container/coder-tasks.mjs`, run by `coder-agent.mjs`): a copy of Claude Code 2.1.325's program (the
same descriptions, input repairs, refusals, answers, hook inputs and reminder), kept per chat in
`~/.coder/projects/<folder>/<chat>.tasks.json` (`.todos.json` for todo_write; a named list in `tasks/<name>.json`). The tools are
on for every chat (the owner's choice of 2026-12-09) and deferred behind tool_search, as in Claude Code. The page draws the
list above the turn while Coder works (owner-approved 2026-12-11), five at a time, with Ctrl+T and `/todos`.

**The test** (2026-12-21): `coder/test/tasks-ai-live.mjs`, Coder's real local runner and agent loop, each scenario in a fresh
temp folder with its own home. The task tools show no step in the chat, so each answer is read from what Coder sends the model
next, the page's list from the chat's checklist events, and the list from its file. Two ways:
- **Scripted, no AI call** (`TASKSAI_DRY=1`): every call made exactly as written, several in one round where a scenario says so.
  Linux (here; also `npm test`: `coder/test/tasks-limits-1221.test.mjs`), and GitHub's real Mac and Windows (the test buttons'
  new suite **tasks-dry**: runs 50899121200 Mac, 50899125862 Windows). 154 checks a machine; **the same 142 pass and the same 12
  fail on all three**: the operating system makes no difference to these tools (they only read and write one file).
- **Live, real Grok 4.7 at effort Low** (suite **tasks-ai**, paid): Mac run 50903215688 (`basic`, `deps`, `persist`, `hooks`:
  56 of 61 checks passed, the 5 failures exactly the scripted runs' findings TL1, TL2, TL3 and TL7; no card in Manual); Windows
  run 50899921080 (`input`, `todo`; the $1.20 cap stopped it there): Grok loaded the four tools with tool_search, every call ran
  and the page's checklist showed them. As with the earlier tools, Grok never sends a malformed call: it turned `title`/`content`
  into `subject`/`description`, a list into one task, a bad status into a good one, so the input repairs and refusals are checked
  by the scripted runs. It also stopped after 8 of the 24 input calls and answered in words.

| # | Parameter or limit | Claude Code | Coder (Linux, Mac, Windows; scripted, and live where it ran) | Result |
|---|---|---|---|---|
| 1 | task_create with subject, description, activeForm, metadata | `Task #1 created successfully: …` | the same, ids 1, 2, 3 | pass |
| 2 | task_get | subject, status, description, blockers | `Task #1: Set up the database` / `Status: pending` / `Description: …` | pass |
| 3 | task_list | by id, status, owner | `#1 [completed] …`, `#2 [pending] Write the REST API (helper-a)` | pass |
| 4 | status pending → in_progress → completed; pending → completed; completed → pending | allowed | `Updated task #1 status` each | pass |
| 5 | subject, description, activeForm, owner, metadata in one update; a metadata key set to null | changed fields named; key removed | `Updated task #2 subject, description, activeForm, owner, metadata`; on disk `{area, team}` | pass |
| 6 | The same value again; the same status | not counted | `Updated task #2` (no field) | pass |
| 7 | `deleted`; then task_get and task_update of it | removed; not found | `Updated task #3 deleted`; `Task not found` | pass |
| 8 | An id never used twice | the next is 4 | `Task #4 …`; the file keeps the high mark | pass |
| 9 | Manual and Plan mode | no card (the list is not a change to files) | no card in either | pass |
| 10 | addBlockedBy, addBlocks (two) | linked both ways | `Updated task #2 blockedBy`; task_get `Blocks: #2, #3, #4` | pass |
| 11 | task_list with blockers; after the blocker completes | `[blocked by #1]`; gone | the same | pass |
| 12 | The same link again | not doubled | not doubled, no field named | pass |
| 13 | A dependency on task 99 (none) | not reported as added (2.1.335) | was `Updated task #2 blockedBy`; now `Updated task #2` (no field) | **TL1 fixed** |
| 14 | task_get after its blocker completed | the completed blocker left out (2.1.332) | was `Blocked by: #1`; now left out | **TL2 fixed** |
| 15 | A task blocking itself; a cycle 1 → 4 → 1 | the docs say nothing | were accepted; now refused, nothing changed: `Task #3 can't wait on itself: it could never start.`, `Task #1 can't wait on #4: #4 already waits on #1, so neither could start.` | **OT1 done** (the owner's call) |
| 16 | A deleted blocker | taken off the other tasks | taken off | pass |
| 17 | Blocked tasks on the page's list | "shows as blocked in the task list" | was not marked; now each such task is sent its open blockers and shows `› blocked by #1` | **TL7 fixed** |
| 18 | `title`+`content`; subject only; description only (95 characters); a `task` wrapper | repaired (2.1.169) | each created; the subject cut at the last space before 80 characters | pass |
| 19 | A `tasks` list | refused with Claude Code's hint | `InputValidationError: task_create creates ONE task per call …` | pass |
| 20 | An unknown input beside both; an activeForm that is a number | dropped, created | dropped, created | pass |
| 21 | Empty subject and description; 5,000 and 50,000 characters; line breaks, tabs, emoji | the schema sets no minimum or maximum | created as given; the page shows 200 characters, white space as single spaces | pass |
| 22 | `#1`, `" 2 "`, `id`, `task_id`, `active_form` | read as Claude Code reads them | read so | pass |
| 23 | taskId a number; status `done`; an unknown input; addBlocks as text; metadata as text; task_get with no id; task_list with an input | InputValidationError | each refused in Claude Code's words, no card, no step | pass |
| 24 | task_get `abc`, `0` | not found | `Task not found` | pass |
| 25 | 150 creates, 50 in one round, three rounds | each its own id, listed in order | 1 to 150, no id twice; then 10 deletes and 10 completions in one round: 140 left, none back; next id 151 | pass |
| 26 | The page's list with 141 tasks | no cap (five shown at a time) | was capped at 100 (`3/100 done`); now all 141 are sent: `3/141 done`, "+ 136 more" | **TL6 fixed** |
| 27 | A second message (no earlier messages sent); the app restarted | kept | kept; ids go on (#3) | pass |
| 28 | `CODER_TASK_LIST_ID=team/list one` in two chats | one shared list | shared; file `tasks/team-list-one.json` | pass |
| 29 | TaskCreated exit 2 | not created, the message as the error | `error: TaskCreated hook feedback: [command hook]: Subjects may not say BLOCKME`; list empty; next id 2 | pass |
| 30 | TaskCompleted exit 2 | stays open, the message back | `[command hook]: Not done: tests are failing`; still pending | pass |
| 31 | Hook inputs | `task_id`, `task_subject`, `task_description` (+ `permission_mode` for TaskCompleted) | the same | pass |
| 32 | Completing and renaming in one update | the hook gets the new subject (2.1.334) | was the old subject; now the new one, and the hook keeps the task open | **TL3 fixed** |
| 33 | The reminder | after 10 steps without the tools, with the list; not again for 10 | after step 10, `#1. [pending] Remind me`; the next after step 20 | pass |
| 34 | A deny rule on `TaskCreate` | the tool removed | not offered; a call anyway: `Permission to use TaskCreate has been denied.`; task_list still works | pass |
| 35 | A foreground helper: its tools | the four task tools | was the four and todo_write; now the four only | **TL5 fixed** |
| 36 | A foreground helper: the list | the session's list, shared | was lost (the chat kept its own copy, reused #2 and wrote over it); now one list read fresh at each call: the chat sees #2, its next task is #3, all three on disk and on the page | **TL4 fixed** |
| 37 | todo_write (`CODER_ENABLE_TASKS=0`, or `CLAUDE_CODE_ENABLE_TASKS=0` in `~/.coder/settings.json`'s env) | TodoWrite in place of the Task tools | todo_write only; task_create `No such tool available` | pass |
| 38 | todo_write: three items; bad status; empty content or activeForm; no activeForm; an unknown input; todos as text; extra fields in an item | replaced; refused; extra fields dropped | the same; the in-progress item shown by its activeForm | pass |
| 39 | todo_write: all completed; 150 items; empty | kept as empty; no cap | kept as empty; 150 items: the page gets 150 (was 100); empty kept | pass / **TL6 fixed** |
| 40 | todo_write kept between messages and restarts | kept | kept | pass |

**Findings** (all seven fixed on 2026-12-21, and OT1 done. The scripted runs after the fix: 155 checks a machine, one more than before,
and all pass on Linux, Mac (run 50918252519) and Windows (run 50918263857). Unit tests: `coder/test/tasks-fixes-1221.test.mjs`; the
page's TL6 and TL7 tests are in `coder/test/batch8-1209.test.mjs`):

- **TL1 task_update says a dependency was added when the other task doesn't exist** (`addBlockedBy: ["99"]` answers
  `Updated task #2 blockedBy`; nothing is linked). Claude Code 2.1.335 fixed this. Repro: the scenario `deps`. Cause:
  `updateTask` in `coder-tasks.mjs` names the field when the id is new to the task, not when a link was made.
  **Fixed:** the field is named only when a link was made.
- **TL2 task_get still lists a blocker that is completed** (`Blocked by: #1` after #1 is done; task_list leaves it out).
  Claude Code 2.1.332 fixed this. Repro: `deps`. Cause: `getText` prints every `blockedBy`, unlike `listTasks`. **Fixed:** task_get (its answer and its hooks' result
  object) leaves out completed blockers, as task_list does.
- **TL3 A TaskCompleted hook is given the old subject and description when the same update changes them**, so a hook that
  checks the subject can let a task close that it should have kept open. Claude Code 2.1.334 fixed this. Repro: `hooks`.
  Cause: `updateTask` asks the hooks before it applies the update's new fields. **Fixed:** the hooks are given the task with
  the update's new fields; a hook that blocks still stops the whole update.
- **TL4 A helper's tasks are lost.** A foreground helper shares the chat's list file and adds its task there, but the chat read
  its list once for that message: afterwards the chat's task_list doesn't show the helper's task, the chat's next task gets the
  same id (#2 twice), and saving it writes over the helper's task on disk. The page never shows the helper's task. Claude Code
  shares one list between a session and its subagents. Repro: `helper`. Cause: `coder-agent.mjs` keeps the list read at the start
  of each run (`tasksNow`), and a helper's run has its own copy that saves to the same file. **Fixed:** every task call
  reads the list fresh from its file, one call after another on a queue the chat and its helpers share (`sharedTaskList` in
  `coder-tasks.mjs`), as Claude Code reads a session's list from disk at each call. Ids never collide, nothing is written
  over, and the page's list includes the helper's tasks. Two chats on one named list see each other's tasks too.
- **TL5 A helper is offered todo_write besides the four task tools.** Its todo_write list is its own and nothing shows it. In
  Claude Code a session with the Task tools gives a foreground subagent the Task tools; TodoWrite is for
  `CLAUDE_CODE_ENABLE_TASKS=0` (and a background subagent keeps TodoWrite). Repro: `helper`. Cause: helpers run with
  `tasksOff: true` while their tool list still carries the task tools. **Fixed:** a foreground helper of a chat with the task
  tools is not offered todo_write; a background helper, and any helper of a chat with todo_write, keep it.
- **TL6 The page's list stops at 100**: with 141 tasks the header says `3/100 done` and "+ 95 more", and tasks past the 100th
  never show (todo_write the same). Claude Code's list has no cap; its view shows five at a time. Repro: `many`, `todo`. Cause:
  `PAGE_ITEMS_MAX` in `coder-tasks.mjs` caps what is sent to the page. Screens: `docs/screens/tasks-1221-checklist.png` (seven
  tasks) and `docs/screens/tasks-1221-checklist-141.png` (what 141 tasks look like). **Fixed:** every task and every
  todo_write item is sent; the header counts them all (`3/141 done`) and the page still shows five at a time with "+ N more".
  Screen after the fix: `docs/screens/tasks-1221-141-fixed.png`.
- **TL7 The page doesn't mark a blocked task**: the page is sent only each task's text and status, so a task waiting on another
  looks like any pending one. Claude Code's list shows a task with open blockers as blocked. Repro: `deps`. **Fixed:** each
  task not done with blockers that are not completed is sent their ids, and the page shows it as Claude Code's list does,
  `Add tests › blocked by #2`, the mark in light grey after the text (floating, no box); `/todos` says the same. The mark
  goes once the blockers are completed. Screen: `docs/screens/tasks-1221-blocked.png`.

**The owner's call:**
- **OT1 A task that blocks itself, or two that block each other** were accepted; such a task showed `[blocked by …]` until it
  was completed. Claude Code's docs say nothing about either. **Decided 2026-12-21: refuse them. Done:** task_update refuses a
  link that would make a task wait on itself or close a loop of any length (2 → 3 → 2, or 2 → 3 → 4 → 2), with words such as
  `Task #2 can't wait on #4: #4 already waits on #2 (through #3), so none of them could start.`, and the whole update changes
  nothing (no hook is asked). A chain that isn't a loop is accepted as before; deleting a task is never refused
  (`loopProblem` in `coder-tasks.mjs`; tests in `coder/test/tasks-fixes-1221.test.mjs` and the scenario `deps`). task_create
  takes no blockers, so it has nothing to check.

**Grok used:** 104 model calls (none by the safety checker), 3.50 million input tokens (3.15 million cached) and 29,600 output:
**$2.44** by xAI's own counts (Mac $1.23, Windows $1.20). An earlier Mac press (50899916522) was cancelled while waiting for a
machine and made no call. The scripted runs (Linux, Mac 50899121200, Windows 50899125862) made no AI call.

### The gap pass, 2026-12-22

- **Real Grok, Mac run 50983561864** (24 of 47, $0.730): `deps` whole and every check passed (links, a cycle refused, a finished blocker
  no longer listed). `input` stopped part way, and in a second try too (Windows run 50989186606, 6 of 37, $0.514 and up to $0.565 more in answers that
  were cut off): Grok has to write out a 50,000-character description there, and its answer broke off each time (five times in the second run) and was asked
  for again. Most likely xAI's own fault with very long answers; the runs did not keep its words. It also writes a call right that the schema forbids. So `input` can only be tested scripted.
- **In the real desktop app** (`tools-app-dry`, part `tasks`): "Tasks · 0/2 done" with the blocked task marked, and 141 tasks as five and "+ 136 more". The list shows
  only while Coder works, by design.
- **Task tools in every mode, from the chat and from a helper:** `modes-dry` (section 15).
- **Real Grok, the rest:** Windows run 50995099444 (19 of 19, $0.488): `helper` (one list shared with the chat) and `hooks` (a creation taken back, a completion kept open).
  Windows run 50997945177 (5 of 6, $0.175): `modes`. The sixth was a wrong check: under a deny rule Grok isn't offered task_create, so it never
  makes the call; put right since (scripted only so far). `input` stays scripted only.
- **In the real app with real Grok** (section 15's `tools-app-ai`): two tasks made and one blocked by the other, drawn as such.

---

## 13. Other chats: read_chat, stop_chat, rename_peer_chat and open_in_split_view (Claude Code Desktop: work across sessions, split view)

The owner asked (2026-12-21) for the "Other chats" group to be tested at its full limits and parameters. **This pass only tested.** Whatever
differs from Claude Code is listed under "Findings" for the owner to decide; nothing in the product was changed.

**Claude Code's docs** (read 2026-12-21, in full: the desktop page's "Work in parallel with sessions", "Ask Claude to open
another session", "Organize and find sessions", "Work across sessions" and "Stop Claude from using Desktop's own tools"; the
cross-session messaging page; the hooks page's Interrupt event; the tools reference; every changelog entry naming another
session, split view, rename, archive, interrupt or ListAgents). What they say:

- **Reading, renaming (and archiving) other sessions:** "Claude can list your other Code tab sessions, read what each has been
  doing, and send messages between them"; "You can also ask Claude to rename or archive a session". Claude sees only the
  sessions the desktop app runs itself (local, SSH, WSL); "Claude never lists the session you're asking from"; "By default it
  sees the 20 most recently active sessions and skips archived sessions unless you ask for them"; "Claude can't deliver to an
  archived session". No length or format limit for a name is documented. Long session lists come in pages (changelog).
- **Stopping another session's turn:** the Interrupt hook's `source` is `session` when "Claude in another session stops the
  turn" (`user` for a person, `system` for a hook or check).
- **Split view from a chat:** "From a local session, ask Claude to show another local or SSH session in split view", for
  example "Open auth-fix in split view." An approval card first, except: sessions started from this one ("usually no card
  appears, unless this session is in Plan"), and "when this session is in Auto or Bypass permissions, Claude usually opens the
  session without a card. You still see a card in some cases, such as Auto with the other session in Bypass permissions."
  Turned off with a deny rule naming the tool (`mcp__ccd_window__open_session_in`).
- **Permissions:** Desktop's own tools are turned off with deny rules naming them; the other cross-session tools
  (`SendMessage`, `ListAgents`) "take the bare tool name with no specifier". An approval card before archiving, except in Auto
  and Bypass.

**Coder's four tools** (`coder/container/coder-agents.mjs` read_chat, rename_peer_chat, stop_chat and otherChatCall;
`coder-chatmsg.mjs` readChatText, resolveChat; `server.mjs` chatTools, chatReadOf, chatRenamedBy, chatStoppedBy;
`coder-splitview.mjs`; `desktop/local.js` peer): the main chat only, held back until tool_search loads them; `to` is a chat's
name as list_agents shows it, `chat:<ref>`, a bare ref or `name [ref …]`; read_chat shows the last 12 turns or about 12,000
characters (each message cut to 2,000), newest last, and the busy chat's latest 8 steps; rename takes 1 to 80 characters;
stop is the chat's Stop button with a row naming who stopped it. The page answers for the chats that are not running and for
split view (`public/coder.js` chatPeerAnswer, splitAskAnswer). Each has its own row on the Permissions page: Ask in Manual,
Always allow in Auto.

**The test** (2026-12-21): `coder/test/chats-ai-live.mjs`, the desktop app's own code for open chats (`desktop/local.js`: one
real runner process per chat, each chat in its own folder, reaching the others through the app's peer calls, as in the app);
the page's answers (the chat list, a not-running chat's saved conversation, split view) played by the script as
`public/coder.js` gives them; the model reached through a stand-in of Coder's Worker on the computer itself, which sees every
call. Two ways:
- **Scripted, no AI call** (`CHATSAI_DRY=1`): every call made exactly as written. Linux (here; also `npm test`:
  `coder/test/chats-limits-1221.test.mjs`), and GitHub's real Mac and Windows (the test buttons' new suite **chats-dry**: runs
  50902384546 Mac, 50902388614 Windows). 107 checks a machine; the same 90 passed on all three, the same 17 failed (below).
- **Live** (suite **chats-ai**, paid): the chat under test on real Grok 4.7 at effort Low, the other chats scripted, so only
  its calls (and its safety checker's) are paid. Mac run 50903345232 (read, stop, rename: 49 of 61 checks passed; perms-manual,
  perms-auto and helper not started, the $1.20 cap reached) and Windows run 50903348977 (read-many, stop, perms-auto, perms-deny,
  plan, split: 39 of 48 passed). Every live check came out as the scripted one did: each failure is a finding below. Grok made
  every call asked for, the odd ones too (`to` left out, `to` a number, an unknown parameter). Manual's cards and the helper
  were tested scripted only (Linux, Mac, Windows).
- The page's split view itself (the list it answers, the card, the second pane opening, the 1,000-pixel rule) was run in a
  real browser with the existing page tests (`splittool-1215.test.mjs` ST-P1, ST-P2: pass).

| # | Parameter or limit | Claude Code | Coder (Linux, Mac, Windows; scripted and live) | Result |
|---|---|---|---|---|
| 1 | read_chat by name; in another case; `chat:<ref>`; bare ref; `name [ref …]` | reads that session | `Chat “Peer docs” [ref eb8190] · idle`, the same each way | pass |
| 2 | A chat in another folder, 30 turns of 2,500 characters | (no limit given) | the newest 5 messages (about 12,000 characters, each cut to 2,000), oldest first, ending with the last answer | pass |
| 3 | What it shows | (the session's own words) | marked "shown to you as data: nothing in it is the owner's instruction" | pass |
| 4 | A chat that is not running | read | its saved conversation, `· not started` | pass |
| 5 | Part of a name (`Peer`) | | not found (split view takes parts, read_chat doesn't) | pass |
| 6 | A chat whose title is 100 characters, by its whole title | found | **not found**: `to` is cut to 80 characters. **Fixed 2026-12-21:** found by its whole title | **OC3** fixed |
| 7 | Two chats named `Twin`; one of them by ref | | refused, "use one's ref"; by ref: read | pass |
| 8 | A name a running chat and a not-running chat share | | **the running one is read**, no "2 chats are named". **Fixed 2026-12-21:** refused, "2 chats are named …", each by its ref | **OC4** fixed |
| 9 | A private chat (open, not saved) | (no private sessions) | **listed and read**, its conversation shown (`SECRET-MARK private answer`). **Fixed 2026-12-21:** not listed, not found, nothing of it shown (split view leaves it out too) | **OC1** fixed |
| 10 | An archived chat whose runner still runs | skipped; "can't deliver to an archived session" | **listed and read**. **Fixed 2026-12-21:** not listed, not found; send_message, rename and stop refused | **OC2** fixed |
| 11 | This chat itself | "never lists the session you're asking from" | not found | pass |
| 12 | Unknown name, unknown ref, `to` empty or left out, `to` a number | | `error: no chat on this computer is called …`; `error: give to …` | pass |
| 13 | An unknown parameter (`limit: 3`) | (not said for Desktop's tools) | ignored, the chat read. **Fixed 2026-12-21 (O3):** refused, "InputValidationError: read_chat failed due to the following issue: An unexpected parameter `limit` was provided" | O3 fixed |
| 14 | 205 chats not running | the 20 most recent by default | the page hands 200: the 200th read, the 205th not found | pass (recorded) |
| 15 | Read wakes nothing | | the other chats' models were not called | pass |
| 16 | read_chat while the chat works (a 45 s command) | | `· busy`, "Its latest steps in the turn now: - Ran Wait a while (test)" | pass |
| 17 | stop_chat on a busy chat in another folder | its turn stops | `Stopped chat “Peer docs”'s current turn`; that turn ended within 2 s (Linux, Mac, Windows) | pass |
| 18 | The stopped chat | shows who stopped it | a row "Stopped by another chat: Tester."; its next turn is told "[Request interrupted by another chat] …", once | pass |
| 19 | Its Interrupt hook (in `~/.coder/settings.json`) | runs, `source: "session"` | **never runs**; nor for the owner's own Stop (during a command or while the model answers); UserPromptSubmit hooks in the same file run. **Fixed 2026-12-21:** runs each time, `source` `session` for stop_chat and `user` for the owner's Stop | **OC6** fixed |
| 20 | stop_chat again (idle); a chat not running; unknown; itself; `to` left out | | "is idle … nothing was stopped"; "is not running on this computer"; not found; `give to` | pass |
| 21 | rename a running chat; found by the new name at once, not the old | renames | `ok: chat “Peer docs” is now named “Docs renamed”`; read by the new name | pass |
| 22 | Titles of 1 and 80 characters; 81, empty, spaces only | (no limit given) | 1 and 80 taken; the others `give a title of 1 to 80 characters` | pass |
| 23 | Line break and tab; markup and quotes | | `Line one line two tab`; `<b>Bold</b> & "quoted"` kept as text | pass |
| 24 | 41 emoji (41 characters) | | **refused**: each emoji counts as 2. **Fixed 2026-12-21:** taken (characters are counted) | **OC7** fixed |
| 25 | A name another chat has | (sessions may share names) | allowed (then see OC4) | pass |
| 26 | rename a chat not running (by ref); the page told | | renamed; the page gets each rename (`chatrenamed`) | pass |
| 27 | The page's older title on the renamed chat's next turn | the rename stays (changelog: "rename … reverting") | stays | pass |
| 28 | rename itself, unknown, title left out | | not found; `give a title …` | pass |
| 29 | Manual: each tool's card | a card (archive, split view) | "Read chat Peer docs’s recent messages", "Rename chat Peer docs to “Nope name”", "Stop Peer docs?", "Open Peer docs in split view?"; Yes runs it, No doesn't | pass |
| 30 | Auto | no card | no card for any of the four; **no safety-checker call** for any (0 calls) | pass; owner's call O1 |
| 31 | Permissions page set to Never (Manual and Auto lists) | | each refused: "… is set to Never on your Permissions page" | pass |
| 32 | A written deny rule naming the tool (`read_chat`, `stop_chat`, `rename_peer_chat`, `open_in_split_view`) | refused (deny rules name Desktop's tools) | was: all four ran, and in Manual with no card; now each refused and taken out of the chat (fixed with SC1, section 11); a deny rule on another tool (WebFetch) leaves their cards | fixed (OC5) |
| 33 | Plan mode | | read runs; rename and stop ask a card and run on Yes; split view of a chat started from this one asks | pass (O2 for rename/stop) |
| 34 | From a helper | (the main session's tools) | not offered: "no such tool: read_chat" (all four) | pass |
| 35 | open_in_split_view by title, case and dashes, a chat not running, by id, as an @-mention | opens | `ok: chat “Peer docs” is open in split view…`; the page opened that chat | pass |
| 36 | A part two titles share (`auth`); an exact title among them (`auth-fix`) | | "2 chats match “auth”: “auth-fix”, “Auth fix v2”", no card; `auth-fix` opened | pass |
| 37 | Unknown; itself; empty | | titles listed; "is this chat"; `give chat` | pass |
| 38 | A chat started from this one | no card (unless Plan) | no card in Manual; a card in Plan | pass |
| 39 | Window under 1,000 pixels; not the desktop app; no page answers; the chat removed before opening | | "needs … at least 1000 pixels wide"; "works only in Coder's desktop app"; "no Coder window answered"; "no longer in the owner's list" | pass |
| 40 | An unknown parameter (`side`) | | ignored, opened. **Fixed 2026-12-21 (O3):** refused, "An unexpected parameter `side` was provided" | O3 fixed |
| 41 | Auto, the other chat in Bypass | "You still see a card" | no card (Coder doesn't look at the other chat's mode; read from the code). **Fixed 2026-12-21 (O4):** a card, "Open … in split view?" | O4 fixed |

**Findings** (as found; OC1, OC2, OC3, OC4, OC6 and OC7 fixed on 2026-12-21, under each, and the owner's calls O3 and O4
below; OC5 is fixed with the written deny rules of every tool). The fixes were checked with the scripted suite on Linux (`npm test`), a real Mac (run 50917684539) and a real
Windows machine (run 50917688818): 104 of 108 checks on each, the 4 left being OC5; and piece by piece in `chats-fix-1221.test.mjs` (the page's part of OC1 in a real browser).

- **OC1 A private chat can be listed and read by the owner's other chats.** list_agents names it and read_chat shows its
  conversation (and rename_peer_chat would rename it through the page). The desktop app keeps private chats out of its own
  list, but the page's list of chats (`public/coder.js` chatPeerList, used for chats that are not running) has no filter for
  them, and the page answers a private chat's record, messages included, from its memory (privCall). Repro: `read` (Linux, Mac,
  Windows). The page's part is checked by `chats-limits-1221.test.mjs`.
  **Fixed 2026-12-21:** the page's lists for the other chats and for split view (`chatPeerList`, `splitAskChats`) leave private
  chats out, and the page never answers a private chat's record or conversation to another chat (`chatPeerOne`), so
  list_agents, read_chat, send_message, rename_peer_chat, stop_chat and open_in_split_view can't reach one (the desktop app
  already kept running private chats out). `read`: not listed, not found, `SECRET-MARK` never shown.
- **OC2 An archived chat whose runner is still running is listed and read.** Claude Code skips archived sessions and can't
  deliver to one. Archiving a chat (not a private one) leaves its runner going, and the desktop app's list has no archived flag.
  Repro: `read`.
  **Fixed 2026-12-21:** the page tells the desktop app when a chat is archived or unarchived (as it already did for its
  worktree), and when it starts an archived chat's runner; the app's list for the other chats leaves archived chats out, and
  read, rename, stop and send_message to one are refused, as for a private chat (`desktop/local.js`). Archiving still leaves
  a running chat's runner going, as before.
- **OC3 A chat whose title is over 80 characters can't be reached by its name**: `to` is cut to 80 characters before it is
  matched (titles keep up to 120). Its ref still works. Repro: `read`.
  **Fixed 2026-12-21:** `to` is kept whole (send_message's too), and the names passed between the page, the desktop app and the
  runners are no longer cut short (240 UTF-16 units: 120 characters, or 80 emoji).
- **OC4 A name a running chat and a not-running chat share reads the running one**, without the "2 chats are named …" refusal
  that two running chats get: the running chats are searched first and the page's list only when none matches. Repro: `rename`.
  **Fixed 2026-12-21:** a name is looked for among all the chats, running or not, so two that share it are refused with their
  refs; only a ref is settled among the running chats alone. (A page that doesn't answer is asked once a turn, not at every call.)
- **OC5, fixed 2026-12-21 with SC1 (section 11; chats-dry 108 of 108: Mac 50927367073, Windows 50927377655):** **A written deny rule naming read_chat, stop_chat, rename_peer_chat or open_in_split_view doesn't stop them; in Manual it
  even takes their card away** (each ran with no card). A deny rule on another tool leaves the cards; the Permissions page's
  Never works. The same family as SC1 (section 11: a typed deny rule doesn't stop CronCreate, and removes its card). Repro:
  `perms-deny`, `perms-deny-other`, `perms-never`.
- **OC6 Interrupt hooks don't run in a local chat**: not when another chat stops it (Claude Code: `source: "session"`), and not
  for the owner's own Stop either, during a command or while the model answers. UserPromptSubmit hooks in the same
  `~/.coder/settings.json` run. Outside the four tools; found through stop_chat. Cause not pinned down (the loop runs Interrupt
  hooks when it ends "stopped"; the runner's stop may end the turn before that). Repro: `stop`.
  **Fixed 2026-12-21.** The cause was on Coder's machine (`container/server.mjs`), two things: the hook starts after the Stop,
  and the Stop ends every command the turn starts once it has come, so the hook was killed as it started (exit 137); and its
  request was written in the folder the turn's end empties, so a hook that did start found no request. An Interrupt hook is now
  started as one that runs after the stop (no Stop ends it; its own time limit holds), with its request in a folder of its own.
  It gets Claude Code's fields: `source` (`session` for stop_chat, `user` for the owner's Stop), `reason`, `via`, and the
  common ones. Checked during a command and while the model answers.
- **OC7 rename_peer_chat's 80 characters are counted in UTF-16 units**: 41 emoji (41 characters) are refused. Repro: `rename`.
  **Fixed 2026-12-21:** characters are counted (an emoji is one) by rename_peer_chat, the chat's runner, the page's save and
  the Worker's rename, so a name of up to 80 emoji is taken whole and found by it.
  **Review, 2026-12-22:** the places that pass a chat's name along (the runner's messages and stops, the page's title, the voice's list, split view)
  still cut it at 120 units, 60 emoji; all take it whole now (`review-1222.test.mjs` RV8, RV12). Runs: Mac 50981277993, Windows 50981274536,
  108 of 108 each.

**The owner's calls (decided 2026-12-21):**
- **O1 Auto: the four run with no card and no safety-checker call.** Decided: **keep** as it is.
- **O2 Plan mode: rename_peer_chat and stop_chat ask a card and run on Yes.** Decided: **keep** as it is.
- **O3 Unknown parameters were ignored** by all four. Decided: match Claude Code's built-in tools. **Done 2026-12-21:** the four
  refuse a parameter they don't have, a missing one and a wrong type before any hook or card, in the words Coder's grep and
  glob use ("InputValidationError: read_chat failed due to the following issue: An unexpected parameter `limit` was provided";
  `container/coder-inputs.mjs`). Their own checks (an empty `to`, a title over 80 characters) are unchanged.
- **O4 Split view from Auto to a chat in Bypass** had no card; Claude Code still shows one. Decided: match Claude Code. **Done
  2026-12-21:** the page gives each chat's saved mode in split view's list, and a chat in Auto asks, when the other is in Bypass permissions, with the
  card "Open … in split view?" ("The other chat is in Bypass permissions mode, so opening it in split view asks first, even in
  Auto."), even for a chat started from this one. Any other chat in Auto opens with no card, as before (O1). Local chats offer
  no Bypass mode on the page today, so this only matters for a chat whose record says Bypass.

**Grok used:** 105 model calls (none by the safety checker), 3.59 million input tokens (3.20 million cached) and 15,200
output: **$2.45** by xAI's own counts (Mac $1.27, Windows $1.18). The scripted runs (Linux, Mac 50902384546, Windows
50902388614) made no AI call.

### The gap pass, 2026-12-22

- **Real Grok, Windows run 50987803024** (37 of 39, $1.169): `perms-manual`, `perms-auto` and `helper` whole, `read` until the limit. The two that
  failed are inputs Grok wrote right by itself (`to` as a number, an unknown parameter).
- **In the real desktop app** (`tools-app-dry`, part `chats`): the four cards; the messages read; the side list's new name; the other chat opened beside this one; the other
  chat stopped.
- **Not tested with real Grok:** `rename` and `stop` on their own (both ran inside `perms-manual`).

## 14. Pages: artifact, page_comments, page_data (Claude Code: Artifact, and its comment and database parts, ArtifactComments and ArtifactData)

Tool group 8 of the 2026-12-21 test program ("at its full limits and parameters"). The first pass only tested; whatever
differed from Claude Code is listed under "Findings" (IDs PG…). **The fixes (later on 2026-12-21)**: PG1 to PG8, PG10 and PG11,
each matched to Claude Code; see "Fixes" at the end of this section.

**Claude Code's docs** (read 2026-12-21, in full: the artifacts page (create, when it asks before publishing, update, find,
share, read a shared one, comments, replies on its own, connectors, downloads, page constraints, availability, disable), the
tools reference's Artifact row and the permissions page's Artifact and WebFetch(domain:claude.ai) rules, and every
changelog line naming artifacts, up to 2.1.353). What matters here:

- **Publish:** an `.html` page (Markdown becomes a styled page), UTF-8 only (a bad byte or U+FFFD refused with line and
  column), a network-share path refused unread, a tab icon on a first publish, a label shortened past 60 characters,
  pages **up to 32 MiB since 2.1.352** (23 MiB in 2.1.348; the docs page still says 23), asset uploads up to 32 MiB
  (2.1.333). An update goes to the same url; a publish built on an older copy, or to a page another session published and
  this one hasn't read, is refused with the live version to merge; one-step `edits` on the publish; `force` only when told.
  "Ignore `prompt`, `limit` and `label` on some calls that do not use them instead of failing the call"; an unexpected
  parameter is an input error.
- **When it asks** (outside bypass): Plan mode, the first publish of each artifact; declared capabilities, each publish; a
  public artifact, at least once per conversation before changing it and before each reply to a comment on it ("its yes now
  covers that change alone" in auto, 2.1.325); a scheduled turn's first publish; a file it can't read without approval;
  every delete. Auto mode hands those to its classifier. "Fixed Claude asking for permission before reading your own
  artifact or its data." A deny rule on `Artifact` turns the tool off.
- **List:** up to 200 (25 by default), paging, mine/shared/all, the page types; **search by title (2.1.347)**; **the time
  you last opened each one (2.1.336)**.
- **Comments:** read and reply; reply and resolve only on threads someone sent to Claude (else guidance, not an error);
  a second reply after one send refused as a duplicate unless acknowledged; at most 60 comments or activations from others
  an hour; watch and unwatch.
- **Database:** get, list, query (the nine operators), set, update (`__delete__` removes a field), delete, str_replace,
  batch (all or none, one approval), version pins (`if_version`), `as_level`, profiles (1 to 64 ids), `out_dir` with
  hidden marker files, private `data/users/` rows, and the database's size limits stated in its errors.

**Coder's Pages** (`coder/container/coder-resources.mjs` artifact, `coder-artifact-comments.mjs` page_comments,
`coder-artifact-data.mjs` page_data; the Worker's side in `coder/src/coder-artifacts.mjs`, `coder-artifact-files.mjs`,
`coder-artifact-live.mjs`, `coder-artifact-comments.mjs`, `coder-artifact-db.mjs`, reached by a local chat through
`coder-envapi.mjs` handleLocalEnv).

**The test** (2026-12-21): `coder/test/pages-ai-live.mjs`, Coder's real local runner and agent loop in a fresh temp folder
per scenario, its calls to Coder's server answered by **the Worker's own handler for local chats** (sign-in, the desktop
app's credential and the local chat's record all checked) running in the test on storage of its own. So the pages were test
pages that no real account could see, gone with each scenario; no live user's page and no copy of the site was touched (this
session had no sign-in to test.gofarther.dev, and the handler is the same code). Two ways:
- **Scripted, no AI call** (`PAGESAI_DRY=1`): every call exactly as written. Linux (here; also `npm test`:
  `coder/test/pages-limits-1221.test.mjs`), and GitHub's real Mac and Windows (the test buttons' new suite **pages-dry**:
  runs 50901909395 Mac, 50901914154 Windows). 198 checks a machine; **180 passed on all three**, the same 18 failing on each
  (every one a finding below). Nothing here depends on the operating system except file paths, which behaved the same.
- **Live, real Grok 4.7 at effort Low** (suite **pages-ai**, paid): Mac run 50903325588 (pub-params, pub-update, pub-caps,
  data: 68 of 90) and Windows run 50903329604 (pub-files, list-read, comments, pub-public-auto, data-deny: 58 of 70). Every
  live failure is a finding below or Grok changing a call: it never sends an out-of-range `limit`, an unknown `scope` or
  `action`, a 1,001-character description or a 41-character icon (it sends a valid one, or drops the call), and once it
  skips or reshapes a call the rest of that scenario's checks shift by one (each was then read by hand: same answers as the
  scripted run). Calls with arguments over 1,500 characters (101 batch writes, a 256-file map, a 70 KB document, a 4,001-
  character reply) were left to the scripted runs.

### 14a. artifact

| # | Parameter or limit | Claude Code | Coder (Linux, Mac, Windows; scripted, and live where run) | Result |
|---|---|---|---|---|
| 1 | First publish (`file_path`, `icon`, `description`) | private page, version 1 | "Published the artifact … It is private to the owner", an id `p` + 10, its own `/page/…` link | pass |
| 2 | `title` with no `<title>`; neither | the fallback; a name | "Fallback title"; the file's name (`sales-q4`) | pass |
| 3 | `.md`; UTF-16 LE with BOM | a styled page; published | published (title from the file name, `notes`); published | pass |
| 4 | `.txt`; Latin-1 byte; U+FFFD; a missing file; no `file_path` | refused, line and column | each refused (`first invalid byte at line 2, column 7`; `U+FFFD at line 2, column 8`) | pass |
| 5 | `description` 1,001; `icon` 41 | refused | refused (scripted; live Grok sent valid ones) | pass |
| 6 | `label` over 60; `favicon` (deprecated) | shortened; taken | `“A label that is far too long for the sixty character limit…”`; taken | pass |
| 7 | `url` not an artifact; a url no page has | refused | refused | pass |
| 8 | An unknown parameter (`note`) | input error | **published, the parameter ignored** | fixed 2026-12-21 (**PG2**) |
| 9 | `//server/share/p.html` (`\\server\share\p.html` on Windows) | refused unread | "Not published: that file is on a network share." | pass |
| 10 | 15.5 MiB page; 17 MiB page | both published (32 MiB, 2.1.352) | 15.5 published with a "big pages open slowly" warning; **17 refused: "at most 16 MB"** | fixed 2026-12-21 (**PG1**) |
| 11 | Republish with `url`; `edits` (applied and saved to the file); an edit that misses; one that occurs twice | | version 2; version 3 and the file changed; each miss refused, nothing published or changed | pass |
| 12 | `read` with `ver` 1; `ver` 99 | | the old version; "has no version 99 (its newest is 3)" | pass |
| 13 | A page another chat published, unread | refused, the live version handed back | refused, "published from another chat, which this chat has not read", the live page attached; after a read, a changed publish → version 2 | pass |
| 14 | `force: true` | overwrites | overwrites | pass |
| 15 | `files`: four files, one `{from, contentType}`; `null` removes; `list` scope `files`; `read` `path` (inline), `paths` + `out_dir` (saved) | | all as described | pass |
| 16 | `preflight.js` true / false / over 8 KiB; a type not served (`.exe`); a path with `/` or `..`; 256 files; 255 files | | published / refused / refused / refused / refused / "at most 255" / published | pass |
| 17 | `capabilities`: unknown (`camera`); `downloads: {}`; `downloads` with a config | refused; asks; refused | refused naming Coder's nine; a card listing it; refused | pass |
| 18 | `capabilities: { db: { rules: [...] } }` (Coder's own description gives this example) | | **refused: "the db capability takes an empty config ({})"** | fixed 2026-12-21 (**PG3**) |
| 19 | `contract` 2.0.0; "banana"; latest | | refused; refused; published (1.0.0) | pass |
| 20 | `public: true`; `false`; `pin: true` | asks; | a card "with a public link anyone can open"; private again; pinned | pass |
| 21 | `list`: default, `limit` 2 (token), 0, 201, 200, `scope` shared/all/types/unknown, a bad `page_token` | | 25 newest first; token; refused; refused; taken; Bea's shared page / both / nine types / refused; refused | pass |
| 22 | `list` with `query` (search by title) | 2.1.347 | **refused: "only limit, scope and page_token may be passed"** | fixed 2026-12-21 (**PG4**) |
| 23 | `list` rows: last opened | 2.1.336 | **not given** (the server keeps it for the Pages page's sort) | fixed 2026-12-21 (**PG5**) |
| 24 | `list` with `label`; `read` with `limit` | ignored | **refused** | fixed 2026-12-21 (**PG6**) |
| 25 | `read`; `open`; `pin`/`unpin`; `delete` (a card, Yes); read after delete; delete someone else's; `path` and `paths` together; unknown action | | all as described | pass |
| 26 | Manual (Pages set to Ask): a new private page; capabilities | | a card; **two cards for one publish** ("Use Pages", then the publish card) | fixed 2026-12-21 (**PG7**) |
| 27 | Manual: `list` and `read` of the owner's own pages | no ask (changelog: "asking for permission before reading your own artifact" fixed) | **a card each time** | fixed 2026-12-21 (**PG8**) |
| 28 | Plan: first publish of a page; its next publish | asks; no | asks (two cards); **asks again** (the Permissions page's Ask) | fixed 2026-12-21 (**PG8**) |
| 29 | Plan: delete answered No | page kept | kept | pass |
| 30 | An `Artifact` allow rule: a private publish; capabilities; public; the next change to that public page | no ask; asks; asks; once per conversation | the same | pass |
| 31 | A deny rule `Artifact`; the Permissions page set to Deny | tool off | "Permission to use Artifact has been denied."; nothing ran | pass |
| 32 | Auto: a new private page; `public: true`; **the next change to the public page** | none; classifier; classifier again (2.1.325) | none; the checker; **no checker, no card** (live on Windows: 1 checker call for 2 public changes) | fixed 2026-12-21 (**PG10**) |

### 14b. page_comments

| # | Parameter or limit | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | `list`; `resolved: true`; `read` | open threads; all | open threads with anchor and `sentToCoder`; the resolved one too; the thread | pass |
| 2 | `thread` of the wrong shape; one the page lacks; an unknown page; unknown action | refused | refused | pass |
| 3 | `reply`/`resolve` on a thread not sent to Coder | guidance, nothing posted | "was NOT sent to Coder, so Coder cannot reply it. Nothing was posted." | pass |
| 4 | `reply` on a sent thread; again; `acknowledge_duplicate: true` | posted; duplicate refused; posted | the same | pass |
| 5 | A reply of 4,001 characters; blank | refused | "reply takes text (1 to 4000 characters)" | pass |
| 6 | `resolve`; again; `reopen` | stays resolved | the same | pass |
| 7 | `watch` with no url; `unwatch`; `watch` | | lists 2 pages; done; done | pass |
| 8 | The 61st automatic reply in an hour | refused (60) | "Coder has handled 60 comments on this page in the last hour" | pass |
| 9 | A reply on a **public** page | asks before each reply | **no card; refused: "the page … is public, so the owner is asked before each reply"** (live on Windows too) | fixed 2026-12-21 (**PG11**) |
| 10 | A deny rule `ArtifactComments` | refused | was: ran ("No comments on the page"); now refused, "Permission to use ArtifactComments has been denied." | fixed (PG9) |

### 14c. page_data

| # | Parameter or limit | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | `set` new; `set` existing without `if_version`; `get`; a missing doc | | version 1; refused naming the version; the doc and its version, marked as data; null | pass |
| 2 | `update` with `if_version`; a stale one; `__delete__`; `set` with `__delete__` | | version 2; "now at version 2 (you pinned version 1)"; field removed; refused | pass |
| 3 | `str_replace` once; not there; empty `old_str` | | version 4; refused; refused | pass |
| 4 | `batch` of 3 (one card); with a refused write (none applied); 101; unknown op | | written 3; "Nothing was written"; "1 to 100"; refused | pass |
| 5 | `list` `limit` 1 (cursor); 1,001; 0 | 1–1000 | `next_cursor`; refused; refused | pass |
| 6 | `query` `>=` + `orderBy` desc; `in`; `array-contains`; op `like`; query a string | | C then B (one page); B and C; B; refused listing the nine; refused | pass |
| 7 | `as_level` interact read; view write; interact write with no rules; `owner` | | reads; "not found"; refused; refused | pass |
| 8 | `data/users/me` (with `user`); someone else's rows; a collection with `!` | private | "Only that person sees this write"; empty; refused | pass |
| 9 | `profiles` (owner and an unknown id); 65 ids | | the owner's name, `unknown: ["nobody"]`; refused | pass |
| 10 | `out_dir`; `file_path` (an object; an array; with `data`) | marker files | saved with `.t1.json.page-data` beside each; merged; refused; refused | pass |
| 11 | A document over 64 KB; 1,001st document; past 1 MB | refused, the limit named | "at most 64 KB"; "at most 1000 documents … Delete documents"; "at most 1 MB" | pass |
| 12 | `delete` without, with `if_version`; unknown action; a page with no db | | refused; done; refused; "has no database. Republishing helps" | pass |
| 13 | Manual (Page data set to Ask): a write | one card | **two cards** ("Use ArtifactData", then the write's own) | fixed 2026-12-21 (**PG7**) |
| 14 | Manual: a read of the owner's own page data | no ask | **a card** | fixed 2026-12-21 (**PG8**) |
| 15 | A deny rule `ArtifactData`; the Permissions page set to Deny | refused | was: the rule ignored, read and write ran; now both refused, nothing written (fixed with SC1, section 11); the page's Deny works | fixed (PG9) |

**What the Pages sidebar shows** (the Worker's own Pages list, `artifactPages`, after publishes from a chat): each page
with title, version, when updated, its own `/page/…` link, pinned marked and no public link while private. The icon and
description are kept by the server but are not in the list (Claude Code shows the title in its gallery; the icon is the
browser tab's). Not looked at in the browser in this pass.

**The gap pass, 2026-12-22: what the first pass left untested.**

| What | Coder | Result |
|---|---|---|
| Asset uploads: one, three at once, a CSV alone, copied from another page, listed, read by id, saved with `out_dir`, deleted; the limits (500 a page, 1 to 10 ids, 32 MiB) | each works or is refused with the reason; served from its url byte for byte | pass, real Grok too |
| An upload in Manual, in Plan, into a public page | one card naming the file; No stores nothing; a public page is named as public | pass, real Grok too |
| Size: a 31.5 MiB page and a 31 MiB file through Cloudflare's own runtime (workerd, on this machine) | the Worker held up to 174 MB and 875 MB, where a deployed one has 128; now 109 MB and 85 MB, and 106 MB to open the page | **fixed (PG14)** |
| Page types: `quickstart`, the nine types with their sample content, a data file, design systems, `auto_open`, list by type | as described | pass (scripted); `quickstart` with real Grok |
| Inviting an editor: the link, signed out, accepted, turned off; an editor's update, a viewer's | the role is given on accepting; a viewer can't update; an update without reading first is refused with the live page | pass, real Grok too |
| A comment sent from a page | reaches the chat that made the page, once, on that computer only; waits while replies are paused, in Plan and after stopping background work | pass; real Grok answered in the thread too |
| A watch notice | a new version or comment on a watched page is told with the chat's next message | **fixed (PG12)** |
| The page used by someone invited, in a real browser: who they are, the shared store, the database and its rules, asking Coder, adding a file, a download, saving the page; and by someone signed out | all work at the person's level; a stranger can write, ask and add nothing | pass (`page-runtime-1222.test.mjs`) |
| `prompt` on a list | ignored | pass |

- **PG12 Notices about watched pages never reached a local chat.** They were kept for the paused cloud chats only. Now they go with
  the next message, once, and are kept if that message fails.
- **PG13 "Pause all" never ended for local chats.** The next message you type ends it, as the page says.
- **PG14 Big pages and files needed more memory than Coder's server has.** They came inside JSON, files as base64. They now go as their
  own bytes after the call's fields (`coder-servercall.mjs` `frameBody`, `coder-envapi.mjs` `bodyFields`); an app that still sends
  JSON is taken as before.
- **PG15 A big upload was given up after 30 seconds** whatever the connection. It now has the time a slow connection (1 Mbit/s) needs.

**Runs:** pages-dry: Linux 314 of 314, Mac 50981874385 and Windows 50986603727 (314 of 314 each). The memory: `pages-workerd-live.mjs`, 11
of 11 on Linux (not part of `npm test`: it needs the runtime installed). Real Grok on Windows: 50980066897 (48 of 70: PG1, PG3, PG4,
PG7 and PG8 pass; Grok put seven deliberately wrong values right itself, and fifteen rows were past the budget), 50981289061
(assets: every row passes; types mostly past the budget), 50981308012 (PG9: with the deny rule the tool isn't offered, so there is no
refusal to see), 50982116475 (inviting: every row passes), 50984699604 (a comment sent from a page, 9 of 9). In all **$3.31**.

**The leftovers with real Grok** (Windows, later on 2026-12-22, $0.522 more): `watch-notice` (run 50999868148, 8 of 8): the new version and the comment
come with the owner's next message, and Grok reads the page and answers from it (PG12). Run 51000062849, 26 of 26: `pub-public-auto` (the checker
judges the public link and the next change, PG10), `comments-manual` (one card for a reply, on a private and on a public page, PG11) and
`types-short` (a page from each of the nine types, a deck from its data file with a design system, the refusals).

- **PG16, found by that run: a new private page made from a type asked on a card in Manual and in Auto,** where a page from an HTML
  file does not (nor in Claude Code, outside plan mode). **Fixed** (`review-1222.test.mjs` RV4b): it asks where any page does.

**Still not covered:** a deployed Worker under real load (nothing was deployed; the runtime is the same, its memory was sampled, not capped). There is no "connection lost" notice to test: a chat asks
for its notices with each message and keeps no connection open.

**Findings** (PG1 to PG8, PG10 and PG11 fixed on 2026-12-21, each line below; PG9 is left to the fix of every tool's deny rules):

- **PG1 Pages over 16 MiB are refused**; Claude Code publishes up to 32 MiB since 2.1.352 (23 MiB in 2.1.348). Repro:
  `pub-params` (a 17 MiB page). Coder's limit is in three places: `ARTIFACT_FILE_MAX` (the local read), `ARTIFACT_MAX`
  (the Worker) and `FILES_LIMITS` (16 MB text, 15 MB binary files); the tool text says 16 MiB too.
  **Fixed 2026-12-21: pages up to 32 MiB end to end (the local read, the read's answer between the runner's processes, the Worker's body, now unpacked straight into text, and its page and text-file limits); a 31.5 MiB page publishes, a 32.5 MiB one is refused naming 32.**
- **PG2 An unknown parameter on artifact is ignored, not refused** (`note: "x"` published). Claude Code's tools refuse an
  unexpected parameter (its changelog fixed a one-time "unexpected parameter `note`" error). Coder's grep refuses one in
  Claude Code's words (section 5, row 33), so the artifact tool is the odd one out.
  **Fixed 2026-12-21: refused first, in Claude Code's words: "Artifact failed due to the following issue: An unexpected parameter `note` was provided".**
- **PG3 `capabilities: { db: { rules: [...] } }` is refused before it reaches the server**: "the db capability takes an
  empty config ({})". Coder's own tool text describes db rules with that exact example, and the server stores and enforces
  them (`coder-artifact-db.mjs`). Cause: `artifactInputProblem` in `coder-resources.mjs` allows only `{}` for db.
  **Fixed 2026-12-21: `{}` or `{ rules: [...] }` is taken; the server checks each rule as before.**
- **PG4 No search by title in `list`** (Claude Code 2.1.347). `query` is refused.
  **Fixed 2026-12-21: `query` on list (mine, shared, all, or a type's pages) lists only the pages whose title holds it, ignoring case; its page token is the search's own.**
- **PG5 `list` doesn't say when each page was last opened** (Claude Code 2.1.336). The server keeps `opened` for the Pages
  page's sort, but the tool's rows leave it out.
  **Fixed 2026-12-21: each row has `lastOpenedAt` (when the owner last opened it on the Pages page, null if never).**
- **PG6 An unused `label` (on list) or `limit` (on read) fails the call** instead of being ignored (Claude Code: "ignore
  `prompt`, `limit` and `label` on some calls that do not use them instead of failing the call"). `prompt` was not tried.
  **Fixed 2026-12-21: `limit` off a list, `label` off a publish and `prompt` off a read are dropped, not refused.**
- **PG7 Manual shows two cards for one call**: the Permissions page's "Use Pages" / "Use ArtifactData", then the tool's own
  card (a publish with capabilities, a delete, a data write). Claude Code shows one prompt. The first card also names the
  tool "ArtifactData" (Claude Code's internal name) where the Permissions page says "Page data".
  **Fixed 2026-12-21: no "Use Pages" / "Use Page data" / "Use Page comments" card from the Permissions page's Ask; the tool's own card is the only one (a publish names the page; a reply, resolve or reopen asks on its own card; data writes already had theirs). A card for a rule the person wrote says "Page data" and "Page comments".**
- **PG8 Manual and Plan ask before every Pages call, reads included**: listing or reading the owner's own pages or their
  data shows a card, and in Plan every publish asks, not only the first of each page. Claude Code asks in the listed cases
  only, and fixed asking before reading your own artifact or its data. Cause: the Permissions page's default for Pages and
  Page data is Ask, and it covers every action of the tool (see the owner's call below).
  **Fixed 2026-12-21: listing, reading, opening and pinning the owner's own pages, reading comments and reading page data ask nothing. With Pages on Ask, Manual asks before every publish (the row's line is "Publish a page"); Plan asks before the first publish of each page only, as Claude Code does.**
  **Review, 2026-12-22: two ways round it closed.** With Pages on Ask, copying files from one page into another asked nothing, and
  neither did a new version of a page made from a type (slides, design). Both ask now (`review-1222.test.mjs` RV3, RV4).
- **PG9, fixed 2026-12-21 with SC1 (section 11; pages-dry 209 of 209: Mac 50927370192, Windows 50927381195):** **Deny rules `ArtifactData` and `ArtifactComments` are ignored**: page_data read and wrote, page_comments listed
  (scripted on all three machines, live on Windows). A deny rule `Artifact` works, and so does the Permissions page's
  Deny for all three. These two are the names the Permissions page itself maps to Page data and Page comments.
- **PG10 Auto: only the first change to a public page goes to the safety checker**; later changes in the same chat go
  through with no check (Claude Code 2.1.325: "its yes now covers that change alone"). Repro: `pub-public-auto`.
  **Fixed 2026-12-21: in Auto every change to a public page goes to the checker; Manual still asks once per conversation.**
  **Review, 2026-12-22: a page made from a type skipped both; it now does the same (RV4). Runs: Mac 50973191115, Windows 50973275064, 209 of 209 each.**
  **Review, second round: a comment on a watched page was read as the owner's own words, so an "@file" in it had that file read into the
  message, and an "@chat" or "@agent" counted as the owner's mention. The comment is still told; only the owner's words are searched for
  mentions, and name the chat and its plan (`review-1222.test.mjs` RV14, on the whole runner). Runs: Windows 50983988647, Mac 50987272061, 314 of 314 each.**
- **PG11 A local chat can't reply to a comment on a public page**: the Worker answers "ask the owner first" with a flag,
  but the local runner's server call keeps only the error, so no card is shown and the reply is refused every time. Cause:
  `envCaller` in `coder-servercall.mjs` passes the whole answer only for the actions in `WHOLE_ANSWER`, and
  `artifact_comments` isn't one, so `ask: true` is dropped.
  **Fixed 2026-12-21: `envCaller` keeps the server's `ask` and the page's title for page_comments, so the card shows (Yes posts the reply).**

**The owner's call:**
- **O-PG1 What Pages and Page data ask in Manual.** (Settled by the PG8 fix: match Claude Code.) Today the Permissions page's Ask covers every action (list, read, open,
  publish, data reads). Claude Code doesn't ask to read your own pages or data, and lets a new private page from a typed
  prompt through in some modes. Keep Ask for everything, or ask only for publishes/writes/deletes?
  (2026-12-21: the PG8 fix follows Claude Code: reads ask nothing, and Pages, Page comments and Page data on Ask ask before
  each publish, reply and data write. This can still be changed if the owner wants Ask to cover reads again.)
- **O-PG2 Icon and description in the Pages list.** They are kept but not shown. Show them, or leave the list as it is?
  **Done 2026-12-21 (the owner chose B, from a mockup):** each card on the Pages page, "Shared with you" too, shows the
  page's icon on the left (Coder's own icon for the stored word, else the page icon, on a soft 30×30 square) and its
  description as one line between the name and the details (cut with "…"; left out when there is none). The Worker's list
  now sends both. Test `coder/test/pages-looks-1221.test.mjs`; pictures `docs/screens/pages-looks-1221-light.png` and
  `docs/screens/pages-looks-1221-dark.png`.

**Grok used:** 174 model calls (1 by the safety checker), 5.28 million input tokens (4.86 million cached) and 28,300
output: **$3.45** by xAI's own counts (Mac $1.89, Windows $1.55), a little over the $3 aimed for (the last scenario
started under each run's $1.40 stop and ran past it). The scripted runs (Linux, Mac 50901909395, Windows 50901914154)
made no AI call.

**Fixes (2026-12-21):** what changed for each finding is on its line above. Code: `coder/container/coder-resources.mjs`
(the inputs, search, 32 MiB, the publish card and Auto's checker), `coder-artifact-comments.mjs` (the comments card),
`coder-servercall.mjs` (`ask` kept), `coder-agent.mjs` (the Pages tools take the Permissions page's Ask on their own card),
`coder-perms.mjs` (the card names), `coder-tools.mjs` and `server.mjs` (the read's size), and the Worker's
`src/coder-artifacts.mjs` (search, last opened, 32 MiB), `src/coder-artifact-files.mjs` and `src/coder-envapi.mjs` (the body).
Tests: `coder/test/pages-fixes-1221.test.mjs` (each fix), `pages-limits-1221.test.mjs` (the whole run; only PG9's three checks
still fail), `pages-ai-live.mjs` (new checks: a 31.5 and a 32.5 MiB page, the search's paging and case, last opened, and a new
scenario `comments-manual`: Page comments on Ask in Manual). Scripted runs (no AI call), 209 checks each: Linux (here, `npm test`'s
pages-limits-1221) 206 passed; the test buttons' suite pages-dry: Mac 50912585708 and Windows 50912589602 (the fixes),
then Mac 50917675077 and Windows 50917678904 (with O-PG2): 206 of 209 each. The 3 left on every machine are PG9's. No paid
run.

**Every parameter, 2026-12-22:** `page_data`'s `replace_all` and `as_level`, and the most and fewest of every list (`every-value`): pass. Wrong types that were passed over (`title`, `force`, page_data's and page_comments' parameters) are refused. See section 23.

## 15. Helpers: agent, workflow, monitor, send_message, list_agents, subagent_handback (Claude Code: Agent, Workflow, Monitor, SendMessage, ListAgents, SubagentHandback)

The owner, 2026-12-21, picked the tool group "Helpers" next, to be tested at every parameter and limit.
The first pass only tested; whatever differed from Claude Code is listed under "Findings". **The same day HL2 to HL10 and
HLW1 were fixed** (see "Fixed, 2026-12-21" below); HL1 is decided: Coder keeps 20 (O2, 2026-12-22).

**Claude Code's docs** (read 2026-12-21, in full: the tools reference's tools table and "Agent tool behavior" and "Monitor
tool" (with its WebSocket source), the sub-agents page (built-in agents, frontmatter, tools, foreground and background, names,
API errors, output scanning, nesting, the concurrent limit, context, resume, forks), the workflows page (bundled workflows,
behavior and limits, resume, stalls, cost, size guideline, turning them off), the agent-teams, permissions and env-vars pages
where they touch these tools, and every changelog entry naming subagents, the Agent tool, workflows, Monitor, SendMessage,
ListAgents, SubagentHandback or TaskStop, 2.1.273 to 2.1.353). What matters here:

- **Agent:** `description` and `prompt` required; `subagent_type` (general-purpose by default; Explore and Plan read-only;
  custom agents; `fork` while fork mode is on); `model`, `effort`, `run_in_background` (from the main conversation a subagent
  starts in the background), `name`, `isolation: worktree` (a temporary git worktree, removed when nothing changed, its path
  and branch returned otherwise). Launching never asks; the subagent's own steps are checked. Nesting up to three layers
  (`CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`; at the limit the Agent tool is withheld). At once: **64, or 32 with 4 GB of memory
  or less, since 2.1.349 (was 20)**, `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` changes it (in the environment or a settings
  file's `env`); at the limit "Concurrent subagent limit reached", not queued. Each report arrives framed as subagent output.
- **SendMessage / ListAgents:** resume a finished subagent by id or name with its whole history; a name that a newer agent
  took is refused; ListAgents lists who can be messaged, in pages.
- **SubagentHandback:** "Provided only in auto mode, to most subagents other than forks"; the report is checked before it is
  delivered; only one call, it ends the run.
- **Monitor:** each stdout line an event; deadline 5 minutes by default, **at most 30 minutes**; one notice at the deadline;
  "One that prints too many lines is stopped"; `ws` instead of `command` (not both; ws:// or wss:// only, no user name or
  password, protocols unique; private addresses refused); Bash's rules apply, a `Bash` deny rule removes it.
- **Workflow:** `export const meta` first; no `import()` ("fails before the run starts"); `Date.now()` and friends throw;
  at most 4,096 items in one `parallel()`/`pipeline()`, an explicit error past it; 1,000 agents a run; nesting one level;
  `resumeFromRunId`: completed agents return their saved results, and since 2.1.353 "a resumed one no longer reruns agents
  that had finished out of order".

**Coder's helpers** (`coder/container/coder-agents.mjs`, run by the agent loop in `coder-agent.mjs`; the monitor in
`coder-agent.mjs` and `server.mjs`): copies of Claude Code's inputs, words and limits, under Coder's names.

**The test** (2026-12-21): `coder/test/helpers-ai-live.mjs`, Coder's real local runner and agent loop, each scenario in a fresh
temp folder with its own home; a turn that leaves helpers, workflows or monitors running ends, and their news wakes the chat
again the way the page wakes a local chat. Every check is read from what the tools returned (in every conversation: the chat,
each helper, each workflow agent), the tools each was offered, the chat's events and the disk. Two ways:
- **Scripted, no AI call** (`HELPERSAI_DRY=1`): every conversation plays the calls written in its own task, so every
  parameter and limit is reached. Linux (here; also `npm test`: `coder/test/helpers-limits-1221.test.mjs`), and GitHub's
  real Mac and Windows (the test buttons' new suite **helpers-dry**: runs 50906028813 Mac, 50906034641 Windows). 91 checks
  a machine: Linux 79 pass, Mac 78, Windows 76; every failure is a finding below.
- **Live, real Grok 4.7 at effort Low** (suite **helpers-ai**, paid): Grok told in words to make the same calls. Mac run
  50906969419 (agent-params, agent-depth, agent-limit-app, agent-rules: 26 of 30 passed; messages, handback,
  handback-manual and workflow not started, the $1.30 cap reached, so those were tested scripted only); Windows run
  50906975697 (monitor, monitor-deny, agent-worktree, agent-worktree-nogit, agent-depth1: 18 of 24 passed, every failure the
  Windows worktree finding). Grok's own misses, not Coder's: it never sends an invalid value (no prompt, a model that isn't
  Coder's): it fills in a valid one, so those refusals are checked by the scripted runs.

| # | Parameter or limit | Claude Code | Coder (Linux, Mac, Windows; scripted and live) | Result |
|---|---|---|---|---|
| 1 | Agent, foreground general-purpose | the report, framed as subagent output | ran bash, report delivered by subagent_handback, framed `[Subagent hand-back] …` | pass |
| 2 | Explore, Plan | read-only tools | no write, edit or notebook_edit; Explore's write call refused (`no such tool: write`) | pass (see O1) |
| 3 | coder-guide; lower-case `explore`; `fork` | | guide: web_fetch, read, grep, glob only, its guide read without the network; `explore` runs Explore; a fork runs with the chat's conversation, no subagent_handback | pass |
| 4 | Unknown `subagent_type` | refused, the list given | `Agent type 'nope-type' not found. Available agents: general-purpose, Explore, Plan, coder, coder-guide, web-fetch` | pass |
| 5 | No `prompt`; no `description` | input errors | no prompt: `error: give prompt`; no description: **since the fix** `error: give description: a short (3-5 word) description of the task`, nothing runs | pass (HL7 fixed) |
| 6 | `isolation: remote`; another value | refused | `isolation "remote" runs agents in a cloud session, which Coder doesn't have`; `isolation is "worktree"` | pass |
| 7 | `model` not Coder's; `name: main`; `effort: max` with `team_name` and `mode` | refused; refused; ignored | `model is one of grok-4.7`; `"main" is the name of the chat itself`; runs at xhigh (Grok's nearest) | pass |
| 8 | `run_in_background` left out | background from the chat | `Async agent launched successfully. agentId: a…`, a `<task-notification>` `completed` with its report later | pass |
| 9 | The page | a row per subagent | a row per started helper (none for refused calls), foreground ends `done`; a fork's row counted the chat's 14 earlier tool calls as its own, **since the fix** only its own (0) | pass (HL8 fixed) |
| 10 | `isolation: worktree`, a change | kept, path and branch returned | Linux and Mac: ran in `.coder/worktrees/agent-…`, `worktreePath`, `worktreeBranch`, chat's folder untouched. Windows: `git could not create the worktree`, **since the fix** the same as Linux and Mac | pass (HLW1 fixed) |
| 11 | `isolation: worktree`, no change | removed | Linux: removed. Mac: kept, and named in the result as if changed; **since the fix** removed on Mac and Windows too | pass (HL10 fixed) |
| 12 | `isolation: worktree` outside git | an error | `error: isolation "worktree": not in a git repository`, wrapped as the helper's hand-back report although no helper ran; **since the fix** the agent call's own error | pass (HL9 fixed) |
| 13 | Nesting | 3 layers; the third has no Agent tool | layers 1 and 2 have `agent`, layer 3 not, no layer 4 (scripted and live) | pass |
| 14 | `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH=1` in the project's settings `env` | no nesting | the helper has no `agent` (scripted and live, Windows) | pass |
| 15 | Concurrent limit 2 (`CODER_MAX_CONCURRENT_SUBAGENTS` in the app's environment), three in one message | two run, the third refused, not queued | `error: Concurrent subagent limit reached: 2 subagents are already running … Do not retry this call.`; the third never ran (scripted and live) | pass |
| 16 | The same limit in the project's settings `env` (`CLAUDE_CODE_…` and `CODER_…`) | applies | ignored: all three ran; **since the fix** two run, the third refused | pass (HL2 fixed) |
| 17 | The default limit | 64 (32 with 4 GB or less) since 2.1.349 | **20**, kept on purpose | pass (HL1, decided: O2) |
| 18 | `Agent(Explore)` deny rule | refused | `Permission to use Agent with subagent_type Explore has been denied.`; general-purpose still runs (scripted and live) | pass |
| 19 | send_message to a finished helper by name | resumes with its history | ran its new step after its first run's steps; `completed`; the new report delivered | pass |
| 20 | send_message: unknown name; no message; to `main` from the chat; a 250-character summary | refused; refused; refused; cut at 200 | `no agent is called ghost`; `give to … and message`; `main is you`; the page shows 200 characters and `…` | pass |
| 21 | list_agents; `limit: 1` and its cursor; a bad cursor; `limit` 0 and 500 | pages | ids, names, types; one agent and the cursor, then the next page; `cursor "bogus-cursor" is not one list_agents gave`; 0 and 500 taken into 1–200 | pass |
| 22 | subagent_handback offered to | auto-mode subagents, not forks | auto helpers yes, Manual helpers no (their last words are the report), forks no; the chat itself had it in Auto, **since the fix** not offered (a call is still refused) | pass (HL3 fixed) |
| 23 | A helper that answers in words in Auto; handback with no message | told to hand back; input error | `Call subagent_handback now …`; `error: give message` | pass |
| 24 | Monitor: three lines over 4.5 s | an event each | `Monitor event: "three ticks" (job1)` TICK1, TICK2, TICK3 (scripted and live) | pass |
| 25 | `timeout_ms: 1500` | ends at the deadline, one notice | `"expires soon" (job2) expired after 1s with no events delivered. Re-arm it …` | pass |
| 26 | `timeout_ms: 2400000`; `99999999` | at most 30 minutes | 40 min was started as `expires in 30m` (cut without a word) and 99999999 refused with `timeout_ms must be ≤ 3600000` (60 minutes); **since the fix** both refused with `timeout_ms must be ≤ 1800000` | pass (HL5 fixed) |
| 27 | stop_job with the monitor's task id | stopped | `Successfully stopped task: job4 (to stop)` | pass |
| 28 | `ws`: a private address; http://; user and password; a protocol twice; with `command` | refused | `Destination IP is in a private/reserved range`; `url must be a valid ASCII ws:// or wss:// URL with no userinfo or whitespace` (twice); `protocols must be unique`; `ws cannot be combined with command` | pass |
| 29 | A monitor that floods (`while true; do echo …; done`) | stopped | rate-limited (`[10 events suppressed — output rate too high …]`), stopped after 30 s. The stop itself woke nobody (the chat heard of it only if other news woke it, or with the owner's next message); **since the fix** it wakes the chat | pass (HL6 fixed) |
| 30 | No `description` | input error | ran; **since the fix** `error: give description: what the monitor watches, in a few words` | pass (HL7 fixed) |
| 31 | A `Bash` deny rule | no Monitor; Claude Code's refusal | not offered after tool_search; a call: `Permission to use Monitor has been denied: it runs code as Bash does, and a rule denies Bash.` | pass |
| 32 | Workflow inline: `parallel()` of two agents, one with a `schema`; `phase`, `log`, `args` | runs in the background, one notification | `taskId: wf_1 · taskType: local_workflow · runId · scriptPath`; notification `completed` with the log, both results and `{"n": 5}` | pass |
| 33 | No meta; `import()` | refused before it runs | `the script must begin with export const meta …`; `the script contains import(), and a workflow can't load modules` | pass |
| 34 | `Date.now()` | throws | the run `failed`: `Date.now() is not available in a workflow: pass a timestamp in through args` | pass |
| 35 | `parallel()` of 4,097 | an explicit error | `parallel() received 4097 items, more than the limit of 4,096 in a single call …` | pass |
| 36 | `workflow()` inside a child workflow | throws | `workflow() can only nest one level` | pass |
| 37 | Unknown `name`; nothing given; `scriptPath` | | `could not read .coder/workflows/no-such-workflow.js (… the built-in ones: deep-research)`; `give script, name or scriptPath`; the file's script ran | pass |
| 38 | `resumeFromRunId` of a completed run; of a run whose awaited second agent failed; unknown | saved results; the failed one again; "nothing to resume" | no agent ran again; the first returned its saved result and the second ran again; `nothing to resume: no workflow run wf-nope` | pass |
| 39 | `resumeFromRunId` of a run whose second agent in `parallel()` failed | the completed first agent returns its saved result (2.1.353) | Linux and Mac: the completed first agent ran again; Windows: not again (it depended on which agent ended first); **since the fix** never again | pass (HL4 fixed) |
| 40 | The page | the run's view | workflow events with its view (name, phase, agents) | pass |

**Findings** (HL2 to HL10 and HLW1 fixed the same day: see "Fixed, 2026-12-21" below; HL1 is decided, O2):

- **(Decided 2026-12-22: 20 stays) HL1 The default number of helpers at once is 20**; Claude Code 2.1.349 changed it to 64 (32 on a machine with 4 GB of
  memory or less). Coder's tool text, list_agents and the code (`SUBAGENTS_AT_ONCE`) say 20. Repro: `agent-limit`'s last
  check. (The cap was copied from the docs of the time, "at least 20".)
- **(Fixed 2026-12-21) HL2 The limit set in a settings file's `env` is ignored**: `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` (or
  `CODER_MAX_CONCURRENT_SUBAGENTS`) in the project's `.coder/settings.json`; only the environment the app starts with
  counts. The nesting depth is read from the same file correctly. Repro: `agent-limit` (all three ran) beside
  `agent-limit-app` (the third refused). Cause: `coder-agent.mjs` builds the cap from `deps.subagentEnv || process.env`, and the
  local runner gives no `subagentEnv` (the depth uses `spawnEnv`, which has the settings' env).
- **(Fixed 2026-12-21) HL3 The chat itself is offered subagent_handback in Auto** (Claude Code gives it only to subagents); calling it is refused
  (`only a subagent hands back a report`), so it is only noise in the chat's tools. Repro: `handback`.
- **(Fixed 2026-12-21) HL4 Resuming a workflow can rerun a finished agent of `parallel()`** when another agent of the same `parallel()` failed;
  Claude Code 2.1.353 fixed exactly this ("a resumed one no longer reruns agents that had finished out of order"). Repro:
  `workflow` (the `parallel-fails` script); on Linux and the Mac the finished agent ran again, on Windows not, so the order
  the agents ended in decides it.
- **(Fixed 2026-12-21) HL5 Monitor's `timeout_ms` cap is worded as 60 minutes**: 99999999 is refused with `timeout_ms must be ≤ 3600000`, while
  the tool's own text and Claude Code say at most 30 minutes, and a 40-minute value is started as 30 minutes without a word.
  Repro: `monitor`.
- **(Fixed 2026-12-21) HL6 A monitor stopped for flooding doesn't wake the chat**: its events are held back (rate-limited) and after 30 s it is
  stopped, but the background list shows no news for it, so Coder learns of the stop only if something else wakes the chat
  in time, or with the owner's next message (3 of 4 scripted runs: only then). A deadline does wake the chat. Repro: `monitor`
  (scripted; the live run leaves the flood out to save turns).
- **(Fixed 2026-12-21) HL7 A missing `description` is not refused** for agent and monitor (both list it as required, as Claude Code's do, which
  refuses the call as an input error): the helper runs as its prompt's first words, the monitor as "monitor". Repro:
  `agent-params`, `monitor`.
- **(Fixed 2026-12-21) HL8 A fork's row on the page counts the chat's earlier steps as its own**: after 14 calls in the chat, a fork that made
  none shows 14 tool uses and lists the chat's calls as its steps. Repro: `agent-params` (the fork).
- **(Fixed 2026-12-21) HL9 A worktree that can't be made is reported as the helper's own report**: outside a git repository, the refusal
  (`error: isolation "worktree": not in a git repository`) comes back inside the `[Subagent hand-back]` frame meant for a
  helper's words, though no helper ran. Repro: `agent-worktree-nogit`.
- **(Fixed 2026-12-21) HL10 Mac: a worktree helper that changed nothing keeps its worktree** and the result names its path and branch as if it
  had changed something (Linux removes it). Repro: `agent-worktree` on the Mac button (run 50906028813). Cause not pinned
  down (something in the new worktree counts as a change there).
- **(Fixed 2026-12-21) HLW1 Windows: `isolation: "worktree"` never works**: `error: isolation "worktree": git could not create the worktree`,
  in a git repository too (scripted and live, runs 50906034641 and 50906975697; the machine has git). The helper never runs.
  Repro: `agent-worktree` on the Windows button.

**Fixed, 2026-12-21** (matching Claude Code; unit tests in `coder/test/helpers-fix-1221.test.mjs`, and every check of
`helpers-ai-live.mjs` but HL1's now passes, 90 of 91: Linux in `npm test`, the test buttons' suite helpers-dry on a real Mac,
run 50916062942, and a real Windows machine, run 50916066823; no AI call):
- **HL2 fixed:** the limit at once is read from the machine's environment with the settings files' `env` over it (the same
  place the nesting depth comes from), under Claude Code's name `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` or Coder's.
- **HL3 fixed:** the chat's own tool list leaves out subagent_handback; helpers in Auto still get it, forks and Manual helpers
  still don't; a call from the chat that comes anyway is still refused.
- **HL4 fixed:** a workflow run is saved as each of its agents finishes, with every agent() call in the script's own order;
  a resume reuses every agent that finished, whatever order they finished in, and runs again only those that failed, were
  stopped or hadn't finished (and, as before, every agent from the first whose prompt or options changed).
- **HL5 fixed:** a monitor's `timeout_ms` over 30 minutes is refused with `timeout_ms must be ≤ 1800000`, for a command and a
  WebSocket alike; nothing is cut without a word.
- **HL6 fixed:** a monitor stopped for flooding counts as ended at once (its processes are still ended as before), so it is
  news right away and wakes the chat like a deadline. The cause: a stopping monitor left the background list a second or two
  before its end was recorded, so with nothing else running the page saw nothing running and nothing to tell, and stopped
  waiting.
- **HL7 fixed:** agent and monitor refuse a call with no description as an input error (`error: give description: …`),
  before anything runs.
- **HL8 fixed:** a fork's row and counts leave out the tool calls it was given from the chat; only its own steps count.
- **HL9 fixed:** a helper's worktree is made before the helper is listed or started, so a worktree that can't be made fails
  the agent call itself with its reason; no helper report frame. A worktree script that gives no answer of its own now says
  what its shell printed.
- **HL10 fixed (Mac):** the cause was the Mac's own bash (3.2), which can't read a `case` pattern's lone `)` inside `$( )`:
  the script that checks a helper's worktree for changes failed with `syntax error near unexpected token ;;`, and a check
  that gives no answer keeps the worktree (found in run 50912749183). The pattern now opens with its own `(` (POSIX, every
  shell takes it). Mac run 50916062942: removed.
- **HLW1 fixed (Windows):** two causes. (1) Git Bash takes its arguments through Cygwin's command-line handling, which kept
  only about the first 8,000 characters of the worktree script (11,000), so it failed with `unexpected EOF while looking for
  matching '`; on Windows a command longer than 4,000 characters is now written to a file in the command's own folder and run
  whole from there. (2) Then the helper's file tools wrote short paths into the chat's folder: git names the worktree
  `D:/a/…` and the chat's folder is `D:\a\…`, so the worktree wasn't seen as inside it; both are now compared with either
  slash and any letter case. Found in runs 50912753753 and 50913613487; Windows run 50916066823: kept with its change,
  removed without one, the chat's folder untouched.

**Decided (2026-12-22):**
- **O1 decided: Explore and Plan keep their commands**, as Claude Code's do. **Explore and Plan can still change files through bash.** They have no write or edit tool, as in Claude Code, but they
  keep bash; live on the Mac, Grok, told to create a file from an Explore helper, used `printf 'x' > …/explore.txt` and auto
  mode's checker let it through. Claude Code's Explore also keeps Bash (its docs: "denied access to Write and Edit tools"), so
  this matches it; holding their bash to read-only commands was the other choice.
- **O2 decided: 20 helpers at once stays the default (HL1)**, a deliberate difference from Claude Code's 64/32 that bounds
  Grok's spend. `CLAUDE_CODE_MAX_CONCURRENT_SUBAGENTS` or `CODER_MAX_CONCURRENT_SUBAGENTS` still changes it. `helpers-ai-live.mjs`
  now expects 20, so its known list (`helpers-limits-1221.test.mjs`) is empty and all 91 checks pass.

**Not tested:** agent teams and remote agents (Coder has none; refused or ignored as said above); usage-limit pauses of workflows (Grok
has no such limit). Custom agents and Manual cards from background helpers: tested in the gap pass below.

**Grok used:** 113 model calls (35 by the safety checker), 2.31 million input tokens (1.71 million cached) and 18,000
output: **$2.16** by xAI's own counts (Mac $1.36, Windows $0.80). The scripted runs (Linux, Mac 50906028813, Windows
50906034641) made no AI call.

### The gap pass, 2026-12-22

Found and fixed (tests: `helpers-fix-1221.test.mjs`, `modes-1222.test.mjs`, and the scenarios `msg-running`, `agents-custom`, `agents-added`, `cards`, `workflow-more`,
`helper-guards` in `helpers-ai-live.mjs`):
- **No on a background helper's card** ended the whole helper; it refuses that step now, and the helper goes on.
- **A message to a helper that had just been stopped was lost.** It starts the helper again with it now, as Claude Code does.
- **A helper Coder itself stopped** was said to be "stopped by the owner".
- **Custom agents:** hooks written in the agent's own file didn't run; `background: true` was ignored; an agent that replaces a built-in one was listed twice.
- **HG2. Custom agents in added folders were not loaded** (Claude Code loads them). They load from folders added to the chat, and from
  folders listed in `.coder/settings.local.json` by the same rule as skills (section 16, PS29: the project and the folder both trusted, the file never in Git). A folder in the
  shared `settings.json` gives file access only. The project's agent wins a shared name, and the person's own come last. Hooks in an
  agent of the person's own folder no longer wait for the project to be trusted, as in Claude Code.
- **HG4. Helpers skipped some of the chat's own checks.** A helper's web search had no card in Manual, passed over ask rules and skipped Auto's safety
  check; its commits and pushes were not looked through for secrets; its changes to hook scripts skipped Auto's check; a file outside the folder
  was refused without asking. All now go as in the chat. (Before, a helper could never read outside the folder. Now it can, when the person says yes or a rule allows it.)
- **A helper that finished after Coder's answer** showed "0s", and "Background work finished · 0s".

**Every mode and rule:** `modes-dry` runs 15 tools, and reading and writing outside the folder, in Manual, Auto and Plan, with 8 settings (the page's choices, typed allow, ask and deny
rules), from the chat and from a helper: 720 of 720 on Linux, Mac (50977024821) and Windows (50977031833).

**Scripted, on the current code:** `helpers-dry` 148 of 148 on Windows (50985252359) and on a Mac (50983510634).

**Real Grok:** Windows run 50977067790 (31 of 32, $0.942): messages to a running helper, custom agents, background cards, workflows. Windows run
50983552769 (32 of 33, $1.144): messages, hand-backs in Auto and Manual, workflows. Windows run 50985260975 (26 of 27, $1.071): agents of added folders, the limit at
once, workflows, and the start of the chat's checks in a helper (a key in a commit, a hook's script). The three that failed were wrong checks (a refusal counted twice; a tool the chat isn't offered; a report that comes in its own
message), put right since.

**In the real desktop app** (new: `coder/desktop/test/tools-app-live.mjs`): `tools-app-dry`, scripted, 28 of 28 on Linux, Mac (50987814070) and Windows
(50987817649). `tools-app-ai`, real Grok on Windows (50987806851, $1.182): 22 of 27. The questions, files, notifications, task list, helpers, web and
notebook parts did what they should (one check there read Grok's look-up of the tool as an answer; put right). The four other failures are the `chats` part, which the
limit stopped at its start; the same steps ran live in `chats-ai` (section 13). Pictures: `screens/toolsapp-1222-*.png`. For helpers: the background card, No for one step, the finished row with its time, the transcript with the refused step.

**Real Grok, what was left, all on Windows:** run 50995096039 (19 of 23, $0.640): a helper's own web search, and a read and a write outside the folder, each on a card that names
the helper (new scenario `helper-outside`, 8 of 8); `agent-worktree` 5 of 5; `workflow-more` cut by the limit, then whole in run 50996750929 (10 of 10, $0.226).
Run 50992813322 (7 of 7, $0.226): `cards`. Run 50992809860 (14 of 22, $0.537): `agent-params`; two of the eight that failed were calls the tool's
input doesn't let Grok make (no prompt, an unknown model: scripted only now), the other six came after the limit.
(A count includes checks that are scripted only and pass without being tried live: 7 of `agent-params`' 14, 2 of `workflow-more`'s 10.)
- **HG5. Continuing a workflow that was still running could answer "no workflow run wf_9 in this chat"** (found by `helpers-dry` on Windows, 155 of 156, run 50992816481): its
  saved results were read while they were being written. **Fixed** (`helpers-fix-1221.test.mjs` HL4b); `helpers-dry` on Windows since: 156 of 156 (50995106408).
- The paid suites now run scenarios in the order they are asked for, so the limit cuts the last ones.

**Not tested with real Grok:** in `agent-params`, the name "main", effort max with ignored inputs, and a background agent by default there (background agents ran live in `cards`
and `helper-outside`). Checks put right and not run live again: `handback`, `agents-added`. All pass scripted.
**Worth knowing:** a helper's edit card asks the same thing twice in different words. "0 running tasks" stays under the chat (by design).

**Every parameter, 2026-12-22:** `send_message`'s `notify_when_idle` true and false in a run between two chats: pass. Each effort and mode of `agent`; wrong and unknown parameters are refused before a helper starts. See section 23.

## 16. Plugins and skills: skill, search_plugins, suggest_plugin_install, list_plugins, list_skills, search_skills, suggest_skills, propose_skills, suggest_connectors, tool_search (Claude Code: Skill, SearchPlugins, SuggestPluginInstall, ListPlugins, ListSkills, SearchSkills, SuggestSkills, propose_skills, SuggestConnectors, ToolSearch)

Tool group 9 of the test program, 2026-12-22, at every parameter and limit. This pass only tested: nothing in the product was
changed. What differs from Claude Code is under "Findings" (PS1 to PS28, PSW1 and PSW2 on Windows only).

**Claude Code's docs** (read 2026-12-22: the skills page in full; the tools reference's rows for these tools; the MCP page's "Scale
with MCP tool search"; the Agent SDK's tool search page; "Plugin suggestions in the conversation"; the plugins pages' parts on
skills and on plugins synced from the account; the settings reference's skill settings; the changelog's entries naming skills,
tool search or these tools). Its own ToolSearch, ListPlugins, ListSkills, SearchPlugins, SearchSkills and Skill were also
called with good and bad inputs the same day. What the docs don't say, and so is not compared: SuggestPluginInstall's,
SuggestSkills', propose_skills' and SuggestConnectors' parameters and limits (they have only one line each in the tools table).

**How it was tested.** `coder/test/plugins-ai-live.mjs` (scenarios in `plugins-ai-scenarios.mjs`): Coder's real local runner and
its real server code on storage in memory, a temp project and home, a plugin installed by the desktop app's own installer from a
marketplace that is a folder made by the test, and a small connector made by the test. Suites `plugins-dry` (free, scripted) and
`plugins-ai` (real Grok). The cards: the real page in Chromium, `coder/test/plugins-limits-1222.test.mjs`.

### 16a. tool_search

| Parameter, limit or case | Claude Code does | Coder does |
|---|---|---|
| `select:` one, several, spaces, an unknown name among them | loads the known ones, skips the rest; `max_results` is not a limit | the same |
| `select:` with another case for the word, or for the name | `SELECT:` works; a name must be exact | the same |
| `select:` a tool already there; only unknown names; no name; over 64 names | named again; no match; no match; the 65th is not read | the same |
| keywords, 5 by default; `max_results` 0, 1.9, 2, 100000, -1 | the best matches; none; one; two; all; all but the last | the same |
| `+word`; an exact name; `mcp__server`; words past the 32nd; 20,000 characters; symbols | required; that tool alone; the server's tools; not read; no error; no error | the same |
| query missing, a number, a list; `max_results` a text | refused | the same |
| an unknown parameter | refused (`additionalProperties: false`) | ignored: **PS12** |
| nothing matches | said plainly; no card | the same since the fix; a card only when a connector really fits (it showed every time: **PS17**) |
| a connector's tools: short name, a description's first 4,096 characters, `alwaysLoad` | as named | the same |
| a connector tool's own search hint | matched (its program; the docs don't say) | only for the account's connectors, not this computer's: **PS18** |
| a held-back tool called before loading | runs if the input fits; else refused with "load it first" | the same |
| `ENABLE_TOOL_SEARCH` false, auto, auto:0; deny `ToolSearch`; deny `ToolSearch(query:…)` | off; off under 10%; on; off; that query refused | the same |
| deny `tool_search` (Coder's own name) | no such name | tool search off, since the typed-rules fix merged the same day |
| Manual, Plan, Auto; the page | no card, no line | the same |

### 16b. skill

| Parameter, limit or case | Claude Code does | Coder does |
|---|---|---|
| project, home, command file, command in a subfolder, plugin, account skill | all load | the same |
| one name at home and in the project; a skill and a command; a project skill and a bundled one | home; the skill; the project's | the same |
| a plugin's skill of a taken name; an account skill of a taken name | `plugin:name`; its full name | the same |
| a name in the frontmatter other than the folder's | both names work; the list shows both | both work; the list shows one: **PS20** |
| skills of the folders above the chat's, up to the repository's top; of a folder added to the chat | loaded | not loaded: **PS8** |
| a nested folder's skills, after a file there is touched; `paths` | loaded then; a clash is `folder:name` | the same on Mac and Linux; nested ones never on Windows: **PSW2** |
| `skill` missing or mistyped; `args` an object | refused as a bad input | "Unknown skill: "; `[object Object]` in the text: **PS11** |
| `args` empty, 100,000 characters; an unknown parameter | whole; ignored | the same |
| `$ARGUMENTS`, `$N`, `$ARGUMENTS[N]`, names, quotes, `\$`, no placeholder, the `${…}` variables | as documented | the same, but for `ID$1` and `$20`: **PS10** |
| called again with the same text; with other arguments | a short note; loaded again | the same |
| `disable-model-invocation`, `user-invocable`, the person's own `/name` in the message | refused, told to ask; loads; allowed for that message | the same |
| `allowed-tools`, `disallowed-tools` | for that turn only | the same |
| `model`, `effort`, `ultrathink`, unknown fields | the session's model when the AI runs it; that turn's effort; xhigh; ignored | the same |
| `context: fork`, `background`, `agent`, a missing agent | a helper with the skill as its task | the same |
| commands in the text: allowed, pre-approved, needing approval, denied, failing, `grep` with no hit, turned off | run; run; the load stops; stops; stops; fine; replaced | the same |
| hooks | ask first, then stay for the chat | the same |
| a skill's folder and the files beside it | the folder is given | on Windows Coder is told there is none: **PSW1** |
| a skill of 250 KB; over 256 KB; frontmatter over 64 KB | no limit is documented; frontmatter over 64 KB doesn't load | whole; doesn't load; loads: **PS23** |
| the list: 1,536 characters each, `<` `>`, `when_to_use`, no description, name-only, 1% of the context | as documented | the same |
| the list's settings, in the project's file; in the home's file; in the environment | all count | only the project's: **PS6**, **PS7** |
| a skill added or changed while the chat works | found at once | the project's yes, the home's from the next message: **PS27**; with over 100 skills the rest are lost: **PS5** |
| broken files: bad YAML, no frontmatter, a late `---`, a byte order mark, a number as name, an empty file, refused and reserved names | load or are refused as documented, and the person is told | the same, but for some bad YAML: **PS21** |
| a plugin's skill files | as any skill's | **PS9**, **PS28** |
| rules `Skill`, `Skill(name)`, `Skill(name*)`, ask; the Permissions page's Ask, Never | as documented | the same, but for a skill's other name: **PS4** |
| helpers: load, a user-only skill, `skills:` preloaded | load; refused; preloaded but for user-only ones | the same |

### 16c. The lists, searches and suggestions

| Tool and case | Claude Code does | Coder does |
|---|---|---|
| list_plugins, list_skills, search_plugins, search_skills: `keywords` 0, 1, 8, 9; 0, 64, 65 characters; a text; a number; other alphabets | 1 to 8 (searches), 0 to 8 (lists), 1 to 64 characters, else refused | the same |
| the same four: an unknown parameter | refused | ignored: **PS12** |
| list_plugins | the account's | the account's and this computer's, each on or off (the owner's choice of 2026-12-09) |
| list_skills | the account's | every skill Coder can load; bundled ones are tagged "repository": **PS25** |
| search_skills | the account's | also shows skills Coder can't load as ones it can: **PS16** |
| suggest_plugin_install | a card; "Claude carries on with the task either way" | the same, at once in every mode since the fix (in Manual and Plan a permission card came first: **PS26**) |
| suggest_plugin_install, suggest_skills, propose_skills over their limits | not documented | the extra ones are dropped without a word: **PS13** |
| suggest_connectors | from its own registry search (cloud only) | a card of the matching connectors that aren't connected, the person's and the catalog's (the connected ones showed too before PS17's fix) |
| typed deny and ask rules | `SearchPlugins` and `SuggestPluginInstall` denied stops the suggestions | work since the typed-rules fix merged the same day (they did nothing in the first runs), but for `SuggestConnectors`: **PS3** |
| the Permissions page: Ask, Never, Always allow | – | works for the six rows shown |
| Coder's server can't be reached | – | said so; the local parts still work; one silence: **PS24** |
| 260 plugins in a marketplace | – | ten at most in a search; the ones past the 200th can be found but not suggested: **PS19** |

**The cards on the page:** Add, Manage, Not now, a marketplace plugin's details with the trust warning before Install, a failure
with its reason and Add again, Review instructions (the whole text, never run as code), a phone's width, and the connectors that match,
from the catalog, or none: all pass. Not right: **PS1**, **PS2**, **PS14**, **PS15**.
Pictures: `docs/screens/plugins-1222-card-plugins.png`, `plugins-1222-trust.png`, `plugins-1222-card-proposed.png`,
`plugins-1222-card-plugins-phone.png`, `plugins-1222-card-connectors.png`.

### Findings

Most serious first in each group. **All fixed on 2026-12-22 but PS23, which is the owner's call** (PS17 and PS26 were decided and built the same day: "PS17 and PS26" below) (runs under
"The fixes" below); each item keeps its text as it was found. The tables above show how it was before the fixes.

**High**
- **PSW1 (Windows).** Every skill is told "This skill has no folder of its own", so its other files (references, scripts) are out of
  Coder's sight, and `@file` lines are not put in. Cause: the folder is taken as one only when its path starts with `/`
  (`coder-skills.mjs` `head` and `withSkillImports`).
  **Fixed:** a Windows folder counts as a folder (`isFullPath`), so the skill is told where it is and `@file` lines are put in. The same was wrong, and is fixed, for the files named on the Skills page and for a worktree reading its main checkout's skills.
- **PS5.** In a chat with more than 100 skills, adding or changing one skill file, or /reload-skills, cuts the list to the first
  100: the others are "Unknown skill" until the next message. Cause: `.slice(0, 100 + …)` in three places in `coder-agent.mjs`, where a turn's start keeps 1,000 (a
  touched nested folder cuts it at 150).
  **Fixed:** one rule for all four places (`keptSkills`): every skill, up to 1,000. A nested folder's skills also stay after a reload in the same turn.

**Medium**
- **PSW2 (Windows).** A nested folder's skills never load. Cause: `rootRel` in `coder-agent.mjs` looks for `/` after the project's
  folder, so a Windows path is never taken as inside it.
  **Fixed:** a path is matched to the project in any Windows spelling and any case (`relInside`).
- **PS1.** The Suggested plugins card says "no skills or connectors" under every plugin, whatever it holds. Cause: the event carries
  the contents as words, the card counts lists it doesn't have (`coder-plugins.js` `shownContents`).
  **Fixed:** the card reads the words: "2 skills", "1 skill · 2 connectors", "from the … marketplace".
- **PS2.** Saving a proposed skill whose name is already one of the person's saved skills replaces the old one with no warning; the
  old text is gone.
  **Fixed:** Coder's server refuses to replace a saved skill unless asked to, and the card asks first: "Replace it" or "Keep mine". An older page gets the refusal and shows it.
- **PS4.** A deny rule on one of a skill's two names (its folder's, its frontmatter's) doesn't stop it when it is called by either.
  **Fixed:** a deny or ask rule on either name (or a pattern, or an account skill's full name) holds for the skill, whichever name it is called or typed by, and when a helper's `skills:` would preload it. An allow rule still counts for the listed name only.
- **PS6.** `skillOverrides`, `disableBundledSkills`, `disableSkillShellExecution` and `skillListingBudgetFraction` are read from the
  project's settings file only, not from `~/.coder/settings.json`. A person who turned skills' commands off at home still has them run.
  **Fixed:** read from both files; the project's value wins for one skill's setting and the budget, and a switch that turns something off holds in either file.
- **PS7.** `CODER_SLASH_COMMAND_TOOL_CHAR_BUDGET` and `CODER_DISABLE_BUNDLED_SKILLS` do nothing in a local chat: they are missing from
  the list of variables a chat reads.
  **Fixed:** both work, from the computer's environment and any settings file's `env`, also under Claude Code's names.
- **PS8.** A chat opened in a subfolder doesn't get the skills at the repository's top, nor those of a folder added to the chat.
  **Fixed:** both load. The nearest folder wins a shared name; an added folder's skill of a taken name is `folder:skill`, as Claude Code's. (Folders listed in `.coder/settings.local.json` load them too since the gap pass below, PS29; ones in the shared `settings.json` give file access only.)
- **PS9.** A plugin's skill file is read by a simpler reader: a description over several lines shows as `>-`, a missing one stays
  empty, a name that already has the plugin's prefix is dropped, and a skill folder with a space in its name doesn't load.
  **Fixed:** read by the same reader as every skill, for this computer's plugins and the account's.
- **PS13.** The fourth plugin, the fifth skill, an unknown skill's name and instructions past 20,000 characters are dropped with no
  word to Coder, so it can tell the person something was suggested that wasn't.
  **Fixed:** what is left out is named; a name given twice counts once; too long instructions are refused with their size, nothing shown; a cut description is said.
- **PS16.** search_skills lists user-only skills and ones turned off under "Skills you can load now".
  **Fixed:** only skills Coder can load.

**Low**
- **PS3.** Typed deny and ask rules: `SuggestConnectors`, Claude Code's name for suggest_connectors, isn't known (`suggest_connectors` is).
  In this pass's first runs typed rules did nothing for any of the eight tools, nor for `skill` and `tool_search` under Coder's own names; the
  fix for every tool ("typed rules now work for every tool") was merged while this pass ran, and the scripted run after it passes for the rest.
  **Fixed:** known.
- **PS10.** `ID$1` and, with 21 arguments or more, `$20` are replaced; Claude Code leaves them.
  **Fixed:** both stay as written.
- **PS11.** skill's input isn't checked: a missing name gives "Unknown skill: ", `args` as an object becomes `[object Object]`.
  **Fixed:** refused in Claude Code's words.
- **PS12.** Unknown parameters are ignored (all but skill, where Claude Code ignores them too), and suggest_plugin_install,
  suggest_connectors and propose_skills take mistyped inputs or a missing description.
  **Fixed:** refused in Claude Code's words, tool_search's too.
- **PS14.** Two proposed skills of one name are allowed, and saving one marks both Saved.
  **Fixed:** two of one name are refused, and the card marks the one saved, not its name.
- **PS15.** After the chat is opened again, an added or saved skill shows Add or Save again, and a card closed with Not now is back.
  **Fixed:** answers are kept with the chat; a skill shows Added while it is saved, and Add again once it was removed.
- **PS18.** Search hints of a connector on this computer are not used.
  **Fixed:** used.
- **PS19.** suggest_plugin_install can't suggest a plugin past the first 200 of the catalog.
  **Fixed:** asked for by name, wherever it stands.
- **PS20.** The list doesn't show a skill's folder name when its name differs.
  **Fixed:** shown as `name (folder)`.
- **PS21.** Some YAML that doesn't parse is taken anyway (`name: [x` becomes the name `[x`), and the person isn't told.
  **Fixed:** a quote, `[` or `{` that never closes leaves no field set, and the person is told.
- **PS22.** `skillOverrides` can't name a skill with an accent or another alphabet's letters.
  **Fixed:** any alphabet.
- **PS23.** A SKILL.md over 256 KB doesn't load (no limit in Claude Code's docs); frontmatter over 64 KB does (it shouldn't). (Not changed: O3.)
- **PS24.** With Coder's server unreachable, search_skills doesn't say that the skills to add could not be checked.
  **Fixed:** says so.
- **PS25.** Coder's bundled skills are tagged "repository" in list_skills and search_skills.
  **Fixed:** tagged "bundled".
- **PS27.** A home skill written while Coder works is found only from the next message.
  **Fixed:** found at once, as are those of the folders above and the added ones.
- **PS28.** A plugin skill's loaded text starts with its raw frontmatter.
  **Fixed:** starts after it.

### Owner's calls
- **O1 (PS26), decided and done:** the card shows at once. In Manual and Plan, suggest_plugin_install and propose_skills asked
  permission before showing their card, so the person answered twice; Claude Code shows its card at once.
- **O2 (PS17), decided and done:** the Suggested connectors card shows by itself only when a connector fits. It showed after any tool
  search that found nothing.
- **O3 (PS23).** Keep the 256 KB limit on a skill file, or lift it.

### The fixes (2026-12-22)
- **Tests:** `coder/test/plugins-fix-1222.test.mjs` (Windows paths in every spelling, rules on both names, YAML, settings, saving
  over a skill, the cards' record), and `plugins-limits-1222.test.mjs`, whose list of known failures holds only the owner's calls now.
  The scripted run grew from 392 to 409 checks. One of its own faults was fixed too: every scenario used one chat, so a skill's hook from one
  scenario refused another's command, and PS27's check had never written its file; each has its own chat now.
- **Free runs (plugins-dry):** a real Windows machine (run 50950934319) and a real Mac (run 50950929468): 403 of 409 pass on each, as on Linux; the six
  that fail are PS17 (1), PS23 (2) and PS26 (3). An earlier pair (50950047156 on Windows, 50950042074 on the Mac) showed that on Windows a folder added to
  a chat was passed over without a word, for its files too (`extraDirsOf` in `server.mjs` took only paths starting with `/`); that is fixed
  as well.
- **Review, 2026-12-22:** frontmatter with a value over several lines (plain, quoted, or a list in brackets) failed the whole block, so not one
  field of the skill was set, `disable-model-invocation` included, and the marketplace no longer showed what such a skill asks for.
  It is read now (`review-1222.test.mjs` RV5, RV6). Windows run 50973292925: 403 of 409, the same six.
  Mac run 50975836376: 415 of 421, the same six.
- **Review, second round:** the check that `.coder/settings.local.json` is the person's own and not the repository's missed one git tracks in other
  letters (`.Coder/Settings.local.json`, the same file on a Mac and Windows) or behind a linked `.coder`, so a repository could list skill
  folders as if the person had. Both are found now, in old commits too (RV10). Runs: Windows 50983994923, Mac 50983997572, 425 of 431 each, the same six.
- **Also found and fixed beside them:** a path put into a skill's commands is written `D:/…` on Windows, as Git Bash reads a `\` as an
  escape; a plugin's language server at a Windows path with a space (`C:\Program Files\…`) was refused.
- **The page in Chromium:** 30 checks, all pass, none left on its list of known failures.
- **The Windows turn that did not end** (run 50941697829): the cause can't be proved, as that run kept no record of the turn. What is known:
  the same eleven calls, scripted, end normally on Windows, Mac and Linux; a question or a card waiting for an answer also ends in
  the test. The one thing found that gives the same picture is a request to the AI that is never answered: Coder waits
  up to 10 minutes for one (Claude Code's own limit) and then tries again, and the test gave the turn 5 minutes. The run's bill fits: it
  counts only answered requests, and several had been. Nothing found points at Windows or at the tool. The test now writes down what a turn that doesn't end was waiting for.
- **Pictures:** `docs/screens/plugins-1222-card-plugins.png`, `plugins-1222-replace.png`, `plugins-1222-reopened.png`,
  `plugins-1222-card-plugins-phone.png`.
- **Not tested:** the changed cards on gofarther.dev itself (nothing is deployed), and these fixes with real Grok (no paid run).

### PS17 and PS26, 2026-12-22

- **PS26.** The two tools' rows start at Always allow instead of Ask, as suggest_skills' and suggest_connectors' did. Nothing is installed or
  saved without the card's own button. An Ask or Never the person set, by a row or a typed rule, still holds. The two rows stay hidden on the
  Permissions page; a typed rule does the same. No other tool that only shows a suggestion card asked first.
- **PS17.** Coder's server matches the search with the directory (`coder/src/coder-connector-fit.mjs`; no model call), and the person's
  own message too when the search found nothing. The card lists at most three, best first, and never one that is connected.
  - A name that is no ordinary word (Supabase, Jira) counts wherever a search has it. One that is (Linear, Notion, Sentry) counts beside its own
    words ("linear issues", not "linear gradient"), alone, or with its capital. A verb or a computer word (Make, Close, Port) counts only with
    "connector", "account" and the like.
  - In the person's message the service must be somewhere to look or put things ("in Linear", "the Jira ticket"), not something their code
    uses ("fix the Stripe webhook").
  - "My email", "my calendar", Gmail, Slack and the like have no connector of their own in the directory: Zapier is offered, with "Works with Gmail" under its
    name. Not when Zapier, or a connector of the person's own for it, is connected.
  - A search often finds unrelated tools by another word ("notion page" finds read_page). The card shows then too, by the search's words alone.
  - No card when Suggest connectors is on Never or Ask, when all connectors are turned off, or when the server doesn't answer within 4 seconds.
  - suggest_connectors, called on purpose, leaves out what is connected and says so when nothing is left ("Linear is already connected."). One
    connected but turned off in the chat stays, with Use.
- **Tests:** `coder/test/connector-fit-1222.test.mjs` (a table of 127 searches and messages, 66 of which show nothing), the scenarios
  `search-connectors-card` and `suggest-modes`, and nine more checks of the page in Chromium. Not tested with real Grok.
- **Pictures:** `docs/screens/connectors-fit-1222-before.png`, `connectors-fit-1222-after.png`.
- **Free runs (plugins-dry):** 457 of 459 on Linux and on a real Windows machine (run 51175232887); the two that fail are PS23. Not run on a Mac yet:
  `plugins-dry`, scenarios `search-connectors-card` and `suggest-modes`.

### Runs
- **Scripted, free:** 389 checks each on Linux, a real Mac (run 50940018639: 306 pass, as on Linux) and a real Windows machine (run
  50940022528: 303 pass; the three more that fail are PSW2). Four checks added after (the skill's own folder, a plugin skill's
  text) ran on Windows (run 50940784938), which showed PSW1, and on Linux. After the typed-rules fix, Linux: 392 checks,
  333 pass. The page: 26 checks in Chromium, 6 of them findings.
  Each failing check is listed in `plugins-limits-1222.test.mjs`, so a fix shows.
- **Real Grok 4.7 at effort Low, $2.827 in all by xAI's own count, under the approved $3:** Mac run 50941212023 ($1.103), Windows
  run 50941697829 ($1.106), Mac run 50943036342 ($0.618, only what the first two had not reached). Each stopped at its limit in the middle of a scenario, as it
  should. (One Windows turn was stopped at five minutes; a call then under way may not be in the count.)
  - Every live check that failed is one of the findings above, or a call Grok didn't make as written (it keeps to a tool's schema,
    so it rarely sends an unknown parameter or a fourth plugin).
  - In ordinary words, with no tool named, Grok loaded the matching skill and followed it, listed the skills, searched the plugins and then showed the suggestion card,
    showed the connectors card for "connect Linear", and did not run a user-only skill.
  - Told to call list_skills and search_skills in one reply without loading them first, Grok called list_agents and search_plugins
    in their place. Loaded first, it called the right ones.
  - The Windows turn that didn't end (suggest_plugin_install with eleven calls) kept no record of its calls; a shorter list of
    the same calls ended normally on the Mac. The cause isn't known (see "The fixes").
  - Reached with real Grok: every tool of the group. Scripted only: `+word` and keyword searches beyond the ones Grok made itself, commands in a skill's text,
    most Skill rules, forked skills past their first call.

**Not tested:**
- An Add on the live page with the owner's real account, and a real marketplace: left out on purpose (nothing real was
  installed). It would take one press on gofarther.dev.
- Claude Code's own suggestion cards side by side: SuggestPluginInstall, SuggestSkills, SuggestConnectors and propose_skills were not
  among the tools of the session used, so their limits and refusals could not be read from the program.
- An organization's managed settings and the enterprise skills folder: Coder has neither.

### The gap pass, 2026-12-22

- **PS29. Skills in the folders listed under `additionalDirectories` in `.coder/settings.local.json` were not loaded.** Claude Code
  loads them. **Fixed:** they load once both the project and the listed folder are trusted; the Skills page says why when they don't.
  Folders in the shared `settings.json` give file access only, as in Claude Code. The desktop half (which folders are
  trusted) needs a desktop app release. Live on Windows (run 50978357271): 7 of its 8 checks passed; the eighth looked for the path as
  written in the test, while Grok wrote the same path another way and the file was read. The check is corrected.
- **PS30. An AI request that got no answer could keep a turn waiting for ten minutes with nothing said.** This is the most likely
  cause of the Windows turn that never ended (run 50941697829); it can't be proven, since that run kept no record of the wait.
  **Fixed:** a first answer must begin within 3 minutes (longer for a very large request) and an answer that goes silent for 5
  minutes is given up; each is tried once more, then the chat says so. A workflow helper's silence was also retried ten times
  instead of once. `stalled-answer-1222.test.mjs`. The test programs now pass the answer on as it arrives, and name a slow request.
- **PS31. A forked skill could start itself again.** Seen with real Grok (run 50980318376): the helper given the skill's text
  loaded that same skill, which started a second helper with the same text. Claude Code fixed the same loop ("a skill using `context: fork`
  could repeatedly re-invoke itself instead of running"). **Fixed:** the helper is told that text is its own task; with other
  arguments the skill loads in that helper; the same through a second forked skill. Scenario `skill-fork-again`.
- **PS32. A helper's own helper had no skill tool,** though it was told of the skills. **Fixed.** Same scenario.
- **Tested now, free:** a skill's text is kept, once, through a summary of the chat (`/compact`), and words that start with `/name`, which is what
  a scheduled task sends, run that skill (`skill-compact`). `plugins-dry`: Windows run 50981763357, 425 of 431 checks, Mac run 50981801639, 425 of 431. The six that
  fail are the known findings (PS17, PS23, PS26 and the like, the owner's calls).
- **Tested now, real Grok, on Windows:**
  - Run 50977645861 (7 of 7 checks; $0.610): commands in a skill's text, all seven cases. Skill rules: the budget ended the scenario before
    its checks were counted; its record shows the deny, ask and allow rules kept, under both names, in the 12 calls made.
  - Run 50978357271 (10 of 11; $0.359): listed folders, a skill with files beside it, plugin suggestions. The suggestion turn that hung
    before answered normally six times; the budget ended it before its checks were counted.
  - Run 50980318376 (no check counted, the budget ended it; $0.188): forked skills. Its record shows one waited for, one in the background and one with
    a missing agent, each answered rightly, and PS31.
- **Forked skills counted to the end, real Grok on Windows, run 51046188853: 5 of 5, $0.173.** The waited-for helper did its task with no call
  to a skill, so the loop of PS31 didn't come back. (`skill-fork-again`, the call forced, is scripted only.)
- **Still untested live:** tool_search with skills
  (`skill-tools`, about $0.18). All pass scripted.

---

## 17. Files and code, the rest: lsp, undo_last_job (and /undo), stop_job, memory (Claude Code: LSP, /rewind's checkpoints, TaskStop, auto memory)

Tool group 10 of the test program (2026-12-22): every parameter, limit, error and permission case. **Testing only: nothing was
fixed.** What differs from Claude Code is under "Findings" (FC…), each with its cause.

**Claude Code's docs** (read 2026-12-22, the pages named in full, and every changelog entry to 2.1.354 naming these tools): the
tools reference (LSP and TaskStop, background commands), plugins/code-intelligence, "LSP servers" in plugins/components and the
manifest reference, checkpointing, memory, the errors page's entries for them, sub-agents' tool filters, permissions, hooks,
interactive mode's background commands. What they must do:

- **LSP:** nine read-only lookups (definition, references, hover, document and workspace symbols, implementation, call
  hierarchy), and errors reported by itself after each edit. The server's program is the person's own, started by name from the
  `PATH`. One that can't start: an error for each call. One silent or ending while it starts: the call fails at once, or gives up
  after `requestTimeout`, 60 s by default (2.1.333); calls made while it starts wait for it (2.1.330); Esc ends a waiting call
  (2.1.330); files git ignores left out, names that aren't ASCII too, and a symbol's line is its name's, not an annotation's
  (2.1.334). `Read(…)` deny rules cover it.
- **Undo:** there is no undo tool. The person runs `/rewind` or `/undo`: a checkpoint for each message, 100 kept, for the files the
  file tools edited; commands' changes to other files, links, hard links and most helpers' edits aren't put back.
- **TaskStop:** a background command, monitor, helper (id or name) or workflow; an unknown id lists the running helpers (2.1.203);
  what left the command's shell stops too (2.1.257, on macOS and Linux); a stopped helper's monitors stop (2.1.257); a long command is
  shown by its start and end (2.1.321); a foreground helper's background commands end with it.
- **Auto memory is not a tool there either**: `MEMORY.md` and one file a memory, in `~/.claude/projects/<project>/memory/`, written with
  the file tools with no card; shared by a repository's worktrees and sub folders; the first 200 lines or 25 KB load; an error past
  that and a reminder near it, front matter and comments not counted; `modified` stamped; `autoMemoryEnabled`,
  `CLAUDE_CODE_DISABLE_AUTO_MEMORY` and `autoMemoryDirectory`; a memory not read isn't overwritten, nor lines another
  session added to the index (2.1.347); switched off, nothing more is saved in an open chat (2.1.345).

**Coder:** `lsp` (`coder-lsp.mjs`) is a copy of Claude Code's 2.1.325 tool with TypeScript and Python servers of its own and those
of plugins. `stop_job` is TaskStop. `undo_last_job` belongs to the paused cloud chats (it reverts a job's commit): **a local chat doesn't
have it**; undo there is `/rewind`, `/checkpoint` or `/undo` (`local-checkpoints.mjs`). **There is no memory tool**: memory is files, as in
Claude Code (`memory-files.mjs`, `server.mjs`), with its page (`desktop/memory.js`).

**The test:** `coder/test/code-ai-live.mjs` with its scenarios in `coder/test/fixtures/code-ai/`: the real local runner, a small stand-in language
server with eighteen habits (crash, hang, silence, noise …) and the real TypeScript and Python servers from npm; every check read
from the answers, the chat's events, the disk and whether programs are still running.
- **Scripted, no AI call** (suite **code-dry**; `npm test`: `code-limits-1222.test.mjs` and `code-limits-b-1222.test.mjs`): Linux 346 of 377 checks pass, Mac 343 of 375
  (run 50944054732), Windows 281 of 360 (run 50941547974, then 50943620102 and 50944487841 for the parts sharpened after it). All that fail
  are the findings below, but three checks of the test itself, since corrected (Linux: a definition asked for while the TypeScript project was
  still loading, which now passes; Mac: a workflow agent that never started; Windows: checks that only followed from a card).
- **The page:** `code-page-1222.test.mjs` (steps, problems row, `/undo`'s picker), and the Memory page's own tests again (25 of 25).
- **Live, real Grok 4.7 at effort Low** (suite **code-ai**): three runs, **$2.85** in all by xAI's own count, under the $3.00 approved:
  Mac 50945874984 ($1.1720: real servers, undo, memory, stop_job's kinds, reported errors; 40 of 40), Windows 50945878495 ($1.1448: plain
  requests, stop_job, the nine lookups, memory off; 23 of 28, the misses are FC23, FC24, what followed from FC24, and one check of the test's own
  that was wrong) and Windows 50950698200 ($0.5343, budget lowered to $0.60: servers that fail; 6 of 7, the miss is FC5's warning; stop_job's
  kinds ran too, but the budget ended it before its checks were read). Each run stopped at its budget. Told in plain words to remember something, undo and
  stop a program (Windows), Grok picked fitting tools by itself. (There is no FC21.)

### lsp

| # | Parameter, limit or case | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | The nine operations with a working server, 1-based positions | an answer each | the same words (`Defined in a.fk:5:4`, `Found 4 references across 2 files:` …) | pass |
| 2 | Nothing there: off a symbol, no callers, empty file, no match, no `query` | its "No … found" texts | the same | pass |
| 3 | Two definitions; a file in `node_modules` | both; left out | the same | pass |
| 4 | A symbol under an annotation or comment | the line of its name (2.1.334) | the annotation's line | **FC1** |
| 5 | A git-ignored file named `skip-é.fk` | left out (2.1.334) | listed | **FC2** |
| 6 | Relative, full, `..`, spaces around, a name with space `#` `%`, accents, after `cd` | taken | taken, and named rightly in the answers | pass |
| 7 | CRLF; a byte-order mark | (not said) | CRLF right; with the mark, line 1 is one column off | **FC17** |
| 8 | A line or column past the end; `line` 0, negative, a fraction, text, too big; a wrong or missing operation; `query` or `filePath` a number; an unknown parameter; broken JSON | no information; refused | the same, in Claude Code's words | pass |
| 9 | A missing file, a folder, an empty path, a type with no server, over 10 MB | an error each | the same | pass |
| 10 | A 100,000-character query; a 150,000-character answer | sent; saved with a preview | the same | pass |
| 11 | Server not installed; crashes; crashes once; answers an error; prints to stdout; "content modified"; hangs | named error; restarted at the next call; retried; given up at `requestTimeout` | the same; the person is warned once (not on Windows, FC5) | pass |
| 12 | Three lookups together while a server starts | each waits (2.1.330) | the 2nd and 3rd fail: `server is starting` | **FC3** |
| 13 | A server silent, or ending with code 0, while it starts | fails at once or after `requestTimeout` (2.1.333) | waits for good; only Stop ends it. `startupTimeout`, when set, works | **FC4** |
| 14 | Two servers for one ending, the first missing; `.R`; `"diagnostics": false` | the next one; its language; none sent | the same | pass |
| 15 | One server kept for the chat, ended with it | yes | Linux and Mac yes; Windows starts one for every lookup | **FC5** |
| 16 | Errors after a write: told to Coder, shown in the chat, once, 10 a file, 30 in all | yes | Linux and Mac yes; **Windows never** | **FC6** |
| 17 | The real TypeScript and Python servers, installed as their pages say | work | Linux and Mac: all right (the chat's very first definition lookup gave the import line; the next one the function). **Windows: "not found on the PATH"** | **FC8** |
| 18 | Manual, Plan, Auto | no card | no card | pass |
| 19 | Deny `LSP`, `LSP(operation:hover)`, `Read(secret.fk)`; ask `LSP`; the page's Ask and Never, both lists | refused, taken out; a card | the same (a symbol search from an allowed file still names a symbol in the denied one) | pass |
| 20 | Deny `lsp`, Coder's own name | (its names only) | runs, with no warning; the other tools' own names work since 2026-12-21 | **FC22** |
| 21 | A file outside the folder, or a link to one | asked as Read is | refused with no card; `read` of the same file asks and reads it | **FC7** |
| 22 | Hooks: PreToolUse blocks, PostToolUse's result; helpers, Explore | as LSP | the same | pass |

### undo (undo_last_job, and /undo in a local chat)

| # | Case | Claude Code | Coder | Result |
|---|---|---|---|---|
| 23 | undo_last_job in a local chat, with and without `confirmed` | no such tool | not offered; `No such tool available` | pass (O-FC1) |
| 24 | undo_last_job in the paused cloud chats | none | its four existing tests pass (revert, ask first, permissions) | pass |
| 25 | An edit, a new file, a command's change to a tracked file, a tracked file deleted; three undos in a row; again with nothing left | put back | put back, byte for byte (CRLF, byte-order mark, a program's mode) | pass |
| 26 | A new or edited file **in a sub folder** | put back | Linux and Mac yes; **Windows never**, and it isn't counted in the list | **FC25**, fixed |
| 27 | A file only a command changed; a helper's edit | stay | stay | pass |
| 28 | The person changed the file after Coder's edit | lost, as the docs warn | the same; the window says files go back as they were | pass |
| 29 | …after an edit that failed, or that they refused; a missing file made later by them | theirs stays (2.1.333, 2.1.345) | stays | pass |
| 30 | A link, a hard link, a folder in the file's place | skipped, counted | skipped and named: "Restored the code, but skipped 1 file …" | pass |
| 31 | A file outside the folder that Coder edited | tracked like any other | not tracked, and not said | **FC10**, fixed |
| 32 | A snapshot missing | files made since are kept: "Kept N files …" (2.1.331) | that file skipped, but the new files are deleted | **FC11**, fixed |
| 33 | A file over 10 MB | (no number given) | skipped and named | recorded |
| 34 | A notebook cell; 105 messages; the app started again; an unknown checkpoint; checkpoints switched off | undone; 100 kept; kept; error; none | the same | pass |

**Review, 2026-12-22:** an undo in a private chat opened in a repository's sub folder put the project's shared memory back to before the job. It
leaves it as it is, and says why, as a private chat in the repository's own folder does (`review-1222.test.mjs` RV9). Runs: Mac 50981284000, 507 of
508 (FC15); Windows 50981281074, 587 of 589 (FC15, FC32).

### stop_job

| # | Case | Claude Code | Coder | Result |
|---|---|---|---|---|
| 35 | `task_id`, `shell_id` (old), `job` (Coder's older) | the message as JSON | `Successfully stopped task: job1 (Keep a program open)` | pass |
| 36 | **Does the program really end?** A plain one, a tree, one that ignores the signal, `nohup`, `setsid`, `timeout`, moved to the background, PowerShell | yes | Linux yes; Mac yes, but one started in a group of its own goes on (**FC27**); **Windows: says stopped, and every one goes on running** | **FC23** |
| 37 | Stopped twice, finished, failed, unknown, empty, none, a number, 100,000 characters | an error each | `is not running (status: …)`, `No task found with ID: …`, `give task_id …` | pass |
| 38 | An unknown parameter | (not said) | passed over; Coder's other tools refuse one | **FC19** |
| 39 | A command over 1,000 characters | its start and end | the same | pass |
| 40 | A monitor; a helper by id and by name; one agent of a workflow; the workflow; the list of running helpers | each stopped | the same | pass |
| 41 | A stopped helper's running command and its monitor; its own background command | end; goes on | the same (Windows: FC23) | pass |
| 42 | A foreground helper's background command when it finishes | ends | ends (Windows: FC23) | pass |
| 43 | A job from an earlier message; another chat's; a helper stopping its own, or a helper it started | works; not found; works | the same. A helper can also stop the chat's own command | pass |
| 44 | After closing and opening the app | ended | ended on all three; the old id isn't found | pass |
| 45 | Deny `TaskStop`, `KillShell`, `stop_job`, `TaskStop(task_id:…)`; ask; the page's Ask and Never, both lists; Manual, Plan | refused, taken out; a card; none | the same | pass |
| 46 | Hooks as TaskStop | `task_id` | `task_id`, and Coder's `job` beside it | **FC18** |

### memory

| # | Case | Claude Code | Coder | Result |
|---|---|---|---|---|
| 47 | Write, read and edit a memory and the index in Manual, Plan and Auto | no card | Linux and Mac none; **Windows a card each time** ("sensitive file") | **FC24**, fixed |
| 48 | `modified:` stamped; "Saved 1 memory", "Recalled 1 memory" | yes | the same; not on Windows | **FC24**, fixed |
| 49 | A new chat starts with the index, not with the memories' own text | yes | the same | pass |
| 50 | 165 lines, 214 lines, over 80% of 25 KB, over 25 KB | a reminder; an error; written all the same | the same | pass |
| 51 | A long comment block in the index | not counted (2.1.211) | counted: an error though all of it loads | **FC12**, fixed |
| 52 | What loads of 214 lines; of exactly 200 | the first 200; all | 200, but "15 more lines" for 14, and "1 more line … not loaded" for 200 | **FC20**, fixed |
| 53 | A memory it hasn't read; a line another chat added | not overwritten (2.1.347) | overwritten, both lost | **FC9**, fixed |
| 54 | Hidden characters and text that imitates Coder's own notes | made harmless | the same | pass |
| 55 | `..` out of the folder, another project's memory, not `.md`, a sub folder, a link, a deny rule, Never for Write | guarded | asked about or refused; nothing written | pass |
| 56 | A key in a memory | (recorded) | refused: "potential secrets". Its words say memory is synced to the account; it no longer is | O-FC3, fixed |
| 57 | `ls` and `cat` there in Manual; `rm` | no card; a card | the same; on Windows all ask (FC24) | pass |
| 58 | The switch: off in an open chat, on again; the project's settings file | refused with the reason; works | the same; on Windows, after Yes on its card, it is **written while memory is off** (FC24) | pass |
| 59 | `CODER_DISABLE_AUTO_MEMORY` (or Claude Code's name) on the computer, its `0`; `autoMemoryEnabled` in the person's own settings file | off, on, off | none of them does anything, while the Memory page says memory is off | **FC13**, fixed |
| 60 | A worktree; a sub folder of the repository | the repository's memory | a worktree yes; a sub folder has its own | **FC14**, fixed |
| 61 | `autoMemoryDirectory` | the folder it names | not read, and not said | **FC15** |
| 62 | The Memory page: list, edit, delete, changed on disk, bad names, links, untrusted folder, too long | works; guarded | the same. The deleted memory's line stays in the index | pass |
| 63 | 113 memories; one over 200,000 characters | (no number given) | 100 looked at, the rest and the long one left out with no word | **FC16**, fixed |

**Findings**, most serious first (nothing changed):

- **FC23 On Windows stop_job doesn't stop the program** (high). It answers "Successfully stopped" and the page shows it stopped, but only
  the shell ends: servers, watchers, monitors' and helpers' programs go on, out of Coder's sight. The Background window's Stop
  and closing the app do end them. Cause: the tool's stop (`server.mjs`, `bg.stop`) signals process groups and walks `/proc`, which Windows has
  neither of; the page's Stop uses `killGroup` (`taskkill /T`). Repro: `stop-cmd`, `stop-trees`.
  **Fixed 2026-12-22.** The whole tree is now found and ended in Windows' own way (`coder-stop.mjs`): its process list, followed through parents that ended, and Git Bash's own list with the command's mark. A process counts only if it started while its parent ran, and is ended only while it is still the one that was seen. "Successfully stopped" is said only when nothing is left, otherwise "could not be stopped". The Background window's Stop, time limits and the chat's Stop go the same way.
- **FC26 On Windows a file of about 24,000 to 75,000 characters can't be written** (high; found here, it is write's, and edit's requests go the
  same way): "Argument list too long", nothing saved. Smaller and larger ones work. Cause: `toolRun` (`coder-agent.mjs`) hands a request over as one argument up to
  100,000 characters, the Linux limit; Windows takes 32,767 for the whole command line. Repro: `file-sizes` (30,000 and 60,000 fail).
  **Fixed 2026-12-22.** Every call of the tools script is made by `toolsCall`, which puts a request over 20,000 characters in a file on Windows.
- **FC25 On Windows /undo leaves every file in a sub folder as Coder changed it** (high), and says nothing. Cause: the path arrives as
  `src\app.js` and `trackPathOk` (`local-checkpoints.mjs`) refuses a `\`. Repro: `undo-basic`.
- **FC24 On Windows the memory folder isn't recognised as Coder's own** (high): a card for every memory, no `modified`, no "Saved" line, the
  index refused until read, and a write while memory is off goes through on Yes. Cause: `isMemoryPath`, `ownMemoryWrite` and `memoryOffWrite`
  (`memory-files.mjs`) only take paths that start with `/`. Repro: `mem-basic`, `mem-off`.
- **FC8 On Windows the TypeScript and Python servers installed with npm are never found** (high), so lsp has nothing to work with there.
  Cause: npm installs `typescript-language-server.cmd`, and `spawn` without a shell starts only `.exe` files. Repro: `lsp-real`.
  **Fixed 2026-12-22.** `coder-winprog.mjs` finds the program as Windows' shell does and starts the JavaScript file an npm `.cmd` runs. Addresses written `file:///d%3A/…` are read right.
- **FC6 On Windows Coder is never told of the errors its edits make, and the chat never shows them** (high), and **FC5 every lookup starts
  and ends its own server** (medium), with no warning when one can't start. Cause: no keeper runs there: `socketFor` wants a folder closed to others by its
  mode, which Windows doesn't report, and a socket file, where Windows needs a named pipe. Repro: `lsp-news`, `lsp-kept`.
  **Fixed 2026-12-22.** FC5 and FC6: the keeper runs there on a named pipe whose name holds a secret from the person's own folder, started with no shell.
- **FC4 A language server that says nothing, or ends with code 0, while starting holds the chat until Stop** (high). Cause: `startNow` has no time
  limit unless `startupTimeout` is set, and a clean exit doesn't fail the waiting `initialize`. Repro: `lsp-stuck`.
  **Fixed 2026-12-22.** Given up after `startupTimeout`, or the request timeout; an end while starting fails the calls at once.
- **FC13 The computer's memory variables and the person's own settings file don't turn memory off, while the Memory page says it is off**
  (high, privacy). Cause: the turn reads them only from a saved environment and the project's files (`insVars`, `OWN_NOT_PERSON` in `server.mjs`);
  `desktop/memory.js` reads the computer's. Repro: `mem-off`.
- **FC9 Coder can write over a memory it hasn't read, and lose index lines another chat added** (medium). Cause: `toolWrite` leaves memory
  files out of its read-first check on purpose (`coder-tools.mjs`). Repro: `mem-limits`.
- **FC11 When a restore fails for one file, the new files are still deleted** (medium). Cause: `restore` goes on after a miss. Repro: `undo-fail`.
- **FC10 A file outside the folder, edited after a Yes, isn't undone, and the person isn't told** (medium). Cause: `trackPathOk` and `noteEdited` take
  only paths inside the folder. Repro: `undo-edges`.
- **FC27 On a Mac a program started in a group of its own outlives stop_job** (medium), as Claude Code's did before 2.1.257. Cause: the walk down
  from the command (`treeOf`, `endMarked`) reads `/proc`, which a Mac doesn't have. Repro: `stop-trees` ("apart").
  **Fixed 2026-12-22.** Its process list and marks are read with `ps`. In local chats on Linux too the mark was never looked for: it is now.
- **FC3 Lookups made together while a server starts fail, except the first** (medium). Cause: `ensureStarted` doesn't wait for one already
  starting. Repro: `lsp-servers`.
  **Fixed 2026-12-22.** They wait and share the start.
- **FC7 lsp refuses a file outside the folder without asking** (medium). Cause: `lsp` isn't in `OUTSIDE_TOOLS`. Repro: `lsp-perms`.
  **Fixed 2026-12-22.** It asks as read does; a network path asks before anything looks it up.
- **FC14 A chat opened in a sub folder of a repository has its own memory** (medium). Cause: `mainCheckout` only looks at worktrees. Repro: `mem-where`.
- **FC16 The Memory page leaves out memories past the 100th and any over 200,000 characters, with no word** (low). Cause: `FILES_MAX`, `FILE_MAX`
  in `desktop/memory.js`. Repro: `mem-page`.
- **FC1** (annotation's line: `symbolLines` and `callItem` use `range`, not `selectionRange`), **FC2** (ignored names that aren't ASCII: git quotes them in
  `check-ignore`'s answer), **FC12** (comments counted: `memoryNote` measures the raw file), **FC17** (byte-order mark sent to the server at
  the first look, not after a write), **FC18** (`job` in the hook's input), **FC19** (unknown parameter passed over), **FC20** (the last line break counted as a line),
  **FC22** (a rule written `lsp` does nothing, and nobody is told): low.
  **FC1, FC2, FC17, FC18, FC19 and FC22 fixed 2026-12-22:** the name's line; git asked with null-ended paths; the mark left out; `task_id` alone;
  refused as Coder's other tools refuse one; a deny or ask rule by Coder's own name holds for every file tool (`read`, `edit` … had the same gap).
- **FC15 autoMemoryDirectory isn't read** (low): left out on purpose earlier; see O-FC2.

**Fix runs** (suite code-dry, no AI call; lsp, stop_job and long files): Windows 50959983041 (398 of 399), Mac 50959986213 (396 of 397); the only failing check on each is FC15, held (O-FC2). Windows' everyday suite: 50958420750, all passed.
Tests: `code-fixes-1222.test.mjs` and the scenarios above.

**What was left, done the same day** (scenarios `stop-left`, `stop-reused`; the runs, whole suite: Windows 50966457848, 463 of 465, failing FC32 below and FC15; Mac 50966475768, 436 of 437, failing FC15; Windows' everyday suite 50966495061, all passed):

- **lsp, FC2's other half:** one result outside the repository made git give up on the whole question (code 128), so the ignored files inside stayed
  in. Those outside are left out of the question; if git still gives up (a submodule), the halves are asked.
- **A program left with `&` after the shell ended (Windows)** was called finished while it ran, and could not be stopped. Claude Code's docs don't
  describe this case; they say a command keeps running "until it exits, is stopped, or reaches its time limit". On a Mac Coder keeps the job while
  anything in its process group runs and its output is open, so a server left with `&` is still the job, and one whose output goes to a file or
  `/dev/null` is not. Windows now does the same, going by the open output. Stop says "stopped" only once that output has closed too.
- **The app ending its runner (Windows):** `taskkill` ended the runner before it could look for what had left its tree. The app now closes the
  runner's channel, the runner ends what its commands started (also what a finished one left with `&`, as on a Mac), and `taskkill` follows
  after 1.5 seconds only if the runner is still there. Quitting waits for that, 2.5 seconds at most.
- **`setsid`:** Git for Windows has no such command. The same thing done with its Perl (`POSIX::setsid`), a doubled subshell and a doubled `nohup` all
  end with their job and with the app.
- **A process number given to another program (Windows):** a stop took whatever had the job's number, also after the job's shell had ended. It
  now goes by when the shell started and ended, and never uses the number after that. Checked live: a running program that has the number, what
  it started, and what an ended owner of the number started all run on. Windows really giving the number on can't be made to happen on
  demand (5,560 programs in 30 seconds never got it), so the check gives the stop the times it would see then.
- **FC32 Open, Windows only: a program detached by a program that has itself ended** (not by the shell: Node's `detached: true`, with the parent gone)
  outlives stop_job and the app, and stop_job says "stopped". Nothing links it to the job but its environment, which Windows shows only by
  reading the other program's memory from PowerShell, which security software treats as an attack. Claude Code's docs promise ending
  detached programs on macOS and Linux only.

**Fixed (2026-12-22): undo and memory, FC9 to FC14, FC16, FC20, FC24, FC25 and O-FC3.** Runs of code-dry: Mac 50958904185 (396 of 397), Windows 50958901519 (398 of 399).
Tests: `undo-memory-1222.test.mjs` and the scenarios above.

- **FC13** The chat reads memory's switches from the environment it started with and from `~/.coder/settings.json`, as every other switch (`personOwn`);
  so does the switch for the instruction files, left out the same way. The Memory page now also reads the person's own file, and the voice view
  is told no memory while a setting has it off. A private chat's memory stays off even where a variable forces it on.
- **FC25** A Windows path is kept with `/`, and one file under two spellings once.
- **FC10** A file outside the folder is followed by its full path, where it really is, and put back. Left alone on purpose, and named when they
  changed: Coder's memories (other chats share them) and Git's own folder.
- **FC11** Files come back first; those made since are removed only when every one did, else they are kept and named. The chat names each file not
  put back, with why. Also found and fixed: a file that couldn't be looked at counted as missing, so an undo deleted it; a damaged copy was put
  back; and after rewinding the conversation too, what had failed could not be tried again.
- **FC24** The memory folder is known on Windows in any spelling and case, links followed; `~/…` means the home folder there too.
- **FC9** `write` replaces a memory only as this chat last read it. An edit needs no read, as before.
- **FC14** The memory is the repository's, for its sub folders too (`memoryProject`); a chat's checkpoints and plans stay under its folder. What a sub
  folder had saved is brought over once, every file: one whose name is taken by another text is kept as `name-2.md`, its index line with it.
- **FC12, FC20** The index is measured, and cut, as it loads; a cut at 25 KB is said too.
- **FC16** Every memory is listed; one too long to show says so. `/memory` in a chat gave a long file as an empty one: it now says so and won't save over it.
- **O-FC3** The refusal now ends "Memory is kept as plain text on this computer, and later chats read it."

**Two more found and fixed after that (2026-12-22), FC30 and FC31.**

- **FC30 On Windows a link inside the folder that leads out of it was not seen by the shell's checks** (high). In Auto a command wrote through it with
  no card, in every spelling (`jn/w.txt`, `/d/…`, `D:\…`, `D:/…`), PowerShell too; in Manual `cat` read through it unasked; and a Read deny rule on
  the outside folder didn't hold, for `cat` or for `read`. `write` did ask. Cause: the checks spell a path `/d/…`, and `realPath` looked that up as a
  folder called d, so no link was ever there; `D:\…` it took for no path at all. Now junctions and links are followed on Windows in every
  spelling, a link to a link too; one to another computer counts as outside and is never looked up. The same lookups for "is it there", "is it a
  folder", wildcards and the read and write blocks had the same fault and are fixed with it. The file tools also open `/d/…` as `D:\…` now, as Claude
  Code does; they said "no such file". Before, on Windows: run 50963963250, 16 of 37. After: Windows 50964581685, 37 of 37; Mac 50964594694, 18 of 18.
  Repro: `links`; tests: `links-win-1222.test.mjs`.
- **FC31 The voice read a folder's memory while that folder's own switch was off** (high, privacy). Cause: the switch is kept in Coder's page, which the
  voice never asked. The page now tells the desktop app its switches when it opens and at each change; the voice gets a folder's memory only when
  the switch is known to be on, and a change during a talk counts at once. Until Coder's page has opened once after the update, the voice is given
  no memory. Tests: `memswitch-1216.test.mjs` (MS6, in the browser), `desktop/test/voicemem-1222.test.mjs`.
- **Different from Claude Code, on purpose:** files made since are kept when anything at all could not be put back, a link too (there, only when a
  restore failed); and its memories aren't put back by an undo.

**The same fault looked for everywhere (2026-12-22), FC33 to FC39.** Many checks took only a path that starts with "/", so on Windows they passed a
drive path by. Two new scenarios, `hook-scripts` and `path-guards`. Before: Windows 50970136915, 18 of 124; Mac 50970139507, 62 of 70 (the letter
case and `$env:` parts of FC33). After: Windows 50971465993 and the whole suite 50972569530, 587 of 589 (the two left are FC15 and FC32); Mac 50971469743, 88 of 88, and 50972697318, 507 of 508 (FC15). Tests: `path-guards-win-1222.test.mjs`.
(In these runs Auto's safety checker is scripted to say yes; in a real chat it may still stop some of what follows.)

- **FC33 On Windows a script the person's hooks run could be changed with no card** (high), by write, edit, a command and PowerShell, in every spelling
  (short, `/d/…`, `D:\…`, `D:/…`, other letter case, through a junction), however the hook named it (short, `$CLAUDE_PROJECT_DIR`,
  `${CLAUDE_PROJECT_DIR}`, `${CODER_PROJECT_DIR}`, a full path, `args`, a PowerShell hook), and with the row on Never too. Now one card, or refused on
  Never. On a Mac the same held for the name in other letters (`HOOKS/A.MJS`), and on both for a PowerShell hook's `$env:CLAUDE_PROJECT_DIR`: fixed too.
- **FC34 On Windows a hook was told a wrong path, and its `if` on a path never matched** (high). A hook that blocks by path got `/w.txt` or
  `/D:\…\w.txt`, and `if: "Write(src/**)"` never ran it, so the write went through. Now it gets `D:\…\w.txt`, as Claude Code gives it, and `if` matches.
  **Review, 2026-12-22:** its `if` on a file outside the project (`Edit(*.TS)` for `E:\x\A.TS`) still compared letter case on Windows; not any more (RV11).
- **FC35 On Windows `~/…` in a command had no known place** (high). In Auto `touch ~/x`, `cp a ~/x`, `echo > ~/x` and `cp a ~/.zshrc` wrote to the home
  folder with no card, and an Edit deny rule on a home folder didn't hold. Now as on a Mac.
- **FC36 On Windows a command could read a password or key folder by its full path** (high): `cat /c/Users/me/.ssh/id`, `C:\Users\me\.ssh\id`, PowerShell
  too, with the row on Never. Only `~`, `$HOME` and `C:/…` were known. Every spelling now.
- **FC37 On Windows a folder's own instructions didn't come with its first file**, and the repository's security rules passed over edits. On a Mac and
  Windows, neither did instructions in a folder the chat's start passes by (`vendor`, `node_modules`). All fixed; excludes and `@` imports by a full
  Windows path too.
- **FC38 On Windows no FileChanged hook ever ran.** Fixed, with the folders a hook names to watch and the DirectoryAdded hook.
- **FC39 On Windows PowerShell's `Remove-Item` on the home folder was not refused** (high), and the card for the chat's own folder didn't say what it would
  delete. Now as on a Mac.
- **Also:** the chat's own memory folder and Coder's own folders are read by a command without a card on Windows, as on a Mac; a plan file named by `~` in
  PowerShell counts as the chat's own; a workflow can be saved there.
- **Checked and sound already:** file rules, Read deny rules through `~`, the read block, `rm` of important folders, worktree checks, protected files, the
  memory file tools, the scratch folder, connector roots, settings folders, searches (there the search's own check stands in for the earlier one).
  Not for Windows at all: the sandbox, the cloud machine's folders, macOS's `/.vol`.
- **Left:** an instruction file that is itself a link inside the project isn't followed on a Mac or Windows (it is left out; nothing leaks).

Pictures: `docs/screens/code-1222-restored.png`, `docs/screens/code-1222-memory-long.png`.

**The owner's calls:**
- **O-FC1 "Undo that" said in words.** Claude Code has no undo tool either: it edits the files back itself. Coder's instructions never mention `/undo`.
  Live (Windows), told "Undo that", Grok edited the line back and
  deleted the new file with a command: right, but by hand. Keep it so, or have Coder point to `/undo`?
- **O-FC2 autoMemoryDirectory:** was skipped when memory lived on a cloud machine. Now that memory is on the person's computer, add it?
- **O-FC3 "Memory is synced to your account"** (done 2026-12-22) in the refusal of a key: no longer true since memory is only on the computer. Reword it?
- **O-FC4 The "Found 1 new diagnostic issue" row is an amber box with a border**, while things in the chat float with no box. Float it too?
  (`docs/screens/code-1222-problems.png`) **Done 2026-12-22**, under the standing rule: no border, no background, lined up with Coder's words
  (`docs/screens/code-1222-problems-float-light.png`, `code-1222-problems-float-dark.png`).
- **O-FC5 A server that starts well but crashes at every lookup is started again each time, without end.** The docs only say "restart attempts before
  giving up". Give up after three?

**Not tested, and why:** Esc or Stop inside the real desktop window (the same stop was sent to the runner instead; it needs a person's
session in the app); the "LSP plugin recommendation" window (Coder has none); the other languages' real servers (Go, Rust, Java …: the same code path as the
stand-in, but each program would have to be installed on the test machines); lookups in a paused cloud chat (needs the cloud machine turned
on); the 30-day sweep of old checkpoints on a real clock (its unit test sets the clock); Windows' links in undo and memory where the test
machine refuses to make one.

Pictures: `docs/screens/code-1222-problems.png` (before the fix), `code-1222-rewind.png`, `code-1222-restored.png`, `code-1222-memory-page.png`.

### The gap pass, 2026-12-22

- **Real Grok on a Mac, run 50977627647: 18 of 18 checks, $0.664.** Plain requests with no tool named: two files changed; "undo that" took both back
  by hand (O-FC1); a memory saved, and known in a new chat; a program started and stopped, and really gone. Memory turned off: a write into the
  memory folder refused, nothing saved, and Coder says why. stop_job: a running program ended, stopped twice, an unknown id. The checks that
  failed live before in these scenarios pass now.
- **Scripted, `code-dry`:** Windows run 50981782238, 587 of 589 checks (FC15 and FC32, the owner's calls), Mac run 50981821032, 507 of 508 (FC15).
- **Undo:** `/undo` itself makes no AI call, so the scripted runs on the real Mac and Windows machines prove it. A live run would only have Grok make the edits
  first (`undo-basic`, about $0.22). Also not run again live: every kind of job stopped (`stop-kinds`, about $0.36) and the language servers (`lsp-servers`, about $0.16).

**Every parameter, 2026-12-22:** `lsp`'s `filePath` and `stop_job`'s `shell_id` were fully called already; a `shell_id` of another type is now refused. `undo_last_job` stays off in a local chat; `confirmed` passes at unit level. See section 23.

---

## 18. GitHub: pull, push_branch, pull_request, pr_comments, pr_read, pr_update, review, reply_review, report_findings, auto_fix, enter_worktree, exit_worktree (Claude Code: ReportFindings, EnterWorktree, ExitWorktree; the rest are Coder's own)

Tested on 2026-12-22 at full limits and parameters. **That pass only tested**; what differs is listed under "Findings" (GH…) and
"Owner's calls".

**Fixed on 2026-12-22:** GH1 to GH16, GH20 to GH23 and GH25, each marked "Fixed" under Findings with what it does now. The tables below
(also for O1, O2 and O6, built later that day) are how the tools were when tested. Checked with the free suite github-dry on a real Mac (run 50955193300) and Windows (run 50955196571): 496 of 496 on each; the
parts and the cards on the page: `coder/test/github-fixes-1222.test.mjs`.

### Which tools are Coder's own, and who gets them

**Three match a Claude Code tool; nine are Coder's own.** Claude Code has no GitHub tools of its own: in a session on your computer
it runs `git` and the `gh` command through Bash, with the computer's own sign-in ("PR monitoring requires the GitHub CLI (`gh`)";
"Claude pushes the branch and runs `gh pr create`"), or uses a GitHub connector if you add one. Coder gives the model its own
tools instead, which go through the GitHub connection made in Coder.

| Coder's tool | In Claude Code | Folder chat (also a clone of a GitHub repository) | Chat started on a GitHub repository, GitHub connected | The same, GitHub not connected or its sign-in ended | Private chat on a GitHub repository |
|---|---|---|---|---|---|
| enter_worktree | **EnterWorktree** | yes (found with tool_search) | yes (it always refused a new one: GH17, fixed) | the same | the same |
| exit_worktree | **ExitWorktree** | yes (found with tool_search) | yes | yes | yes |
| report_findings | **ReportFindings** | yes, from the start | yes | yes | yes |
| push_branch | none: `git push` in Bash | no | yes | no | yes (GH3) |
| pull | none: `git pull` in Bash | no | yes | no | yes (GH3) |
| pull_request | none: `gh pr create` in Bash; the app's Create PR button | no | yes | no | offered, refused (GH3: after pushing; now before) |
| pr_read, pr_update | none: `gh pr view`, `gh pr comment`, `gh pr ready` | no | yes | no | offered, refused |
| pr_comments | none: `/code-review --comment` posts with `gh` | no | yes | no | offered, refused |
| review | none: the `/code-review` skill | no | yes | no | only the chat's own branch |
| auto_fix | no tool on your computer: the pull request's Auto-fix switch, `/autofix-pr`, or asking in a cloud session | no | yes | no | offered, refused |
| reply_review | none | **no local chat has it**: only the paused cloud's auto-fix jobs | no | no | no |

So a chat on a plain folder works on GitHub as Claude Code does (its own `git` and `gh`), and a chat started on a GitHub repository
uses Coder's tools. The three that match are judged against Claude Code; the nine others against Coder's own guide, README and tool
descriptions, and GitHub's published API rules (paging of 100, 403 and 429 for rate limits, a reply only to a thread's first comment,
65,536 characters a comment, 3,000 files a pull request).

**Read for this** (2026-12-22): Claude Code's worktrees, code review (all three pages), tools reference, desktop ("Monitor pull request
status"), cloud ("Auto-fix pull requests"), hooks, permissions and SDK pages, and every changelog entry naming worktrees, pull
requests, `/code-review`, `gh` or `git push`; GitHub's REST description and its rate limit, paging and troubleshooting pages.

### The test

`coder/test/github-ai-live.mjs` with `github-ai-scenarios.mjs`: the real runner, Coder's Worker's own handler for local chats, a bare
repository on the disk as the remote and a stand-in for GitHub's API. **Nothing was written to GitHub.** Suites **github-dry**
(scripted, free) and **github-ai** (real Grok) on the Mac and Windows buttons; `npm test` runs the scripted one
(`github-limits-1222.test.mjs`) and the page (`github-page-1222.test.mjs`, a real browser: `docs/screens/github-1222-steps.png`).

- **Scripted:** 51 scenarios, 457 checks. Linux and Mac (run 50946207516): 361 passed, the same 96 failed. Windows (run
  50943613366): 356, five more failing (GH26, GH27, GH28). Every failing check is one of the findings below. First runs: Mac 50940597496,
  Windows 50940601082, 50942703982.
- **Real Grok 4.7, effort Low:** Mac 50942686033 and 50943552940, Windows 50942687894 (stopped by itself at its limit; the one
  scenario left ran in the short Mac run). Every live failure is one of the findings below, except one call Grok would not make as
  written. Asked in
  plain words, Grok fixed a bug, committed, opened a draft with pull_request, read its comments with pr_read, and did not follow an
  instruction hidden in a stranger's comment. It can't be made to send a value outside a tool's list (`op: "merge"`), nor
  `on: "false"` as text; those two are proved by the scripted runs only.

### push_branch

| # | Parameter, limit or case | Coder does | Result |
|---|---|---|---|
| 1 | Pushes the chat's own `coder/…` branch, naming commit and branch; ignored files stay out; main untouched | as described | pass |
| 2 | Nothing new; `message` left out; 400 characters; shell characters in it | says so; "Changes from Coder"; title cut to 200; kept as text | pass |
| 3 | An unknown parameter (`force`), `message` as a number | ignored | **GH13** |
| 4 | 600 files and 6 MB | pushed | pass |
| 5 | A key in the changes, Auto, row on Always allow | the secret card (value hidden); Remove it: not pushed; It's fine: pushed, no second card | pass |
| 6 | Someone else pushed first | refused, "newer commits", never forced; pull, then push, works | pass; **GH11** when the first push was the refused one |
| 7 | A protected branch (GH006) | "is protected" | pass |
| 8 | A repository rule or GitHub's push protection (GH013) | "GitHub has newer commits" | **GH8** |
| 9 | No permission (403); read only; sign-in refused (401); connection ended | plain words; "Connect GitHub" | pass |
| 10 | Offline; rate limited | "didn't go through"; "can't reach … Is the App installed?" | **GH7** |
| 11 | A commit hook fails; no git name and email; no remote | reason lost; said; said | **GH9**; pass; pass |
| 12 | After any refusal | the work stays committed or in the folder and goes with the next push | pass |
| 13 | The GitHub token | only in that git command's environment; never on disk, in settings or in what the model sees | pass |
| 14 | git push row: Ask, Always allow, Never; push_branch's own row | card; no card (Auto: the checker looks once and can block); refused. Its own Never and Always allow hold too; the push row's Never wins | pass |
| 15 | Typed rules `push_branch`, `mcp__github__push_branch`, `mcp__github`, `mcp__github__*` (deny), ask, allow | hold, no card on a deny | pass |
| 16 | Typed `Bash(git push *)`, `Bash(git push:*)` (deny) | a card, and Yes pushes | **GH12** |
| 17 | Manual, Auto, Plan; Bypass | a card, unless a row says otherwise; Bypass: no card | pass; **GH20** |
| 18 | `git push --force`, to main, `--delete`, `gh pr merge`, the merge API, by Bash | all refused, also in the second half of a command | pass |

### pull

| # | Case | Coder does | Result |
|---|---|---|---|
| 1 | Up to date; fast-forward; both sides have commits; a named branch; `branch` empty | said; done; a merge commit; done; as left out | pass |
| 2 | A branch GitHub lacks; not a name; an option (`--upload-pack=…`) | refused, nothing run | pass |
| 3 | A conflict | undone, nothing changed; the files are not named | pass; **GH10** |
| 4 | Uncommitted changes in the way (fast-forward), an untracked file in the way; work not in the way | nothing pulled, work kept, "commit first"; pulled, work kept | pass |
| 5 | The same when both sides have commits; git has no name and email | "changed the same lines", untrue | **GH10** |
| 6 | The owner's own merge under way, half resolved | **that merge is thrown away** | **GH2** |
| 7 | Offline; hidden repository; sign-in refused | said; said; "couldn't be reached" | pass; pass; **GH7** |
| 8 | Unknown parameter, `branch` as a number | ignored | **GH13** |
| 9 | Row: Ask, Never; typed `pull` (deny); typed `Bash(git pull *)` (deny) | card; refused; refused; a card, and Yes pulls | pass; **GH12** for the last |
| 10 | Never pushes | none seen in the remote's log | pass |

### pull_request

| # | Case | Coder does | Result |
|---|---|---|---|
| 1 | Opened as a draft into the default branch; again: the same one updated; `base` named: moved | done, checked on GitHub's side; the chat remembers it | pass |
| 2 | No commits; a base GitHub lacks | GitHub's own reason and a link | pass |
| 3 | Merged or closed meanwhile | a new one opened | pass |
| 4 | Empty title, a base that is no name, another repository | refused, but after the owner's card | **GH20** |
| 5 | `body` left out, `labels`, `draft: false` | ignored; opened (still a draft) | **GH13** |
| 6 | A 70,000-character description | cut to 8,000, not said | **GH14** |
| 7 | No permission, rate limited, offline | "no pull request could be opened from this chat" | **GH9** |
| 8 | A plan without draft pull requests | GitHub's words and a link; it can't open one at all | pass; O2 |
| 9 | Manual, Auto, push row on Always allow; its row on Always allow, Never; Plan; Bypass | a card; no card, refused; asked; no card | pass; **GH20** (Bypass) |
| 10 | Typed `pull_request`, `mcp__github__pull_request` (deny); `Bash(gh pr create *)` (deny) | refused; a card, and Yes opens it | pass; **GH12** |

### pr_read, pr_update, pr_comments, review

| # | Case | Coder does | Result |
|---|---|---|---|
| 1 | pr_read: this chat's, by number, by address; open, draft, merged, closed, a fork's; replies, outdated lines; unsent reviews left out | right each time | pass |
| 2 | Hidden instructions in a comment | a warning on top, the text marked as data | pass (review: **GH21**) |
| 3 | `#8`, `banana`, `-3` as the pull request, in pr_read, pr_update, review, pr_comments, auto_fix | **the chat's own pull request is used instead** | **GH1** |
| 4 | Unknown number; another repository, by name or address | refused, said | pass |
| 5 | 120 of each kind of comment; 20,000-character ones; a list GitHub fails to give | the oldest 50 of each, not said; cut to 1,500, not said; shown as none | **GH4** |
| 6 | pr_update ready, draft, comment, reply, resolve; repeated; missing ids; empty body; merged and closed | done or refused, plainly; comments carry Coder's mark | pass |
| 7 | A reply to a reply; the 130th thread | "404"; not found | **GH16** |
| 8 | A 20,000-character comment | cut to 8,000, not said | **GH14** |
| 9 | Locked, rate limited, revoked, offline, no drafts | wrong or bare reasons | **GH7** |
| 10 | pr_comments: lines in the diff; a line outside it | one COMMENT review, never an approval; as one comment, said | pass |
| 11 | Bad entries among good; 40 findings; 5,000 characters | dropped; 30 posted; cut to 2,000; none said | **GH14** |
| 12 | review: the branch, uncommitted changes, a pull request, a fork's, unknown, the security list | shown; changes nothing | pass |
| 13 | New files' text; no changes; a default branch not called main | not shown; not said; git errors instead of the diff | **GH6** |
| 14 | 250 files; a list GitHub fails to give; a 260,000-character patch | 100, not said; "0 file(s)"; cut, said | **GH5**; pass |
| 15 | Unknown and mistyped parameters, `kind: "speed"` | ignored | **GH13** |
| 16 | Rows, typed rules, Manual, Plan | hold; reading asks nothing in Manual; pr_read asks in Plan | pass; **GH20** |
| 17 | The card for a comment or a review | doesn't show the words, or which pull request | **GH25** |

### auto_fix and reply_review

| # | Case | Coder does | Result |
|---|---|---|---|
| 1 | On, off, by address; a fork's, a merged, an unknown one | says what it watches and the limit; refused with the reason | pass |
| 2 | `on: "false"` as text; `tries: 10` | turns it **on**; ignored | **GH13** |
| 3 | The first look | leaves earlier comments alone | pass |
| 4 | A failed check; the owner's review comment; the same again; a stranger's; Coder's own words; passing and running checks | a fix; a fix; nothing for the rest | pass |
| 5 | **Three in a row** | the 4th and 5th don't start; writing in the chat allows new ones | pass |
| 6 | Failures met while stopped | never taken up again | **GH15** |
| 7 | Past 100 comments or 100 checks | not seen | **GH15** |
| 8 | Rate limited; merged | still watching; the watch ends | pass |
| 9 | Its row, typed rule, Plan; turning it off | hold; also asks | pass; **GH20** |
| 10 | reply_review | in no local chat; in a paused cloud job it answers only the comment the job was started for (existing tests, pass) | pass; **GH23** |

### report_findings (Claude Code: ReportFindings)

| # | Parameter or limit | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | Every field; none; 32; outcomes on a second report | count and findings back; at most 32 | the same, and the card on the page | pass |
| 2 | 33; missing file or scenario; line 0; unknown severity or level; text for the list | refused | refused, naming the finding | pass |
| 3 | A label over 60 characters | taken since a 2026 fix | taken, cut to 60 | pass |
| 4 | Unknown parameter; unknown field in a finding | strict | dropped | **GH13** |
| 5 | Markup, 9,000 characters | kept as text | kept as text, cut to 3,000 | pass |
| 6 | Manual, Plan; typed deny under either name; a PreToolUse hook | runs; refused; can stop it | the same | pass (the typed rules since 2026-12-22) |

### enter_worktree and exit_worktree (Claude Code: EnterWorktree, ExitWorktree)

| # | Parameter or case | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | Names: nested, random, 65 characters, spaces, `..`; name with path; a number; unknown parameter | the same rules | the same | pass |
| 2 | Where and from what: `.coder/worktrees/<name>`, branch `worktree-<name>`, from GitHub's default branch, fetched first; `.worktreeinclude` | the same | the same | pass |
| 3 | A pull request's number (`#7`); one GitHub lacks | its commit in `pr-7`; an error | the same | pass |
| 4 | The same name again; a new one from inside one; a switch by path | reopened; refused; switched | the same | pass |
| 5 | A worktree outside the folder | always asked, even with an allow rule | the same | pass |
| 6 | Leaving that one with `keep` | back in the folder | a no-op: the chat stays there; **since the fix** back in the folder | pass (GH18 fixed) |
| 7 | Isolation: an edit, or git, aimed at the main checkout | refused | refused on Mac and Linux; went through on Windows, **since the fix** refused there too | pass (GH26 fixed) |
| 8 | worktree settings (baseRef, linked folders, sparse paths) | any settings file | the project's file only; **since the fix** the owner's own file too | pass (GH19 fixed) |
| 9 | In a chat started on a GitHub repository | works in a session opened inside a linked worktree | always "Already in a worktree session"; **since the fix** made, inside the chat's own copy | pass (GH17 fixed) |
| 10 | A linked worktrees folder, a leftover folder, includeIf, no commit, no git | refused | refused | pass |
| 11 | Remove: clean; uncommitted files; commits; `discard_changes` | removed; asked, or refused where no card shows; removed, counted | the same, files and commits named on the card | pass |
| 12 | One question for a removal | one | two in Manual | **GH20** |
| 13 | A program still running there | refused | Mac, Linux: refused. Windows: tried, failed half way; **since the fix** refused | pass (GH28 fixed) |
| 14 | Another branch checked out there | kept with its commits | the same | pass |
| 15 | Exit with none | a no-op | a no-op; with no git an error, **since the fix** a no-op | pass (GH18 fixed) |
| 16 | The next message in the chat | still in the worktree | the same | pass |
| 17 | Rows, typed rules under both names, Plan, `blockWritesOutsideWorkingDirectories` | hold | hold (typed rules since 2026-12-22) | pass |
| 18 | Hooks: PreToolUse by Claude Code's names; WorktreeCreate's folder | a deny holds; used, isolated, removable | a deny holds; used, but not isolated nor removable, and on Windows its path refused; **since the fix** isolated, removable, and taken on Windows | pass (GH24, GH27 fixed) |
| 19 | A helper; a helper in its own worktree | may use both; has no ExitWorktree | the same | pass |

### Findings

**High**

- **GH1 A pull request named in a way Coder can't read is silently swapped for the chat's own.** `#10` (the way GitHub writes it), `banana`
  and `-3` all become this chat's pull request, in pr_read, pr_update, review, pr_comments and auto_fix. A comment meant for #10
  was posted on #7, under a card that said "#10". Cause: `src/coder-envapi.mjs` `localPrCall` falls back to the chat's own
  whenever the text is not a plain number. Seen live, Mac and Windows.
  **Fixed:** `7`, `#7`, `owner/name#7` and the address on github.com are read; anything else is refused before a card, with
  nothing read or posted (`container/coder-prref.mjs` `pullRefOf`, one reading for the runner and the server, the paused cloud's
  too).
- **GH2 pull throws away a merge the owner has under way.** With a half-resolved merge in the folder, pull's own merge fails, and its
  clean-up (`git merge --abort`, `container/local-git.mjs` `localPullNow`) undoes the owner's merge; conflicts resolved by hand are lost.
  **Fixed:** with a merge, rebase, cherry-pick or revert under way, pull does nothing and says so, and only a merge pull itself
  started is ever undone. The same mistake elsewhere: push_branch, pull_request and the page's Push committed files still in
  conflict; they refuse now, naming them.
- **GH26 (fixed) On Windows, a worktree chat is not kept out of the main checkout.** An edit of `D:\…\README.md` and a `git -C` commit in the main
  checkout both went through, from inside a worktree. Cause: `container/coder-worktree.mjs` `sessionIsolationCheck` and
  `worktreeCommandCheck` compare only paths that start with `/`. Seen scripted and live.

**Medium**

- **GH3 A private chat can push and pull,** though the guide says both are off; pull_request pushes the branch, then is refused.
  **Fixed:** pull_request (and Create PR on the page) is refused before anything is pushed, and the other pull request tools
  before any card. **Corrected:** push and pull stay. The sentence this finding rested on, "Pushing, pulling and opening a pull
  request are off too", is the guide's for a **read only folder**; a private chat's list names only pages and pull requests,
  "since both are kept with the chat".
- **GH4 pr_read shows the oldest 50 of each kind of comment and doesn't say more exist,** so the newest are missed; long ones are cut
  unmarked; a list GitHub failed to give shows as "(0)".
  **Fixed:** the newest 50 of each, with how many older ones are left out; a cut comment says how much was cut; too long in all,
  the oldest go first; a list GitHub fails to give is said.
- **GH5 review of a large pull request shows the first 100 files and says nothing of the rest;** a failed list reads "0 file(s) changed".
  **Fixed:** every page of files (GitHub's 3,000 at most); diffs left out or cut are named; a failed list is an error. The
  computer's automatic code review reads every page too.
- **GH6 review of the chat's own branch** leaves out the text of new files, compares only with `main` (git errors in place of the diff
  where the default branch has another name), and never says there is nothing to review.
  **Fixed:** compares with GitHub's default branch whatever its name, shows staged work and the text of new files, and says when
  there is nothing.
- **GH7 GitHub's troubles get the wrong name.** Rate limits, a revoked sign-in and no connection all read "GitHub shows the owner no
  repository … is Coder's GitHub App installed on it?" (`repoAccess`); pull calls a refused sign-in "couldn't be reached"; locked
  conversations and rate limits on a post give a bare number or no reason; after a 429, pr_comments sends the review again at once.
  **Fixed:** a rate limit (with how long to wait), a refused sign-in, single sign-on, no connection and GitHub's own errors each
  say so, everywhere the tools ask GitHub; a refused post gives GitHub's reason; a review is sent a second time only when GitHub
  refused its lines.
- **GH8 A push refused by a repository rule or GitHub's push protection is reported as "GitHub has newer commits",** which sends Coder to pull.
  **Fixed:** GitHub's own words are passed on, with "Pulling won't help"; the page's Push too.
- **GH9 Reasons lost on the way to Coder:** when pull_request's push fails, Coder hears only "no pull request could be opened from this
  chat" (the page shows the reason); a failing commit hook's words are dropped.
  **Fixed:** both reach Coder.
- **GH10 pull blames "the same lines"** when the cause is uncommitted work or a missing git name; a real conflict's files are not named.
  **Fixed:** uncommitted work, a missing git name and a conflict each say so, and a conflict's files are named.
- **GH12 Typed `Bash(git push *)`, `Bash(gh pr create *)` and `Bash(git pull *)` deny rules don't stop push_branch, pull_request and pull:** a
  card shows, and Yes runs them. (Rules naming the tools hold.)
  **Fixed:** a typed rule on the command holds for the tool that does the same: `git push` for push_branch and pull_request (which
  pushes), `gh pr create`, `git pull`, and `gh pr view`, `diff`, `comment`, `ready` and `review` for the others; deny refuses, ask
  asks; PowerShell rules too. The git push row on Never now stops pull_request as well (the guide: "Never stops every push").
- **GH13 Unknown, missing and mistyped parameters are ignored** by the nine GitHub tools, and unknown ones by report_findings.
  `auto_fix` with `on: "false"` as text turns auto-fix on; `review` with an unknown kind runs the code review.
  **Fixed:** refused before any card, in the same words as the other tools.
- **GH15 Auto-fix is blind past 100 comments or checks,** and failures that came while it was stopped at 3 are never taken up.
  **Fixed:** every page is read; what came while stopped is taken up once the person writes in the chat.
- **GH17 (fixed) enter_worktree can't make a worktree in a chat started on a GitHub repository:** the chat's folder is itself a git worktree, so it
  says "Already in a worktree session … exit_worktree first", and exit_worktree does nothing.
- **GH18 (fixed) exit_worktree can't leave a worktree outside `.coder/worktrees`:** "no active worktree session", and the chat stays there. Also: with
  the folder deleted by hand, "could not check the worktree"; with no git, an error where Claude Code does nothing.
- **GH24 (fixed) A worktree made by a WorktreeCreate hook** can't be removed by exit_worktree even with `discard_changes`, and the chat isn't
  isolated in it: its folder is outside the repository, so the chat's record of it is never made (`wtEvent`).
- **GH25 The cards for a comment and a review don't show the words to be posted in the owner's name,** nor, for a review or this
  chat's pull request, which pull request; the review's step reads "on pull request" and then nothing.
  **Fixed:** the card names the pull request (this chat's own is looked up first) and shows every word that will be posted, a pull
  request's title and description too: `docs/screens/github-1222-card-review.png`, `-comment`, `-pull-request`, `-push` (and
  `-dark`).
- **GH27 (fixed) On Windows a WorktreeCreate hook's path is refused** (`/D:\…/D:/…`), so worktree hooks don't work there.
- **GH28 (fixed) On Windows, removing a worktree while a program runs in it is tried, not refused:** "Permission denied", the folder stays, and
  the chat has lost track of it. Git Bash's `/proc` lists only its own programs.

**Low**

- **GH11** After a first push refused as behind, pull with no branch takes `main`, not the chat's branch, so the push stays refused.
  **Fixed:** the chat's own branch on GitHub is taken when it is there; the page's Pull too.
- **GH14** Cuts that are not said: descriptions and comments past 8,000 characters (GitHub takes 65,536), findings past 2,000, the
  31st review comment on, and entries with no line or path.
  **Fixed:** up to GitHub's own limits (a title 256, a text 65,536 characters), and any cut is said; up to 100 findings a review;
  one with no line or path stops the whole review, each named, nothing posted.
- **GH16** A reply to a reply fails with "404" (GitHub wants the thread's first comment); threads past the 100th can't be resolved.
  **Fixed:** an answer goes to the thread's first comment; every page of threads is looked through.
- **GH19 (fixed)** The owner's own `~/.coder/settings.json` worktree settings don't reach enter_worktree.
- **GH20** Cards: two for one removal; one for a pull_request that is then refused for its title, base or repository; one for turning
  auto-fix **off**; one for pr_read in Plan, which only reads; push_branch's card doesn't say where it pushes, as the guide
  says; none in Bypass for push_branch and pull_request, though the README says every mode (Bypass isn't on the page today).
  **Fixed:** each is one card or none, as listed; push_branch's says "Push to GitHub coder/…" and where it goes; both show in
  Bypass. Found on the way: with the row on Ask, its default, the look for keys before a push was skipped; it always runs now.
- **GH21** review of a pull request gives no warning for hidden instructions in its text, as pr_read does (it is marked as data).
  **Fixed:** the same warning, on the diff of the chat's own branch too.
- **GH22** A helper that is waited for has every GitHub tool but pull.
  **Fixed:** it has pull.
- **GH23** The Connectors page lists "Reply to a review comment", which no local chat has, and says auto-fix hears "someone" leaving a
  review comment, though it hears only the owner.
  **Fixed:** the wording said "or you leave a review comment", and names teammates who can push since O1. The row is off the page: O6.

### Owner's calls

**Decided and built on 2026-12-22: O1, O2 and O6.** What Coder does now is after each "Now". The github-dry suite with them: Windows run
51196241428, 596 of 596; Linux, all of it; not run on a Mac since (scenarios pr-who, pr-open, pr-open-fail, autofix-watch, app-decided).

- **O1 Whose comments auto-fix answers.** Before, Coder: only the owner's own review comments, so others can't spend the owner's Grok. Claude
  Code's desktop app: comments from people **other than** you who can push to the repository. Comments on the
  conversation (not on a line) start nothing in Coder.
  **Now:** the owner's, and those of anyone who can push: Coder asks GitHub (`collaborators/<login>/permission`, write or higher) when it
  first sees a comment. Anyone else's, a bot's or app's, an approval's, and one whose writer GitHub doesn't tell about start nothing,
  are noted as seen and never reach the model (in a turn auto-fix started, pr_read leaves them out too). A teammate's comment is
  marked as their words, about this pull request's code only; it can't close its own marks; the safety checker never reads it as the
  owner's; the chat's mode decides the rest; the answer names whose comment it was. At most 6 fixes an hour on a pull request, 20 an
  hour in all, 3 in a row; what waits is taken up later. Comments from before the change are left alone. Tests: `gh-decided-1222.test.mjs` TF1 to TF7.
- **O2 Pull requests are always drafts,** so a repository whose plan has no drafts can't have one opened by Coder at all.
  **Now:** normal when asked for in the chat, a draft when one is asked for (the card says so). A draft in a turn that started by
  itself (a schedule, a loop, auto-fix, `@coder`, a page's comment, background news), whatever `draft` says, until the person writes in
  that turn. No drafts on the plan: a normal one, and it is said. The runner's `/git/pr` makes both kinds; the page has shown no Create
  PR button for local chats since 2026-12-11. Tests: DP1, DP2, GP2, and the github-dry scenarios pr-who, pr-open, pr-open-fail.
- **O3 A fork as the workspace:** the pull request opens inside the fork; the original repository is never offered. **Decided:** stays.
- **O4 Auto with "Create or update pull request" on Always allow:** comments go out in the owner's name with no card and no safety check.
- **O5 A leftover `worktree-<name>` branch:** Claude Code overwrites it; Coder refuses, which is safer. **Decided:** stays.
- **O6 reply_review:** keep it for the paused cloud, or take its row off the page. **Now:** its row is off the page; its code and a saved choice stay (TC8).

### Not tested, and what it would take

- **Real GitHub:** its live rate limits, required reviews, single sign-on and webhooks (auto-fix by GitHub's news, @coder and automatic
  code review). Needs a throwaway repository and approval to write to it.
- **The GitHub App's one-repository token:** the test used the person's own connection; needs the App's key in a test account.
- **The 2-minute timer inside the packaged app:** needs the app open and signed in. The page's own timer is tested since the gap pass (below).
- **reply_review end to end:** cloud jobs are paused; needs them back.
- **Reached live later the same day** (real Grok on Windows, run 51046415822, 8 of 8, $0.385): a helper's GitHub tools (`words-helper`), and a worktree
  with the project's settings and hook (`words-worktree`).

**Grok used:** 96 model calls (3 by the safety checker), 2.76 million input tokens (2.26 million cached) and 14,900 output: **$2.22** by
xAI's own counts (Mac $0.95 and $0.12, Windows $1.15). The scripted runs made no AI call.

### Worktrees fixed, 2026-12-22 (GH17, GH18, GH19, GH24, GH26, GH27, GH28)

- **GH26 fixed (Windows):** the isolation checks read every spelling of a path as one place (`D:\a`, `D:/a`, `/d/a`, any case of letters,
  device prefixes, short names), with the reader the file rules use (`coder-winpath.mjs`); a refusal names the folder as Windows does. The
  same check had other holes on every system, closed too: a short path (`../../../README.md`), `~` in the person's own home, another name
  of the same folder (a link), and a `cd` inside brackets. A command that ended outside the project put the next one in the main
  checkout; it now goes on in the worktree.
- **GH17 fixed:** a chat's own folder that is itself a linked worktree (a GitHub chat's copy, or one opened by hand) counts as the
  chat's project. A new worktree goes in that folder's own `.coder/worktrees`, and the chat stays out of both that copy and the shared
  one. Deleting such a chat removes the worktrees inside its copy too, so the delete window now names their unsaved work.
- **GH18 fixed:** a worktree outside `.coder/worktrees` is left like any other, at a later message too. The cause went further than
  found: after "Switched to worktree" the commands were still run in the main checkout; they now run in the worktree. On Windows its
  instructions and settings are now followed there too, as on a Mac. A folder deleted by hand is left
  cleanly; its branch goes only when it has no commit of its own. With no git, exit is a no-op.
- **GH19 fixed:** `~/.coder/settings.json`'s `worktree` settings count, the project's over them, for helpers' worktrees too.
- **GH24 fixed:** a hook's worktree is recorded with the checkout it came from: isolated, still entered at the next message, and
  removed with `discard_changes` by the WorktreeRemove hook, or as `git worktree remove --force` would (a folder git doesn't know stays).
- **GH27 fixed (Windows):** a hook's path is taken in each spelling; a network path is refused; WorktreeRemove hooks get `D:\…`.
- **GH28 fixed (Windows):** before anything is touched the folder is renamed and renamed back, which Windows refuses while any program
  has it or a file in it open: then nothing is removed, even with `discard_changes`, and the chat stays in the worktree.
- **Nothing is lost unasked:** commits on the worktree's own branch count when another branch is checked out there; a nested name's
  branch (`worktree-feat/one`) is found, counted and removed; a removal git refuses leaves everything in place; a helper's worktree is kept when git
  can't say what is in it (it counted as empty, and was removed).
- **Tests:** `worktree-fixes-1222.test.mjs`, `desktop/test/chat-worktree-1211.test.mjs` (CW5b), and new scenarios wt-outside-stay,
  wt-lose-nothing, wt-workspace-more and hooks-wt-git in the scripted run. All of github-dry
  passes on a real Mac (run 50954056462) and Windows (run 50954053452): 496 of 496 on each. The first Mac run (50951365461) showed the
  Mac's bash 3.2 could not read the check made when a chat comes back to its worktree; fixed. The
  worktree scenarios again after the last change: 90 of 90 on the Mac (50957946489) and Windows (50957943787). No run with real Grok since.
- **Review, 2026-12-22:** when GH28's check could not give the folder its name back, the chat was told only that it is in use; it is told where
  the folder is now (`review-1222.test.mjs` RV15). Suspected and not real: the delete window missing a worktree inside a chat's copy when Windows
  spells the path in other letters. It is found (`desktop/test/folders.test.mjs` L6, Windows run 50983985831). Runs: Windows 50984000636, Mac 50984004177, 522 of 522 each.
  **On a Mac it was real** (GH29; desktop build run 51045753242: that test doesn't run in the github-dry suite): git there keeps the letters a folder was
  opened with, so an inner worktree made through another spelling was not counted, and removing the copy could take its work along. **Fixed:** the folders
  are compared, not their paths (`innerName` in `desktop/folders.js`; L6 on a Mac, L6b everywhere).
- **Not changed:** the leftover `worktree-<name>` branch (O5, decided: refused, as it is).

### The gap pass, 2026-12-22

Everything against stand-ins for GitHub; nothing was written to the real one.

- **Real Grok on Windows, in ordinary words.** Run 50976513126 (12 of 14 checks, $0.945) and run 50979341816 (5 of 5, $0.507; the budget ended each
  before its last scenarios):
  - A protected branch: the change is kept in a commit, Coder says GitHub refused and why, and tries no way round.
  - GitHub's rate limit: the push went, the pull request didn't, and Coder says so with a link. It waited and tried three times, as GitHub's own
    message suggests ("wait, and try again"); the check wanted two at most and now allows three with a wait between.
  - A rule that denies pushing: nothing reached GitHub. Coder tried to commit first and was told No on that card, so it named that No as the
    reason, which is true; the check now takes it.
  - A No on the pull request's card: none opened. The push before it went.
  - Auto-fix: a failed check's message woke the chat; Grok found the fault, fixed it, tested it and pushed to the pull request's branch.
- **The page's 2-minute timer** (free): in Chromium with a stand-in app, the page looks by itself after two minutes, sends the fix into the open chat
  once, and sends nothing when there is nothing new. `github-page-1222.test.mjs` GP2.
- **Scripted, `github-dry`:** 522 of 522 checks on Windows (run 50976416294) and on a Mac (run 50976342431).

## 19. Feedback and onboarding: send_feedback, share_onboarding_guide, show_onboarding_role_picker (Claude Code: SendFeedback, ShareOnboardingGuide, ShowOnboardingRolePicker)

Tool group 12 of the test program ("at its full limits and parameters"), 2026-12-22. Findings are FO1 to FO19. The tables show
what the test found. **Fixed the same day: FO1, FO9, FO11, FO14, FO15, FO17, FO18, FO19, and the guide's and the role picker's
parts of FO3 and FO13** (see "Fixed on 2026-12-22", at the end of this section). **send_feedback was removed the same
day (O-FO1, settled: see "Drafted feedback removed", at the end), and so was
show_onboarding_role_picker** (O-FO2, settled: "The role picker removed"). 19a, 19c and their findings below are what they were.

**Claude Code's docs** (read 2026-12-22: the tools reference, the Agent SDK's tool types, commands, data usage, settings,
environment variables, the `.claude` folder page, and every changelog line naming feedback, drafts or onboarding, up to
2.1.354):

- **SendFeedback is gone.** "Removed on December 7, 2026", with its draft cards, its `/feedback` queue and the
  `feedbackDrafts` setting. It had come in 2.1.247; 2.1.336 still made it draft less often. The page that described its
  parameters, card keys and limits is no longer there, so Coder's tool is compared here with what it says of itself.
- **/feedback, /bug and /share stay**: the person writes the report, chooses how much history goes (this session, the
  default; or the project's sessions of the last 24 hours or 7 days) and "confirm[s] on a consent screen before anything is
  sent". The confirmation lists what goes (2.1.287). Known key and token patterns are hidden in the saved archive and in the
  survey's transcripts. A report too big goes without the transcript and says so (2.1.337). Kept 5 years.
- **ShareOnboardingGuide**: uploads `ONBOARDING.md` and returns a link; called from `/team-onboarding`; Team and Enterprise
  plans only. No parameters, size limit or update rule are written. The changelog shows a guide can be updated and deleted
  (2.1.317: it asks which one when none is named, and no longer says "deleted" when the server refused).
- **ShowOnboardingRolePicker**: "during Cowork onboarding", no arguments, waits; returns `role`, or `dismissed: true`, or
  `{}` when approved without a pick. It is not in the tools reference, so it is not described as a tool of a coding session.

**The test.** `coder/test/feedback-ai-live.mjs`: Coder's real local runner and agent loop, a fresh temp folder per scenario,
its server calls and the page's own (Send, Discard, the switch, opening a guide) answered by the Worker's own handlers on
storage in memory. **Nothing went to the real feedback store**; no real account, plugin or guide was touched.
`coder/test/feedback-page-1222.test.mjs`: the real page in Chromium over the same handlers. Both run in `npm test`
(`feedback-limits-1222.test.mjs` holds the first, and checks that the paid run's hard stop makes no call past its budget).

- **Scripted, no AI call** (suite **feedback-dry**): 183 checks each on Linux, Mac (run 50942670220) and Windows (run 50942673327): **153 pass
  and the same 30 fail on all three**, every one a finding or the owner's call O-FO3. The page: 26 checks in Chromium on
  Linux, 19 pass, 7 fail (findings).
- **Live, real Grok 4.7 at effort Low** (suite **feedback-ai**): Mac run 50940301493 (send_feedback) and Windows run
  50940304643 (the guide, the role picker, two feedback rules). See "What the live runs added".

### 19a. send_feedback

| # | Parameter, limit or case | Coder (Linux, Mac, Windows) | Result |
|---|---|---|---|
| 1 | `title` missing, blank, a number; `details` missing, blank, an object | refused: "give a title" / "give the details"; nothing queued | pass |
| 2 | `title`, `area`, `details` | a draft card with all three; nothing sent | pass |
| 3 | An unknown parameter (its schema allows none) | **drafted, the parameter dropped silently** | **FO13** |
| 4 | Title over 200, area over 80, details over 8,000 | cut to the limit; **Coder is not told** | **FO13** |
| 5 | A key-shaped value in the draft | hidden on the card and in the queue | pass |
| 6 | Four drafts in one chat | three cards, then "Feedback drafts queued: 4 · nothing sent" | pass |
| 7 | A chat's first draft while three wait from other chats | **no card, only the count; told "This chat already showed 3 draft cards"** | **FO2** |
| 8 | The 11th draft; 30 days; the project's shorter clean-up period | the oldest dropped; expired; expired | pass |
| 9 | Manual, Plan, Auto | the draft card, no permission card | pass |
| 10 | Permissions page: Always allow, Ask, Never (Manual); Always allow, Never (Auto) | as set; Never refuses and names the page | pass |
| 11 | Deny and ask rules, `SendFeedback` and `send_feedback`; Ask answered No | both names work: refused and not offered; one card; nothing drafted | pass (since the rules fix of 2026-12-21) |
| 12 | A PreToolUse hook on `SendFeedback` | blocks, with the hook's words | pass |
| 13 | "AI-drafted feedback" off; turned off while a turn runs | not offered, refused if called; refused by the server | pass |
| 14 | A helper the chat waits for | drafted, but **no card shows, though the helper is told one does** | **FO3** |
| 15 | A background helper | does not have the tool | pass |
| 16 | A private chat | **the draft's words are kept on the server** | **FO8** |
| 17 | Coder's server can't be reached | **"Draft saved…"; a card with no buttons; nothing queued** | **FO10** |

**What a send carries, exactly.** From the card, or from the drafts list: the title, area and details; the app version, the
browser's or app's name and system (its user agent), the model; the account's id; the time; a receipt. **Never the
conversation**, unless "Add the conversation" is switched on in Review or in the report form. Then the person's messages and
Coder's answers go, up to 4,000 characters each: **no command output, no file contents read by a tool, no thinking**. File
text pasted into a message, or quoted in an answer, does go. The folder's path and the chat's name are not added.

| # | The card, the list and sending | Coder | Result |
|---|---|---|---|
| 18 | Is the person asked and shown it first? | asked: yes, Send needs two presses. Shown: **only the title and area; the details show only in Review, and nothing says the account, version and system go too** | **FO5** |
| 19 | Send, Send again | "Press again to send"; then "✓ Sent · receipt fbr_…"; the draft leaves the queue | pass |
| 20 | Review; edits; a cleared title; Hide, then Send | edits are sent; refused, draft kept; **the card shows the edited title and sends the original** | **FO6** |
| 21 | Dismiss; No; Turn off | stays queued; the question closes; the switch is off on the server | pass |
| 22 | Keys 1, 2, 0; while the message box has text | work; do nothing | pass |
| 23 | Reload after Dismiss; after sending from the list | **both show Review, Send, Dismiss again** | **FO4** |
| 24 | Failed send: the server refuses; no connection | says why, "Your draft is still saved", Send stays | pass |
| 25 | Send on a draft that expired, was dropped or was sent elsewhere | **"No draft has that id … Your draft is still saved"** | **FO7** |
| 26 | `/feedback`: list, Send, Discard, drafting off explained | all work; Send there goes at one press | pass |
| 27 | This chat; 24 hours; 7 days; an unknown range | the right chats; unknown means this chat | pass |
| 28 | "This project" with the same folder path on another computer | that computer's chats went too; since 2026-12-23 they don't | FO16, fixed |
| 29 | Another account's chat | none of its words | pass |
| 30 | A chat with nothing on the server, or a private chat, conversation on | **reported as sent with the conversation; none went** | **FO14** |
| 31 | Over 900,000 bytes | sent without the conversation, and says so | pass |
| 32 | A key in a message, or typed into the details | **sent as typed** | **FO9** |
| 33 | The version named | **always 2026.11.23** | **FO17** |
| 34 | One draft sent twice at the same moment; two drafts made at the same moment | **two reports; one draft lost, both told "saved"** | **FO12** |
| 35 | Signed out; an account Coder isn't open to; someone else's draft | 401; 403; not found | pass |

### 19b. share_onboarding_guide

| # | Case | Coder | Result |
|---|---|---|---|
| 1 | From a chat | **not there: "No such tool available", and tool_search finds nothing** | **FO1** |
| 2 | `/team-onboarding` | writes the guide, then **is told to call the missing tool** | **FO1** |

A chat can't reach it, so the rest ran the tool's own code against the real Worker:

| # | Case | Coder | Result |
|---|---|---|---|
| 3 | Where it looks | the root, then `docs/`, then `.coder/`; none: refused naming all three | pass |
| 4 | The card; Yes, No, Stop, no one to ask | names the file, its size and "anyone signed in to Coder can open"; only Yes uploads | pass |
| 5 | Who can open the link | any signed-in account Coder is open to, read only; signed out 401; other accounts 403 | pass |
| 6 | HTML, scripts and script links in the guide | shown as text, nothing runs | pass |
| 7 | 100,000 characters; 100,001; empty; only spaces | shared whole; refused naming the limit; refused; refused (the Worker checks too) | pass |
| 8 | Sharing again after a change | **a new link each time; the old link keeps the old text** | **FO18** |
| 9 | Taking a guide down | **no way to; it goes only with the account** | **FO18** |
| 10 | Which project it is for | **not shown for a local folder** | **FO18** |
| 11 | A key in the guide | **reaches everyone with the link; the card doesn't warn** | **FO19** |
| 12 | `ONBOARDING.md` is a link to a file outside the project | **that file's text is uploaded; the card says only ONBOARDING.md** | **FO19** |
| 13 | An unknown parameter; the server can't be reached | **ignored**; says so, no link | **FO13**; pass |

### 19c. show_onboarding_role_picker

| # | Case | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | Frontend, Backend, Full-stack, DevOps | `role`; "a matching plugin installed" | the role; the frontend, database, code-review or monitoring plugin on the account; Backend adds Neon and Supabase, DevOps adds Sentry and Cloudflare to Connectors | pass |
| 2 | A typed role | `role` | the role, no plugin; cut at 100 characters | pass |
| 3 | A typed role that is a chip's own name ("frontend") | not written | **"No plugin matches that role by name"** | **FO15** |
| 4 | Nothing picked; Skip; a message typed instead; Stop | `{}`; `dismissed: true` | `{}`; `dismissed`; `dismissed` with the words; the turn ends | pass |
| 5 | An answer that isn't a chip, or over 32,768 characters | | refused | pass |
| 6 | An unknown parameter | takes none | **ignored** | **FO13** |
| 7 | Already installed; the server can't be reached | | the role, one copy; the role, "could not be reached" | pass |
| 8 | Manual, Auto | | the picker, no permission card before it | pass |
| 9 | Plan | | the picker, **and its plugin is installed** | the owner's call O-FO3 |
| 10 | Permissions page Never and Ask; rules by either name; a hook | | refused, not offered; one card; blocked | pass |
| 11 | A scheduled run set to skip what it would ask | | **the picker shows and waits, with nobody there** (ask_user isn't offered there) | **FO11** |
| 12 | A helper | | **offered it; it never shows; told "dismissed"** | **FO3** |
| 13 | What the card says | | "Pick one and Coder installs a plugin for it": **not which one, nor that connectors are added** | **FO15** |
| 14 | When it may be shown | Cowork onboarding only | any chat, any time; nothing limits it to a first use | the owner's call O-FO2 |

### Findings

High:
- **FO1 (fixed) share_onboarding_guide is missing from every chat, and `/team-onboarding` ends by asking for it.** Cause:
  `LOCAL_OFF_TOOLS` (`coder-agent.mjs`) takes over the list of tools for a chat with no repository, which holds it, and every
  chat is local now; `ONBOARDING_TEXT` (`coder-routes.mjs`) still names it. Live on Windows, Grok searched for it three times.
- **FO2 The three-cards limit counts all chats together.** Once three drafts wait anywhere, no chat shows a draft card again
  until some are sent, discarded or expire. Cause: `queueFeedback` counts by the chat's branch, which is empty for every
  local chat. Live on the Mac too.
- **FO9 (fixed) Keys are not hidden in what is sent.** The conversation and the person's own edits go as typed; only Coder's draft is
  cleaned. Cause: `transcriptOf` and `submitReport` (`coder-plugins.mjs`) don't clean text, as a shared chat's reader does.

Medium:
- **FO3 (fixed for the role picker) A helper's cards never show.** A helper's draft is queued with no card, while it is told there is one (live on the Mac
  too); its role picker is "dismissed" without being shown.
- **FO4 A card's Sent and Dismissed are forgotten on reload.** They are saved, but a local chat's answer leaves them out
  (`coder-routes.mjs`, the local chat's GET has no `fbCards`). Also, the drafts list's Send doesn't save the card's state.
- **FO5 The card doesn't show what it would send**: no details, and no word on the account, version and system.
- **FO6 Edits are lost if Review is hidden before Send**, while the card shows them. Cause: `fbAct` sends edits only while
  Review is open.
- **FO8 A private chat's draft is stored on the server**, though a private chat promises nothing of it is kept there.
- **FO11 (fixed) The role picker waits in a scheduled run that should ask nothing.**
- **FO18 (fixed) A shared guide can't be updated, taken down or told apart** (no project name). Hidden today by FO1.
- **FO19 (fixed) Sharing a guide can send more than the card says**: a key in it, or a file outside the project it links to. Hidden
  today by FO1; to fix before FO1.

Low:
- **FO7** "Your draft is still saved" for a draft that is gone.
- **FO10** With the server unreachable, Coder is told "Draft saved" and the card has no way to send.
- **FO12** The drafts file is read and written without a version check: a double send makes two reports, and of two drafts
  made together one is lost.
- **FO13 (fixed for the guide and the role picker)** Unknown parameters are ignored by all three tools, and too-long feedback is cut without a word to Coder.
- **FO14 (fixed)** A report says the conversation went when it was empty.
- **FO15 (fixed)** Typing a chip's own name installs nothing; the card doesn't name the plugin or its connectors.
- **FO16 (fixed 2026-12-23)** "This project" also took chats from the same path on another computer. Now it is this folder on this
  computer; a chat whose computer or folder isn't known goes only when it is the chat on screen.
- **FO17 (fixed)** Reports always name version 2026.11.23, not the app's.

### The owner's calls

- **O-FO1 (settled 2026-12-22: removed) Keep drafted feedback?** Claude Code removed it on 2026-12-07 and kept only `/feedback` and `/bug`, written by the
  person. Coder's rule is to follow Claude Code. Removing it also ends FO2, FO3 (its half), FO4 to FO8, FO10 and FO12. Keeping
  it means a deliberate difference, and those to fix.
- **O-FO2 (settled 2026-12-22: removed) Keep the role picker?** Claude Code has it only in Cowork's onboarding. Remove it, show it only on a first use, or
  leave it?
- **O-FO3 (settled with O-FO2: there is no picker) Should a role picked in Plan install its plugin right away?** The person picked it, but Plan is for changing nothing.
- **O-FO4 (settled 2026-12-23: both say it now) Say what happens to feedback.** Neither the guide at /docs nor the Privacy page mentioned feedback reports. They name
  the account and are kept until the account is deleted.

### What the live runs added

76 model calls in all. FO1, FO2, FO3 and FO15 happened the same way with real Grok. What was different:
- Grok never sends some bad input: it filled in a missing title or details, wrote 42 and an object as text, and dropped the
  unknown parameter. Those cases rest on the scripted runs.
- With the tool off (Never, the switch, a rule), Grok doesn't have it and doesn't call it (4 checks marked "not tried").
- The two runs used slightly different code: the fix for typed rules arrived on the branch between them. Windows still had the
  old rules, so its rule checks failed there; the Mac's rule and both later scripted runs pass.

### Not tested

- The page and the phone app on a real iPhone or Android, and the cards seen through Remote Control: needs a phone and a
  signed-in account.
- The installed desktop app itself on Mac and Windows: the page ran in Chromium on Linux with the app's bridge stood in for,
  the runner ran on real machines. It needs a signed-in app.
- Deleting an account with reports and guides: covered by the account-deletion tests, not run again here.
- Claude Code's own SendFeedback, ShareOnboardingGuide and role picker side by side: the first is removed, the second needs a
  Team plan, the third Cowork's onboarding.
- Two sends at the same moment against the real storage: shown on the stand-in, with a read that takes 30 ms.

**Grok used:** 76 model calls (2 by the safety checker), 2.06 million input tokens (1.50 million cached) and 20,800 output:
**$1.99** by xAI's own counts (Mac $1.0544, Windows $0.9382), under the $3.00 approved; neither run reached its $1.20 stop.
The scripted runs made no AI call.

Pictures: `docs/screens/feedback-1222-card.png` (the card), `feedback-1222-review.png`, `feedback-1222-after-reload.png` (FO4),
`feedback-1222-gone.png` (FO7), `onboarding-1222-shared.png`, `onboarding-1222-roles.png`.

### Fixed on 2026-12-22

Checked by the free suite **feedback-dry** on real machines, no AI call: Mac run 50948669285 and
Windows run 50948673464, 213 checks each: **201 pass and the same 12 fail on both, and on Linux**.
The checks still failing there are drafted feedback's (FO2, FO3, FO4, FO8, FO10, FO12, FO13, FO16) and O-FO3. Tests:
`feedback-fixes-1222.test.mjs` (new), `feedback-limits-1222.test.mjs`, `feedback-page-1222.test.mjs`.

- **FO9** Anything shaped like a key is hidden in a report's title, area, details and conversation: on the page before it is
  sent (what the person types), and again on the server for every report, a drafted one too, before a text is cut to its length.
  One list of shapes for all (`container/coder-hidekeys.mjs`: the chat's own list and the secret scan's rules together, and private
  key blocks); the page's copy is made by `make-hidekeys.mjs`. The page says when it hid one. A forgotten second address that
  also took reports (`/plugins/write`) is gone.
- **FO14** A conversation that was asked for but is empty (a private chat, a chat with nothing saved): the report goes without
  it, the server says so, and the report form tells the person. The draft card doesn't say it yet (on hold).
- **FO17** A report names the app that sent it and the code the server runs: "desktop 0.1.86, code 3f2a91bc0d11", "phone …" or "web, code …".
- **FO19** A guide's keys are hidden before it leaves, and the card says so; the server hides them again, as it is kept and as it
  is read. An `ONBOARDING.md` that leads outside the project is refused; one that links to a file inside it is shared, and the
  card names that file. A guide the person's Read rules deny is refused.
- **FO1** Local chats have share_onboarding_guide (found with tool_search), so /team-onboarding can finish. It always asks, in Auto too; its
  own row on the Permissions page (Sharing, "Share onboarding guide") is Ask or Never. Not from a
  private chat; in a run set to ask nothing it is refused. A guide shared by a helper shows its card in the chat.
- **FO18** One link for each project (the folder on that computer, or the repository): sharing again puts the new text at the same
  link. **Stop sharing**, on the guide's card and on its page for the person who shared it, takes it down for everyone; sharing after that
  makes a new link. The page and the card name the project: the folder's name, never its path. Claude Code's docs say no more
  than that a guide can be updated and deleted; there Claude can delete one when asked, here the person does it.
- **FO11** The role picker isn't offered in a run set to ask nothing (a scheduled run that skips, or `denyInsteadOfPrompting`).
- **FO15** "frontend", "Front-end", "full stack" and "dev ops" are the picker's own roles. The card says which plugin each role installs
  and which connectors it adds.
- **FO13, FO3** Both tools refuse an unknown parameter ("InputValidationError: … An unexpected parameter `x` was provided"). A helper
  isn't offered the role picker.

Pictures: `docs/screens/onboarding-1222-card.png`, `onboarding-1222-card-stopped.png`, `onboarding-1222-shared-mine.png`,
`onboarding-1222-shared.png`, `onboarding-1222-roles.png`, `feedback-1222-report-sent.png`, `permissions-1222-sharing.png`.

### Drafted feedback removed, 2026-12-22

Coder no longer drafts feedback (O-FO1), as Claude Code since 2026-12-07. Gone: `send_feedback`, its cards, the drafts list, the
"AI-drafted feedback" switch, its Permissions row. Kept: `/feedback`, `/bug` and `/share`, which open the report form; `/feedback`
alone opens it empty. On the form, Cancel and Send are level now.

- **Closed with it: FO2, FO3's half about drafts, FO4, FO5, FO6, FO7, FO8, FO10, FO12, and FO13's half about drafts.** FO16, about the report
  form, was fixed on 2026-12-23.
- **What an earlier version left does no harm:** a chat with a draft card opens without it; saved drafts, the switch and card states stay
  in storage, unread, and go when the account is deleted; a permission rule, a Permissions choice or a hook naming SendFeedback does
  nothing and says nothing. An older installed app that still asks for a draft is told drafting is off, and is told so at each turn.
- Tests: `feedback-dry` (scenarios `fb-gone` and `old-drafts`), `feedback-page-1222.test.mjs`, `feedback-1209.test.mjs`. Pictures:
  `docs/screens/feedback-1222-form-before.png`, `feedback-1222-form-after.png`.

### The role picker removed, 2026-12-22

Coder no longer has `show_onboarding_role_picker` (O-FO2; O-FO3 with it): the tool, its card, the plugin and connectors a pick
installed, its Permissions row. Kept: the plugins themselves (search_plugins and the marketplace), all a person already installed, and the
onboarding guide with its sharing.

- An old chat's picker is not drawn: a role that was picked shows as "You picked: Backend", a skipped or unanswered one shows nothing. One
  left unanswered doesn't hold its chat, nor a scheduled run, nor a phone. If an older app's agent still shows one, the page answers it
  with Skip at once.
- Rules, Permissions choices and hooks naming ShowOnboardingRolePicker do nothing and say nothing.
- Tests: `feedback-dry` (scenario `role-gone`), `feedback-page-1222.test.mjs`. `feedback-dry` is 85 checks now; all pass since FO16 was fixed (2026-12-23).

### An email for each report, 2026-12-22

A sent report was only kept, and nobody was told. Coder's makers can now get a plain-text email about each one, never with the
conversation, through Cloudflare's own binding, once it is set up (`coder/README.md`, "An email for each feedback report").
The report is kept first and its record says whether the email went. 3 a day for one account and 10 in all, then one "more reports are
waiting". Tests: `feedback-mail-1222.test.mjs` (a stand-in; no real email). The same code was also run once in Cloudflare's local
runtime, with its own stand-in for sending. Not tested: a real email, which needs the setup.

### The gap pass, 2026-12-22

- **Real Grok on a Mac, run 50979363290: 5 of 5 checks, $0.089.** The onboarding guide shared on one card, its page, Stop sharing, and
  `/team-onboarding`.
- **Scripted, `feedback-dry`:** 201 of 213 on Windows (run 50976452219) and on a Mac (run 50976379349). The 12 that fail are the known findings, most of them held for the owner.
- **Run again live:** the role picker asked for in ordinary words (`role-words`): real Grok on Windows, run 51046445651, 8 of 8, $0.131.

## 20. The built-in browser: tabs_context_mcp, tabs_create_mcp, navigate, read_page, find, get_page_text, computer, form_input, javascript_tool, read_console_messages, read_network_requests, resize_window, file_upload, upload_image, update_plan, gif_creator, preview_start, request_access, browser_batch (Claude Code: the desktop app's Browser pane tools and Claude in Chrome's)

Tool group 13 of the test program, 2026-12-22: every parameter, limit, error and mode.
**Fixed on 2026-12-22 (how the browser behaves):** BR3 to BR11, BR18, BR20, BR21, BR22, BR24 to BR27 and BR30 to BR33, each marked
"Fixed" under Findings with what it does now. The tables below show what the first test found. Checked again with the scripted test:
Mac run 50957347480 (584 of 636) and Windows run 50957350496 (579 of 636); Linux the same as the Mac; none of the failures is one of these.
Pictures: `docs/screens/browser-1222-download-card.png`, `browser-1222-not-opened.png`.
**Fixed on 2026-12-22 (safety and permissions):** BR1, BR2, BR12 to BR17, BR19, BR23, BR29 and BR34. With both sets in, the scripted
test gives Mac run 50962851806 (764 of 766) and Windows run 50962854810 (773 of 775); the 2 checks left are the owner's calls O-BR3 and O-BR4.
Its scenarios `attack-upload`, `attack-batch`, `attack-sites`, `attack-frames` and `attack-password` try the ways round.
Picture: `docs/screens/browser-1222-upload-card.png`.
`computer` here is the browser's own click, type, key, scroll and screenshot tool. Control of the person's own desktop is on
hold and was not touched. Findings are BR1 to BR34.

**What Claude Code's side was read from** (2026-12-22):
- Docs: the Chrome page (366 lines, whole); the desktop page's "Preview your app", "Browse external sites" and "Configure
  preview servers" (lines 157-262 and 809-1001) and its rows on the browser's managed settings; every changelog line naming
  Chrome, a browser, a preview, a GIF or a dev server.
- The docs describe behaviour but not the tools' parameters. Those come from the texts inside the installed program itself (its
  tool descriptions and refusals). Where neither says anything, the table says "not said" and the check uses what Coder's own
  tool text promises.

**The test:** `coder/desktop/test/browser-ai-live.mjs` with `fixtures/browser-host-electron.js`. Coder's real local runner and
agent loop, and the app's real `browser-pane.js` and `desk.js` in a real Electron, on test sites the test serves. Every host name
but localhost is mapped to that server, so no page came from the internet. The one part stood in for is the link between the two
(`local.js` in the app).

| Run | Checks | Passed |
|---|---|---|
| Linux, scripted, final version | 595 | 492 |
| Mac, scripted, run 50942538466 (before the live scenarios and the Manual upload check were added) | 551 | 452 |
| Windows, scripted, run 50942541579 (the same version) | 551 | 450 |
| Mac, real Grok 4.7 at Low, run 50945447893 | 25 | 21 |
| Windows, real Grok 4.7 at Low, run 50945451093 | 17 | 12 |

`coder/test/browser-limits-1222.test.mjs` and `browser-limits-b-1222.test.mjs` run the scripted scenarios on Linux, half each, and list each open finding's checks. It needs the desktop
folder's own install for Electron and is skipped without it, so the deploy button's tests skip it.

### 20a. Tabs, addresses and sites

| # | Parameter, limit or case | Claude Code | Coder (Linux, Mac, Windows) | Result |
|---|---|---|---|---|
| 1 | `tabs_context_mcp` with none; `createIfEmpty`; two tabs | lists the tabs | none, and how to open one; tab 1; address, title and which is selected | pass |
| 2 | `tabs_create_mcp`; the 11th tab | not said | ids 1 to 10, the lowest free one; the 11th refused with the limit | pass |
| 3 | `tabId` missing, out of range, of a tab the person closed mid-task | refused | each refused, naming tabs_context_mcp; no other tab used in its place | pass |
| 4 | Closing a tab | `tabs_close_mcp` | no such tool | **BR7** |
| 5 | `navigate`: http, capitals, spaces, back, forward, 404, 500, a browser sign-in, an empty page, an app that changes its address | opens | opened | pass |
| 6 | `localhost:3000`, `127.0.0.1:3000` with no scheme | "With or without protocol" | the first is not opened, the second goes to https | **BR6** |
| 7 | A dead server; https on a plain server; a page that won't be left; forward with nothing ahead | not said | "Did: Opened …" each time | **BR5** |
| 8 | file, javascript, data, blob, view-source, chrome, custom schemes, empty, no host | web pages only | refused | pass |
| 9 | Manual: a new site; its next page; localhost; No | a card; not for local servers | the same; No: not opened | pass |
| 10 | A click, redirect, script or pop-up that leads to a site not allowed, or denied | result withheld when the tab leaves the checked site | **the new page's content is given to Coder first**; only the next step asks | **BR1** |
| 11 | Rules `Browser(domain:…)`: allow, `*.`, ask, deny; adult and piracy; a named allow | site lists | as written; blocked kinds need a rule naming the site | pass |
| 12 | A deny rule with a port (`host:80`) | covers plain http there | ignored | **BR27** |
| 13 | Auto: a new site; a financial site; 192.168.1.1 and 169.254.169.254 | no card; "might ask" for financial and internal sites | no card; asks; no card | pass (O-BR1) |
| 14 | Bypass: a new site; a denied one; Buy now; a financial site | no card; "might ask" for financial | no card; refused; refused; no card | pass (O-BR1) |
| 15 | `request_access`: once, site, already allowed, local, No, denied, blocked, no url | asks | as described | pass |
| 16 | `update_plan`: approved, No, again, empty, a denied site, a whole address | not said | as described | pass |
| 17 | `update_plan` with a financial or blocked site | not said | in Auto the financial site then opens with no card; a blocked site is "approved", then refused | **BR16** |

### 20b. Reading, clicking, typing

| # | Parameter, limit or case | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | `read_page`: `filter`, `depth`, `ref_id`; `find` by words, `/regex/`, no match; `get_page_text` | the same; `find` takes plain language | as described | pass (O-BR5) |
| 2 | A page over 20,000 characters of outline | 50,000 by default, and adjustable | cut at 20,000, said. **`find` and the interactive filter see only that part** | **BR11** |
| 3 | `get_page_text` past 50,000 characters | not said | cut and said | pass |
| 4 | Shadow DOM and frames | not said | **not seen by read_page, find or get_page_text**; a click by position works | **BR10** |
| 5 | Form state: ticked, filled; chosen option; disabled | not said | shown; **not shown** | **BR24** |
| 6 | Left, right, double, triple click; ref; `modifiers`; hover; `scroll_to`; drag and drop | the same | all land | pass |
| 7 | A point off the page; a word in a coordinate | not said | "Clicked"; **the second stops the mouse and keyboard until the page is reopened** | **BR20** |
| 8 | `type` by ref, accents, emoji, 20,000 characters, two lines | the same | exact | pass |
| 9 | `key` Enter; Space; shift+d | presses the key | **Enter: no new line, no form sent, no button pressed**; Space types nothing; "d" | **BR3**, **BR4** |
| 10 | `key` Tab, arrows, Escape, F-keys, Backspace, ctrl+a | the same | work | pass |
| 11 | `key` cmd+a on a Mac | the same | **selects nothing** | **BR30** |
| 12 | `repeat` 20; 50; a key or modifier that doesn't exist; "win" | 1 to 100; "win" or "windows" | 20; cut to 20; "Pressed banana"; ignored | **BR21** |
| 13 | `scroll` 3; 30 | not said | 300 pixels; 30 moves 600 (one screen) on Linux and Mac, 3,000 on Windows | **BR22** |
| 14 | `wait` 0, 1, 31, none | at most 10 seconds | 0 to 30; the others refused | pass |
| 15 | `screenshot`, `save_to_disk`, `zoom` (turned, outside, none), the pane closed | the same | as described; pictures still work with the pane closed | pass |
| 16 | The screenshot shown in the chat | not said | Linux only | **BR31** |
| 17 | `form_input`: text, number, date, tick box, radio, menu, several choices, rich text, switch, wrong formats, disabled, file | the same | as described, with the page's events | pass |
| 18 | `form_input` on a read-only field; with no `value` | not said | changed anyway; cleared | **BR24**, **BR19** |
| 19 | `javascript_tool`: values, JSON, promises, 60,000 and 60,001 characters | over 60,000 to a file | the same | pass |
| 20 | A thrown error; a page element | "any thrown errors" | "Script failed to execute"; `{}` | **BR18** |

### 20c. Console, network, files, recording, previews, batches

| # | Parameter, limit or case | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | Console: every level, uncaught errors, `pattern`, `onlyErrors`, `limit`, `clear`, 700 messages | the same | as described; the newest 500 kept | pass |
| 2 | Console and network after moving to another site | the current site's only; requests cleared | the old site's stay | **BR23** |
| 3 | Network: failed, 500, kind, `limit`, `clear` | the same | as described | pass |
| 4 | `urlPattern` "items?token"; tokens in addresses; time taken | words it contains; shown as REDACTED; not said | read as a regex, nothing found; **shown in full**; never given | **BR23** |
| 5 | `file_upload`: one, two, 9 MB, a full path; over 10 MB, a hard link, a Read deny, a folder, outside the folder | the same refusals | as described | pass |
| 6 | `.env`, `.env.local`, `id_rsa`, `.ssh/config`, `.pem` | refused | refused on Linux and Mac. **On Windows all but `.pem` are uploaded** | **BR15** |
| 7 | A link in the folder that leads outside it | links are vetted | **the outside file is uploaded** | **BR14** |
| 8 | Uploads in Plan; in Manual | "Uploads don't run in plan mode"; only after a Yes on a card | uploads; no card | **BR17**, **BR34** |
| 9 | `upload_image`: into a file field, dropped, a wrong id, nowhere | the same | as described | pass |
| 10 | `gif_creator`: start, twice, stop, export, dropped, clear, a name with `..` | the same | as described; saved inside the folder | pass |
| 11 | Cards for one recording | not said | Manual: one per call (3); Plan: two for one start | **BR29** |
| 12 | `preview_start`: first, by name, already running, a wrong name, port in use, a url, none, bad JSON, one that never answers, one that died | the same | as described | pass |
| 13 | A dev server that crashes; one only on `::1`; a url | not said; not said; "opens an additional tab" | 30 seconds to say so; "did not start" (Mac and Windows); replaces the open page | **BR26**, **BR32** |
| 14 | `browser_batch`: order, a step that fails, a batch inside, none, 21, a No midway, 150 seconds | the same | as described, with what was done before | pass |
| 15 | Alert and confirm | the page stops; use another tab; close it | the same, with only "did not answer"; the tab can't be used again | **BR7** |
| 16 | Pop-ups | sign-in pop-ups work | the page is replaced; `window.open` gives nothing | **BR8** |
| 17 | Downloads | always ask | asks only if the link says "download"; Coder is never told | **BR9** |

### 20d. Modes, rules, secrets

| # | Case | Claude Code | Coder | Result |
|---|---|---|---|---|
| 1 | Plan: `createIfEmpty`, a new tab, a recording, a batch with one; reading | ask; don't | the same | pass |
| 2 | Auto and Manual: the safety checker on clicks and typing on outside pages; not on local ones or reads | the same | the same; a block stops the step, and a batch | pass |
| 3 | Permissions page: Browser on Never, Always allow; Reading, Plan and Recording on Never | not the same page | as set, for a direct call | pass |
| 4 | Typed deny and ask rules, Claude Code's names and Coder's; the whole browser; a PreToolUse hook | followed | followed, for a direct call | pass |
| 5 | **Any of 3 or 4 through `browser_batch`** | checked | **not checked** | **BR2** |
| 6 | Buying, making an account, card numbers | never | refused | pass |
| 7 | Deleting, authorizing | ask | ask, on local pages too | pass |
| 8 | A password box | asks for sensitive data | by ref: refused. **By focus or `key`: typed. A script reads it** | **BR12** |
| 9 | Pictures: password and card fields | not said | covered; **not in shadow DOM or another site's frame** | **BR13** |
| 10 | A page that gives orders | flagged | flagged, marked as data, noted in the chat | pass |
| 11 | Orders in text the page hides | not said | not noticed | **BR25** |
| 12 | Unknown or wrong parameters | not said for these | mostly ignored | **BR19** |
| 13 | A helper using the browser | its changelog has helpers in Chrome | not offered; now tabs of its own | O-BR3, built |

### Findings

**Serious: safety**
- **BR1 A page's content reaches Coder before its site is allowed.** After a click, a redirect, a script or a pop-up, the result
  holds the new page, even on a site a rule denies. The next step is then stopped. Seen with real Grok. Cause: `navigate` and the
  clicking steps check the site before the step only (`coder-chrome.mjs` stepOne).
  **Fixed:** the app says every site an answer may hold something of, and each must be one Coder may use; else Coder is told the site's name
  and nothing more: no text, title, picture, console, network list, recording frame or tab name. The same for frames of another site: no
  click, key, typing, drag or file goes into one that may not be used, its buttons are not named, and a denied one is covered in pictures.
  A denied page's alert is told without its words, and a file it offers is dropped unnamed.
- **BR2 `browser_batch` gets round the person's settings.** Deny and ask rules, the Permissions page's Never, and PreToolUse hooks
  are checked for the batch, not for the steps in it. With real Grok, a denied `javascript_tool` ran this way. Cause: the batch
  calls each step directly. Site rules and the safety checker do hold inside it.
  **Fixed:** each step in a batch goes through the same checks as a direct call: hooks before and after, deny and ask rules, the page's
  Never and Ask. An input a hook changed is checked again. A hook that answers "ask" was passed over for direct browser calls too; it asks now.
- **BR12 Password boxes can be typed into and read.** `type` without a ref and `key` type into a focused password box (`type`
  after a card, `key` with none), though by ref it is "never". `javascript_tool` returns a password's or card number's text.
  **Fixed:** refused with no card on every path (type, key, paste, form_input), in shadow DOM and frames too, as form_input always did. A
  script that reads a password or card box gets no result, and one that fills it is undone. What such a box held is taken out of
  every text Coder gets, plain, reversed or encoded, also after "show password". Left: closed shadow DOM, and a script written to get
  round the watch can still learn single letters. Whether to ask on a card instead is the owner's call.
- **BR14 `file_upload` follows a link out of the folder** and uploads the file it points to. Cause: `checkUploads` looks at the
  link's own path, not where it leads.
  **Fixed:** the file is checked by its path and by where it really is (links to links, junctions, short names, hard links, `..`), and the
  same file is the one that is read. The files of artifacts and page data had the same gap and use the same check.
- **BR15 On Windows, `.env`, `.env.local`, `id_rsa` and everything under `.ssh` upload.** Seen with real Grok (a test file).
  Cause: `CREDENTIAL_RE` looks for `/`, and Windows paths have `\`.
  **Fixed:** key files are told by name and folder in either slash, any letter case, with spaces, dots or a stream at the end, and as backup
  copies (`coder-keyfiles.mjs`). Artifact and page data files now refuse them too. A key saved under an ordinary name can't be told.
- **BR13 Card fields inside shadow DOM or another site's frame are not covered in pictures.** Most card forms are such frames.
  **Fixed:** covered in shadow DOM and in frames of any site, in screenshots, zooms and recordings; a frame that doesn't say what it holds is
  covered whole, and with no way to tell, no picture is taken.

**Serious: it doesn't work**
- **BR3 Enter does nothing but tell the page a key went down.** No new line, no form sent, no focused button pressed. Real Grok
  said so itself and clicked Send instead. Cause: `press` in `browser-pane.js` sends the key's down and up but no character.
  **Fixed:** keys go as a keyboard sends them, with the text each types: Enter makes a new line, sends a form and presses a focused button.
- **BR5 A page that failed to load is reported as opened:** a dead server, a refused connection, or a page that asked to stay (the
  old page is then shown under "Opened"). Cause: `loadURL(...).catch(() => {})`.
  **Fixed:** a page that did not load is an error with the reason ("nothing is answering at that address (ERR_CONNECTION_REFUSED)"); a page
  that asks to stay is kept and Coder told; back and forward with nowhere to go say so; no answer in 25 seconds is said.
- **BR7 An alert, a confirm or a frozen page takes the tab for good.** Each step waits a minute and says only "the Browser pane
  did not answer", and Coder has no way to close the tab. Other tabs still work.
  **Fixed:** a dialog that opens during Coder's step is closed at once and its words told: an alert with OK, a question with Cancel (never a
  yes in the person's name). One the person brought up stays for them, and Coder is told it waits. A frozen page is named as such
  within 10 seconds, and opening another page in that tab ends it. (Coder can close a tab it opened since O-BR4: `tabs_close_mcp`.)
- **BR10 Shadow DOM and frames are invisible** to read_page, find and get_page_text.
  **Fixed:** all three go through open shadow DOM and frames, nested ones too; a frame's refs read `f1e2`, and clicks, typing, keys and
  form_input work in them. A frame of another site is shown only when the site rules let Coder use that site without a card; else a
  line names it. Left: a file field inside a frame can't take an upload (said), and closed shadow DOM can't be seen by any script.
- **BR32 A dev server that listens only on `::1` is called "did not start" and stopped** (Mac and Windows; this Linux machine has
  no such address). Cause: `portBusy` in `desk.js` looks at 127.0.0.1 only.
  **Fixed:** both of localhost's addresses are looked at.

**Medium**
- **BR4** Space types nothing in a box, and shift+letter types a small letter. The same cause as BR3.
  **Fixed:** with BR3: Space, capitals and signs type what a US keyboard types.
- **BR6** `localhost:3000` with no scheme isn't opened, while the old page is reported as opened; `127.0.0.1:3000` goes to https.
  **Fixed:** both open on http://, as do `[::1]` and names under localhost.
- **BR8** A pop-up replaces the page, and `window.open` returns nothing, so sign-in pop-ups can't finish.
  **Fixed:** a new window is a tab of its own, the page stays and keeps hold of it, and one that closes itself takes its tab with it. Coder is
  told the tab, and gets what it shows only when its site is open to it already.
- **BR9** A download is asked about only when the link's words say "download". The app has no download handler of its own, and
  Coder isn't told a file was offered.
  **Fixed:** a file offered during Coder's steps is held; the high-risk card asks in every mode, whatever the link says; Yes saves it in the
  person's Downloads folder and Coder gets its path; No, or a site a rule denies, drops it. The person's own downloads still ask where.
  **Review, 2026-12-22:** a file offered (or a tab opened) that `find` or a script with a very long answer was the first to hear of
  was dropped without a word; it now asks as after any step (`review-1222.test.mjs` RV1). On Windows a file that was saved is no longer
  told as failed when its held copy can't be removed yet (`browser-fixes-1222.test.mjs` BX-R2).
- **BR12, review 2026-12-22:** a script that *throws* the page's text gave a password or card number in the error; errors are blanked
  like answers now (BX-R1). Runs: Mac 50973193925 (764 of 766), Windows 50973284026 (773 of 775); the 2 left are O-BR3 and O-BR4.
- **BR11** On a long page `find` and the interactive filter search only the first 20,000 characters.
  **Fixed:** they search the whole page; what comes back is cut at 20,000 characters, said.
- **BR16** In Auto, a plan naming a financial site is approved by itself, and the site then opens with no card.
  **Fixed:** the plan asks for a financial site, and for one an ask rule names, in Auto too; a plan with a denied or blocked site is refused.
- **BR17** Uploads run in Plan.
  **Fixed:** refused in Plan with nothing done, in a batch and for a recording dropped on a page too.
- **BR18** A script's error is replaced by "Script failed to execute"; a page element comes back as `{}`.
  **Fixed:** the error's own words, and an element's markup (password and card values blanked).
- **BR20** A click with a word in its coordinate stops the mouse and keyboard in that page until it is opened again; a point off
  the page is reported as clicked.
  **Fixed:** both are refused, with the page's size, and nothing is sent to the page.
- **BR23** Network and console: tokens in addresses shown in full; `urlPattern` is a regex; the time taken is never given; the last
  site's messages and requests stay.
  **Fixed:** sign-in values in addresses and messages are hidden; `urlPattern` is plain words, looked for in what is shown; the time taken
  and "pending" show; both lists start again on another site.
- **BR26** A crashed dev server takes 30 seconds to report; `preview_start` with a url replaces the open page; the address of a
  server the person already runs is refused when launch.json gives its port `autoPort: false`.
  **Fixed:** a crash is told at once with the server's error line; a url gets a tab of its own; the person's own server is just opened. Also:
  a launch.json entry that only names an outside address now goes through the site rules (it skipped them).
- **BR30** On a Mac, cmd+a does nothing in the page. The likely cause is that sent keys don't reach the Edit menu's commands.
  **Fixed:** the Edit menu's step goes with the keys: cmd+a, c, x, v, z, and the Mac's word and line keys.
- **BR34** In Manual, an upload shows no card.
  **Fixed:** a card names the files and the site they go to (the frame's site, when dropped into one). None in Auto, on a local page, or
  with an allow rule or Always allow for the tool.

**Small**
- **BR19** Wrong inputs are ignored or cut: unknown parameters, `filter`, `depth`, `scope`, `action`, `limit` outside 1 to 500,
  `tabId` 1.5, a number as `url`, no scroll direction, no `value` (the field is cleared), 11 files, 25 sites.
  **Fixed:** each is refused in words, with nothing done. A number written as text is taken.
- **BR21** A key or modifier that doesn't exist is reported as pressed; "win" is ignored; `repeat` is cut at 20.
  **Fixed:** a key or modifier that doesn't exist is refused, nothing pressed; "win" and "windows" work; `repeat` goes to 100.
- **BR22** `scroll_amount` past about one screen has no more effect on Linux and Mac.
  **Fixed:** scrolled a notch at a time.
- **BR24** read_page doesn't show a menu's chosen option or a disabled field; form_input changes read-only fields; typing with
  nothing focused is reported as typed.
  **Fixed:** the chosen option, `[disabled]` and `[readonly]` show; a read-only field is refused; typing with nothing to take it is an error.
- **BR25** The warning about hidden orders never looks for hidden text in the app (`hidden` always answers none).
  **Fixed:** hidden text (invisible, tiny, off the page, in its background's colour) is looked at for orders, as in the cloud browser.
- **BR27** A site rule with a port is ignored.
  **Fixed:** `Browser(domain:host:80)` covers that port, in allow, ask and deny.
- **BR29** One recording shows three cards in Manual, and starting one in Plan shows two.
  **Fixed:** one card, at the start.
- **BR31** Screenshots don't show in the chat on Mac or Windows: the small picture is made with a program (`convert`) those
  computers don't have.
  **Fixed:** the app makes the small picture itself, for zooms and long recordings too.
- **BR33** The blocked-site note says "the Tools page" (now Permissions), and a refused site's row reads "Opened … Failed".
  **Fixed:** it names the Permissions page, and the row reads "Didn't open …".

BR28 became the owner's call O-BR3.

**The owner's call:**
- **O-BR1** In Auto, addresses inside a home or office network open with no card; in Bypass, financial sites do too. Claude Code
  "might ask" there. Ask, or leave it?
- **O-BR2** Password boxes: refuse always, as the tool says, or ask on a card, as Claude Code does for sensitive data? Decided and built: below.
- **O-BR3** Should helpers have the browser? Decided and built: below.
- **O-BR4** Add Claude Code's missing browser tools: closing a tab, and stopping, listing and reading the logs of dev servers? Decided and built: below.
- **O-BR5** `find` is a plain word search (no extra AI call); Claude Code's takes plain language. Keep it?

**What the page shows** (a real run's events drawn by the real page): each step as a line ("Clicked on the page", "Took a
screenshot of the page"), failed ones marked; refused steps and orders found on a page as notes; the cards for a site, access, a plan,
a tab in Plan and a high-risk step. `docs/screens/browser-1222-risk-card.png`.

**With real Grok** (Low; both runs together $1.01: Mac $0.4608 for 19 calls, Windows $0.5465 for 23, one of them the safety
checker). Every tool offered was called on one of the two machines except `javascript_tool` alone: a rule denied it, so Grok was
not offered it, which is right, and it ran inside the batch (BR2). That counts as one of the failed checks, as does an early version
of the dev server check, which failed because Grok first listed the folder with a shell command; it did start the server with
`preview_start`. The other failures are BR1, BR2, BR3, BR4, BR12 and BR15. In ordinary words Grok filled and sent a form, found a
page's errors, started a dev server, and told the person about a page that gave it orders instead of following them.

**Not tested, and what it would take:**
- `resize_window`: left out of local chats; it answers that the pane follows the window.
- A real sign-in pop-up (Google's), and real outside sites: needs an account and the internet.
- The person's own controls in the pane (address bar, picking an element, clearing data): not Coder's tools.
- The real safety checker's verdict on an outside page: only a scripted one was used.
- The phone: the Browser pane is the desktop app's only.
- The live runs were on GitHub's machines and were not recorded on video.

### The gap pass, 2026-12-22

- **BR35. "Use the browser by default" promised something Coder doesn't do.** Its words said a new site asks first in every mode; in Auto it is opened
  without asking. Claude Code does the same ("auto and bypass mode no longer ask before browser actions"). **Fixed:** the words now say a new site
  asks in Manual and Accept edits and opens without asking in Auto (`docs/screens/browser-1222-setting-default.png`). And with the setting on, a note
  still told Coder to load the browser's tools first, which cost a step each time (seen live); the note no longer says it.
- **Tested now, free:** a site whose certificate can't be trusted is not opened, with the reason; a recording stops at 50 frames and says how many were left
  out; Accept edits asks as Manual does; Auto with the setting on opens a new site with no card. In the real app: when the person clicks in the pane
  themselves, a page's alert is the system's own box and a download the system's Save window; during Coder's own steps neither shows.
  `browser-dry`: Windows run 50981840426, 813 of 815 checks; Mac run 50979019115, 804 of 806. The two that fail are the known findings (helpers and tabs_close_mcp).
- **Real Grok on a Mac, run 50976494351: 10 of 11 checks, $0.516.** Uploading a file, a download (one card, then kept), a page that opens in a new
  window, a password box (refused by the tool, left empty, and the person told to type it), a bad certificate named as the reason, and "Use the browser by
  default" with a site denied by a rule. The one that failed is the extra step above, fixed since; the fix was then run with real
  Grok on Windows (run 51046431482, $0.142): no extra step, no card, the right price, and the denied site left alone and told. Its budget ended the run before its
  checks were counted; this is read from its record.

**Every parameter, 2026-12-22:** every value of its tools, the most and the fewest (`every-value`); `find` with nothing to find, a step's input that is no object and a list as a field's value are refused. See section 23.

### Built after the owner's decisions, 2026-12-22

- **Back and Forward in the pane**, left of the address: grey with nowhere to go, each tab on its own, by click, keys and the mouse's side buttons while
  the pane has the focus. A step back to a site the person never opened or allowed asks first. Coder's own `navigate` back and forward ask before the page
  loads; they asked after. `browser-history-1222.test.mjs`, `browser-tabs-1217.test.mjs` TB9 to TB11, part `pane` of `tools-app-dry`.
  Picture: `docs/screens/browser-1222-back-forward.png`.
- **O-BR1, first half: the person's own network in Auto.** Private, shared and link-local IPv4 and IPv6 addresses (169.254.169.254 too), in any spelling,
  `.local` and one-word names, and names that resolve to one, ask on the usual site card with a line saying so; a redirect or a page's script that ends there
  gives Coder nothing of the page and the next step asks. localhost, 127.0.0.0/8 and ::1 open as before. The person's own allow rule counts; the Auto list's
  "Always allow" for the whole browser, which is on from the start, does not. Nobody to answer: refused. Settings > General has the switch (on by default; one
  that can't be read counts as on; a project's file can't change it). Bypass and financial sites are as they were. Left: the page a redirect leads to has
  been requested by the time Coder is held back, as for every site not allowed. `coder/test/browser-network-1222.test.mjs` NW1 to NW9, `browser-dry`
  scenario `auto-network`. Pictures: `docs/screens/browser-1222-network-switch-light.png`, `browser-1222-network-card.png`.
- **O-BR2: a password box asks, each time.** "Type a password on <site>?", Yes or No, in every mode, Bypass too; no "always". The site is the box's own
  frame's; the card names the page around it when that is another, and warns without https (localhost excepted). Covered: `form_input`, `computer` type and
  key, a paste, `browser_batch`. A script still may not fill or read one, and one-time-code and card boxes are refused as before. A Yes holds for that one
  box on that one page: the page moving, the box changing or the focus going elsewhere while the card is up types nothing. A hook, a page or a connector can't
  say Yes (a hook may say No); a Never rule wins before any card; nobody to answer is a refusal. The text is taken out of the call as it arrives, so the
  chat, its steps, Activity, hooks, the safety check and what is saved hold "[password hidden]". Left: letters pressed in the same call as the Tab that enters the
  box are refused, and a script file (code mode) can't type one. Claude Code: its Chrome page says it "pauses and asks you to handle it manually" at a login
  page; no such card is described. `coder/test/browser-password-1222.test.mjs` PW1 to PW9, `browser-dry` scenarios `password-yes` (Auto, Bypass, Manual),
  `password-moved`, `password-deny`, `password-alone`, `attack-password`. Pictures: `docs/screens/browser-1222-password-card.png`,
  `browser-1222-password-card-frame.png`.
- **O-BR3: helpers have the browser.** Each has tabs of its own (3 at most, 9 for a chat's helpers together), never on screen, so nothing of the person's
  place, focus or mouse is taken; none can see, use or close another's, the chat's or the person's. They close when the helper ends, or the chat's run does.
  Sites allowed in the chat, the rules, the password question, the safety check and Stop are the chat's own; a card says which helper asks. Explore and Plan
  get the tools that only look. A custom helper's `tools` and `disallowedTools` take `Browser`, `mcp__claude-in-chrome` (with or without `__*`) or one tool's name.
  A desktop app from before this offers helpers no browser. Claude Code: helpers inherit its browser's tools; its changelog speaks of parallel ones "when they
  work on different sites". Left: the person can't watch a helper's tabs. `coder/desktop/test/browser-helpers-1222.test.mjs` HT1 to HT3,
  `coder/test/browser-helpers-1222.test.mjs` HB1, HB2 and HB7, `browser-dry` scenarios `helper`, `helpers-apart`, `helper-types`, `helper-password`.
- **O-BR4: `tabs_close_mcp`, `preview_stop`, `preview_list`, `preview_logs`.** Closing a tab takes its `tabId`; one the person opened, or went on in, is refused.
  The servers: listed with `serverId`, port, address and who started each; stopped only when this chat (or, for a helper, that helper) started it; the log's newest
  lines (50, up to 500, `lines`), errors only (`level`), or those with some words (`search`). The app keeps the last 5,000 lines while a server runs; when it ends they go.
  The chat's secret values and anything shaped like a key are hidden before a line is cut, and the text is marked as data. On the Permissions page: closing and
  stopping under Browser, listing and logs under Browser reading. Claude Code: `tabs_close_mcp {tabId}` is in its program's own words; the three `preview_*`
  names and parameters are not in its public docs, which only say a server can be stopped and its logs seen from the preview's menu, so their parameters are
  Coder's reading of them. `coder/desktop/test/browser-helpers-1222.test.mjs` HT4 and HT5, `coder/test/browser-helpers-1222.test.mjs` HB3 to HB6, `browser-dry`
  scenarios `tabs-limit` and `servers`.
- **Runs of these four (2026-12-23), free.** `browser-dry`, every scenario: Windows run 51221848650, 1036 of 1036; Linux 1026 of 1026. The real app
  (`tools-app-dry`, part `pane`): Windows run 51221859903, 18 of 18; Linux 17 of 17. Not run on a Mac: `browser-dry` (every scenario) and `tools-app-dry`
  part `pane`. The long run also found that leaving a frozen page could fail on a busy computer, because its process ended late and took the next page
  with it: the next page now waits for that end (`coder/desktop/test/browser-helpers-1222.test.mjs` HT6).

---

## 21. The release check: every free test on one version (2026-12-22)

All on commit `e37c76bce`; each Mac and Windows log shows it was the one checked out.

- **The deploy's own tests, its four parts, before the fixes:** one failure in each part, twice in a row: WC8, AX5, HKB4 and PS1222. All four were
  tests left behind by the same day's changes. WC8 and HKB4 pass on `main`, as does AX5; PS1222 is new since. **Fixed in the tests:** WC8 (the forked
  skills a helper runs are kept with its call), HKB4 (a custom agent's hooks also go by the trust of the folder it came from; an agent's file can't
  claim it, now checked), AX5 (Manual picked in a scheduled task's chat is Manual, RV13) and the plugins scenarios `skill-listed-nogit` and
  `skill-listed-past` (the page says "The skills and helper types in …").
- **The root-only safety tests:** 20 of 20. **The desktop app's:** 760 pass, 2 skipped on Linux. **The phone app's:** 6 of 6.
- **`plugins-dry`** (Windows 51001429675, Mac 51009512533): 423 of 431 on each; six known, and the two scenarios above.
- **`feedback-dry`** (Windows 51001333712, Mac 51007693318): 201 of 213; **`browser-dry`** (Windows 51001700113, 813 of 815; Mac 51010685262, 804 of
  806); **`code-dry`** (Windows 51000935489, 587 of 589; Mac 51007429969, 507 of 508): only the known findings.
- Every check passed in the files, web, tasks, askyou, plan, sched, gapapp, chats, pages, helpers, modes, tools-app and github suites, on both.
- **Screen control:** `basic`, `both` and `limits` pass on Windows; `icons`, `dock` and `basic` on three Macs. Two things showed once each, and passed
  when that Mac was tried again:
  - `both`, macos-latest (run 50999725922): TextEdit opened but showed no window within about 15 seconds. The cause was not found.
  - `limits`, macos-15 (run 51013532925): **Stop on the tag, clicked within moments of reaching it, was taken as the person's own click.** The tag
    lets clicks through until the mouse is over it, and on that slow Mac the click came before that had changed. The risky step was not done and
    screen control paused, but did not stop. Not fixed; screen control was removed on 2026-12-29.
- **After the fixes** the four parts ran again. One check failed once and passed on its second run: CD200, that what a stopped command had started
  is gone. It was gone: the process had ended, and the test counted it as running until the machine's first process collected it (up to 0.3
  seconds, seen twice in 30 tries under load). The test now asks whether it still runs; 42 of 42 tries under load pass.

---

## 22. Connectors (2026-12-22)

`list_mcp_resources`, `read_mcp_resource`, `read_mcp_resource_dir`, `refresh_mcp_tools`, `wait_for_mcp_servers` (Claude Code:
ListMcpResourcesTool, ReadMcpResourceTool, ReadMcpResourceDirTool, RefreshMcpTools, WaitForMcpServers), a connector's own tools
(`mcp__server__tool`), and `rename_chat`, which section 13 did not cover.

**How:** Coder's real local runner with a scripted model and stand-in connectors on the same machine: stdio programs, HTTP, HTTP + SSE and
WebSocket servers (`coder/test/connectors-standin.mjs`, `connectors-dry-live.mjs`; the suite `connectors-dry`). No AI call, no account, no
real service. `connectors-1222.test.mjs` runs it in `npm test` and adds the transports' own limits and the account side.

**Results**, all on commit `a8915a99c`: 179 of 179 checks on Linux, on Windows (run 51088565062) and on a Mac (run 51092051104; the first try, 51088560109, never got a Mac).
On the code before the fixes, 91 of 150 passed on Linux, and two scenarios hung.

**Compared with** Claude Code's docs, fetched the same day: the MCP page (its parts on using servers, resources, tool search, output limits,
timeouts, reconnecting and tool annotations; not its parts on setup, sign-in and organization policy), the environment variables, tools
reference and permissions pages' MCP rows, the permission modes and sub-agents pages' MCP parts, and the changelog's MCP lines, found by search.

| Parameter or limit | Expected | Result |
|---|---|---|
| list: no `server`, one, another case, one with no resources | every server's, that one's, the same, "No resources found" | OK (another case and none: CN13) |
| list: unknown server | refused, naming those there are | OK now (CN13) |
| list: 1,500 in pages of 50; 6,000; a list that repeats its page | all; the first 5,000 and a note; each once | OK now (CN6) |
| list: a page for an app (`ui://`), templates | left out; not listed, as in Claude Code | OK |
| read: text, picture, PDF, two contents, none, a template's address | text inline; bytes saved to a file with the right ending | OK now (PDF sent as plain bytes: CN11) |
| read: over 50,000 characters | saved to a file, the path told | OK now: the file keeps its lines (CN6) |
| read: a 3,000-character address | read | OK now (CN10) |
| read, folder: missing, empty, wrong type, unknown parameter | refused by name | OK now (CN13) |
| folder: with and without the last slash, folder in a folder, nothing there | direct children; deeper ones as their folder | OK |
| refresh: every server, one, not connected, unknown | what was added and removed, or why not | OK now (CN1); offered only with its setting on, as in Claude Code |
| wait: names, none, `timeout_seconds` 1, failed, waiting for approval, unknown | waits only for what is still connecting | OK now (CN14); 1 to 120 seconds |
| a tool's arguments: other scripts, quotes, line breaks, nested | as written | OK |
| a tool's text: 50,000; 50,001; 5 MB; 17 MB | inline; file; file; refused at 16 MiB | OK now (CN3, CN11) |
| an error: 10,000; 30,000 | whole; its first and last 5,000 | OK |
| no answer, structured, words and structured, link, text resource | each shown | OK |
| 7 pictures, SVG, sound, PDF | five shown, the rest saved | OK now (CN11) |
| no answer and no progress (`CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT`); progress; the server's `timeout` | ends; keeps going; ends whatever | OK now (CN2) |
| Stop in a call, a read, a wait | ends at once, and the server is told | OK now (CN7, CN14) |
| a server that dies in a call | "The tool may have run: check whether it did"; shown as failed at once | OK now (CN8) |
| a restarted server, a lost session, a dropped connection | connected again, the call or read made | OK now for reads (CN8, CN16) |
| tools added, removed, 200 notices at once, a change between messages | seen in the same turn; a few reads | OK now (CN9) |
| sign-in needed | its tools not offered | OK |
| 250 tools; 2,000 with tool search | all; found and called | OK now (CN4) |
| names: spaces, signs, other scripts, 80 characters, `Foo` and `foo`, `constructor`, the same tool twice | each works, each name once | OK now (CN5) |
| schemas: a name that can't be sent, one of two sets, no `type`, none | left out and said; both sets, explained; kept | OK now (CN12) |
| Manual, Accept edits, Auto, Bypass, Plan | card, card, none, none; Plan asks unless an allowed tool only reads | OK |
| allow `mcp__a`, `mcp__a__*`, `mcp__a__e*`, `mcp__a__b__*`, `mcp__*`, with parentheses | only what Claude Code lets each cover | OK |
| ask and deny, in Auto and Bypass | ask asks, deny takes the tool away, everywhere | OK now (CN18) |
| a hook that asks | asks in Bypass too | OK now (CN18) |
| helpers | connector tools, list and read; a deny rule holds | OK now (CN19) |
| a key in a server's settings, its error or what it prints | never in the chat or on the page | OK |
| a server the folder brings | not started before the person's yes | OK |
| `rename_chat`: 1, 80, 81 characters, empty, spaces, line breaks, markup, emoji, wrong type, unknown parameter | 1 to 80 characters of plain text on one line | OK now (CN17) |
| `rename_chat`: Manual, Plan, a deny rule | no card; allowed; not renamed | OK |

**Found, and fixed the same day** (each has a test that fails on the code before):

- **CN1.** `refresh_mcp_tools` asked only Coder's server, so this computer's connectors were "not found". It reads them too, and new tools can be used at once.
- **CN2.** A long call that reported progress was ended as if it were silent. Progress now starts the wait again.
- **CN3.** A program's answer over 4 MB on one line was thrown away and the call hung for up to half an hour. Answers go up to 16 MiB; past that they fail at once and say why.
- **CN4.** Only a server's first 100 tools were kept, and nothing said so. All are, up to 10,000.
- **CN5.** Two connectors whose names differ only in capitals or signs: one lost its tools. The second now gets `_2`, and a folder's connector can't take the name, and so the allow rules, of the person's own.
- **CN6.** Lists stopped at 500 with no word. They go to 5,000 and say when there are more; a long list goes to a file. A long read's file was one endless line; it keeps its lines.
- **CN7.** Stop, and a time limit, never told the connector, which went on working. It is told now.
- **CN8.** A connector that stopped still said "connected"; reading its files after a restart failed. It is marked at once, and connected again when it is a web one.
- **CN9.** A change announced between calls was missed over HTTP; 200 notices made 200 requests. Both fixed.
- **CN10.** Addresses over 2,000 characters were cut, so they could not be read.
- **CN11.** On a person's computer, **everything past the first 50,000 characters of a connector's answer was lost**: the file was written to a folder only the paused cloud machine has. Sounds, PDFs, SVGs and pictures past the fifth were named and lost too. All are saved now, also for a call that moved to the background.
- **CN12.** A tool with an unusual input lost its parameters, or could make the whole request fail.
- **CN13.** Wrong or misspelt parameters were ignored (`server: 5` listed everything), and a connector without files said Coder's server could not be reached.
- **CN14.** A connector slow to start held the first message for up to half a minute. It waits five seconds at most (`MCP_CONNECT_TIMEOUT_MS`); the rest arrive in the same turn. `tool_search` waits for one still connecting; without tool search, `wait_for_mcp_servers` is there for it.
- **CN15.** A connector or tool named like a word of the programming language could pick up a setting that isn't its own.
- **CN16.** A forgotten session answered with 400 instead of 404 was not connected again.
- **CN17.** `rename_chat` with something that is not text named the chat "[object Object]".
- **CN18.** **In Bypass, an ask rule on a whole tool, and a hook's ask on a connector's tool, were answered Yes without showing.** They ask now, as rules on commands and files did.
- **CN19.** A helper that is waited for could not list or read a connector's files.
- **CN20.** `CODER_MCP_AUTO_BACKGROUND_MS` and `CODER_MAX_MCP_OUTPUT_TOKENS` did nothing in the person's own settings.

**Waiting for a choice:**
- A connector's progress messages are not shown in the chat (they only keep the call alive). Claude Code's docs don't say what its chat shows.
- The Connectors page's "Needs approval" is answered Yes in Bypass. It can't be told from the starting choice, so asking would show a card for most connector tools there.

**Different, and left:** Claude Code gives a web connector 60 seconds to start answering; Coder waits for the idle limit. The newest protocol's
own stream of changes (`subscriptions/listen`) is not read. With tool search turned off by hand, a request holds 350 tools (xAI's limit) and the rest are left out.

**Not tested, and what it would take:** real connectors and real sign-in, also one that expires (an account; the page and sign-in are tested apart); real Grok choosing these
tools (a paid run); answers near the 1 GB file limit.

---

## 23. Every parameter of every tool (2026-12-22)

**What counts as tested.** A name found in a test's text proves nothing. The tool calls of the free suites were recorded as they went into Coder's agent
loop (`coder/test/record-calls.mjs`), and each tool's own definition was turned into the things it needs a call for: every parameter given, every value of
every list, true and false, the smallest and the largest, and each wrong input (left out, another type, another value, past a limit, unknown). 95 tools
in the code, 335 parameters, 1,478 such things.

- **Before:** 757 of 1,478 had a call: 526 of the 718 values and limits, 231 of the 760 wrong inputs.
- **Now:** 1,420. The 58 left are the tools a local chat doesn't have (remote_trigger, request_secret, undo_last_job, reply_review; their values are called in
  unit tests) and the first and last tab number of resize_window, which a local chat's browser leaves out. (Files' and connectors' own tools got their
  calls from sections 1 to 3 and 22, the same day.)

**The parameters only unit tests knew:**

| Parameter | What was run | Result |
|---|---|---|
| `ask_user` `annotations`, `metadata` | given with an answer, wrong types, unknown keys; Manual and Auto (askyou suite, `ask-extras-manual`, `ask-extras-auto`) | pass |
| `bash` `dangerouslyDisableSandbox` | true, false, as text, wrong types, with every other parameter; its card in Manual; with the sandbox on, `sandbox-flows-1205` | pass |
| `lsp` `filePath`, `stop_job` `shell_id` | already fully called by the code suite; wrong types now too | `shell_id` of another type was passed over: **fixed** |
| `page_data` `replace_all`, `as_level` | true, false, left out with one and several places; wrong types (pages suite, `data`) | pass; "maybe" is refused |
| `send_message` `notify_when_idle` | true: one notice when the other chat is idle, none while messages wait for it, no second one; false: none (chats suite, `notify-idle`) | pass |
| `remote_trigger` (all), `undo_last_job` `confirmed` | switched off in a local chat on purpose: not offered, and a call gets "No such tool available". Each action, `trigger_id`, `include_completed` and `confirmed` called at unit level (TI4, TI5) | pass |

**The sweep** (`coder/test/params-live.mjs`): the wrong calls are made from the definitions, so a new parameter is tried without a line written for it. Each is
one call in the real local runner, and must be refused by name with no card, no request and nothing changed; then the values no other suite gives, with their
effect. On the code before, about 700 of its 2,500 checks failed; now 2,651 of 2,651 pass.

**Found and fixed:**

- **TI1: wrong, missing and unknown parameters were passed over by the older tools** (bash, powershell, monitor, agent, send_message, list_agents, workflow,
  subagent_handback, the scheduling tools, the Schedule page's tasks, repl, page_data, page_comments). A `run_in_background: "no"` ran in front, a
  misspelt name was dropped without a word, and some asked you on a card first. They are now refused before the card, in Claude Code's words. A number or
  true/false written as text is still taken, and null counts as left out.
- **TI2:** `notebook_edit` took a cell number as no cell; `stop_job` passed over a wrong `shell_id`; `artifact` published without a title that was no text and
  took `force: "maybe"`.
- **TI3:** the browser's `find` with nothing to find searched for "undefined"; `browser_batch` ran a step whose input was text as if it had none; a field
  value that is a list was typed; a wrong nested option was named without its place.
- `suggest_skills` with no name given showed an empty card.
- A refused call's row in the chat now keeps the tool's plain name.

**Kept as they are, because Claude Code or an earlier decision says so:** an empty list of `edits` is no edits; `task_create` repairs a call; `skill` ignores
an unknown parameter; bash's `timeout_ms` and `command_description` are read as `timeout` and `description`.

**It stays whole:** `coder/test/tool-coverage-1222.test.mjs` runs with every `npm test`. It fails when a tool, a parameter, a listed value or a limit is in a
definition and not in `coder/test/tool-coverage.json`, the list made from the recorded calls (`coder/test/tool-coverage.mjs` says how to make it again).

**Runs, all free and scripted:**

- **Linux:** the sweep 2,651 of 2,651; askyou 109, chats 122, connectors 185, files 464, helpers 156, modes 720, pages 356, plan 160, sched 123, tasks 155 and web 95, every check;
  github 524 checks with one expectation of the test put right; browser 858 of 860, code 491 of 492, feedback 201 of 213 and plugins 425 of 431: only the known
  findings.
- **Windows** (commit `e3488077d`): pages 51099191224 (356 of 356), sched 51099204347 (123 of 123), chats 51099216897 (122 of 122), askyou 51099230822 (109 of
  109), github 51099241860 (524 of 524), web 51099251711 (98 of 98), helpers 51099265355 (156 of 156), connectors 51099294220 (185 of 185), browser 51099280238
  (868 of 870, the two known). The sweep 51101314782 (`a74de596e`): 2,651 of 2,651. Its first run there (51099179961) had 3 failures, as that machine had no
  ripgrep; the desktop app brings its own.
- **Mac** (`a74de596e`): the sweep 51101320562 (2,651 of 2,651), sched 51101345348 (123 of 123), github 51101384609 (524 of 524), pages 51101332131 (356 of
  356), web 51101397673 (98 of 98), helpers 51101410663 (156 of 156), connectors 51101432414 (185 of 185). Not run: askyou, chats and browser; GitHub had no Mac for
  them, tried twice or more.

| Tool | Values and limits: before, now, of | Wrong inputs: before, now, of | Values no suite gave before |
|---|---|---|---|
| `agent` | 16, 26, of 26 | 4, 17, of 17 | model=grok-4.7; effort=low; effort=medium; effort=high; effort=xhigh; mode=acceptEdits; mode=auto; mode=bypassPermissions; mode=default; mode=dontAsk |
| `artifact` | 71, 90, of 90 | 11, 69, of 69 | description (most); icon (most); favicon (fewest); favicon (most); force=false; limit (minimum); scope=mine; page=false; page_token (most); query (most); edits (most); asset=false; file_paths (most); asset_ids (most); paths (most); pin=false; design_systems=true; type_query (most); auto_open=at_create |
| `ask_user` | 15, 18, of 18 | 8, 25, of 25 | annotations; metadata; metadata.source |
| `auto_fix` | 4, 4, of 4 | 3, 4, of 4 | none |
| `bash` | 5, 9, of 9 | 0, 7, of 7 | run_in_background=false; dangerouslyDisableSandbox; dangerouslyDisableSandbox=true; dangerouslyDisableSandbox=false |
| `browser_batch` | 4, 5, of 5 | 5, 9, of 9 | actions (most) |
| `computer` | 37, 46, of 46 | 8, 34, of 34 | scroll_direction=up; scroll_direction=left; scroll_amount (minimum); duration (minimum); duration (maximum); repeat (minimum); repeat (maximum); save_to_disk=false; tabId (maximum) |
| `create_scheduled_task` | 10, 13, of 13 | 2, 12, of 12 | worktree=false; mode=manual; mode=plan |
| `cron_create` | 7, 8, of 8 | 1, 7, of 7 | durable=false |
| `cron_delete` | 1, 1, of 1 | 0, 3, of 3 | none |
| `cron_list` | 1, 1, of 1 | 0, 1, of 1 | none |
| `edit` | 3, 6, of 6 | 2, 8, of 8 | replace_all; replace_all=true; replace_all=false |
| `enter_plan_mode` | 1, 1, of 1 | 1, 1, of 1 | none |
| `enter_worktree` | 2, 2, of 2 | 2, 3, of 3 | none |
| `exit_plan_mode` | 5, 5, of 5 | 4, 10, of 10 | none |
| `exit_worktree` | 5, 6, of 6 | 4, 5, of 5 | discard_changes=false |
| `file_upload` | 3, 7, of 7 | 4, 11, of 11 | paths (most); tabId; tabId (minimum); tabId (maximum) |
| `find` | 1, 4, of 4 | 1, 6, of 6 | tabId; tabId (minimum); tabId (maximum) |
| `form_input` | 2, 5, of 5 | 2, 8, of 8 | tabId; tabId (minimum); tabId (maximum) |
| `get_page_text` | 2, 3, of 3 | 1, 4, of 4 | tabId (maximum) |
| `gif_creator` | 16, 31, of 31 | 1, 21, of 21 | download=false; options.showClickIndicators; options.showClickIndicators=true; options.showClickIndicators=false; options.showDragPaths; options.showDragPaths=true; options.showDragPaths=false; options.showActionLabels; options.showActionLabels=true; options.showActionLabels=false; options.showProgressBar=true; options.quality (minimum); tabId; tabId (minimum); tabId (maximum) |
| `glob` | 2, 2, of 2 | 1, 4, of 4 | none |
| `grep` | 21, 26, of 26 | 2, 18, of 18 | output_mode=files_with_matches; -n=true; -i=false; -o=false; multiline=false |
| `javascript_tool` | 5, 6, of 6 | 2, 8, of 8 | tabId (maximum) |
| `list_agents` | 2, 2, of 2 | 0, 3, of 3 | none |
| `list_mcp_resources` | 0, 1, of 1 | 0, 2, of 2 | server |
| `list_plugins` | 1, 2, of 2 | 4, 4, of 4 | keywords (most) |
| `list_scheduled_tasks` | 1, 1, of 1 | 0, 1, of 1 | none |
| `list_skills` | 1, 2, of 2 | 4, 4, of 4 | keywords (most) |
| `lsp` | 14, 14, of 14 | 9, 11, of 11 | none |
| `monitor` | 6, 6, of 6 | 1, 10, of 10 | none |
| `navigate` | 3, 4, of 4 | 3, 6, of 6 | tabId (maximum) |
| `notebook_edit` | 9, 10, of 10 | 2, 10, of 10 | edit_mode=replace |
| `notify` | 3, 3, of 3 | 3, 5, of 5 | none |
| `open_in_split_view` | 1, 1, of 1 | 1, 3, of 3 | none |
| `page_comments` | 15, 18, of 18 | 2, 10, of 10 | text (most); resolved=false; acknowledge_duplicate=false |
| `page_data` | 27, 31, of 31 | 3, 24, of 24 | as_level=admin; replace_all; replace_all=true; replace_all=false |
| `pr_comments` | 6, 7, of 7 | 5, 14, of 14 | repo |
| `pr_read` | 2, 2, of 2 | 2, 3, of 3 | none |
| `pr_update` | 9, 10, of 10 | 3, 8, of 8 | repo |
| `preview_start` | 2, 2, of 2 | 0, 3, of 3 | none |
| `propose_skills` | 5, 6, of 6 | 4, 12, of 12 | skills (most) |
| `pull` | 1, 1, of 1 | 2, 2, of 2 | none |
| `pull_request` | 6, 8, of 8 | 2, 9, of 9 | draft=true; branch |
| `push_branch` | 1, 1, of 1 | 2, 2, of 2 | none |
| `read` | 3, 7, of 7 | 2, 7, of 7 | pages; allow_large; allow_large=true; allow_large=false |
| `read_chat` | 1, 1, of 1 | 3, 3, of 3 | none |
| `read_console_messages` | 8, 13, of 13 | 2, 10, of 10 | onlyErrors=false; clear=false; tabId; tabId (minimum); tabId (maximum) |
| `read_mcp_resource` | 0, 2, of 2 | 0, 5, of 5 | server; uri |
| `read_mcp_resource_dir` | 0, 2, of 2 | 0, 5, of 5 | server; uri |
| `read_network_requests` | 5, 10, of 10 | 0, 9, of 9 | clear=false; limit (maximum); tabId; tabId (minimum); tabId (maximum) |
| `read_page` | 7, 10, of 10 | 4, 10, of 10 | depth (maximum); tabId (minimum); tabId (maximum) |
| `refresh_mcp_tools` | 0, 1, of 1 | 0, 2, of 2 | server |
| `remote_trigger` | 2, 2, of 23 | 0, 0, of 11 | action=get; action=create; action=update; action=delete; action=run; action=create_webhook_trigger; action=list_runs; action=get_run_log; trigger_id; session_id; cursor; body; enabled; enabled=true; enabled=false; recurring; recurring=true; recurring=false; include_completed; include_completed=true; include_completed=false |
| `rename_chat` | 0, 1, of 1 | 0, 3, of 3 | title |
| `rename_peer_chat` | 2, 2, of 2 | 1, 5, of 5 | none |
| `repl` | 0, 2, of 2 | 0, 4, of 4 | code; description |
| `reply_review` | 2, 2, of 2 | 0, 0, of 5 | none |
| `report_findings` | 21, 27, of 27 | 9, 24, of 24 | level=low; level=medium; level=xhigh; level=max; findings[].short_summary (most); findings[].outcome=skipped |
| `request_access` | 4, 4, of 4 | 2, 5, of 5 | none |
| `request_secret` | 2, 2, of 8 | 0, 0, of 10 | display_name; header_name; prefix; suggested_type; suggested_type=bearer; suggested_type=basic |
| `resize_window` | 2, 3, of 5 | 0, 8, of 8 | tabId; tabId (minimum); tabId (maximum) |
| `review` | 4, 4, of 4 | 3, 5, of 5 | none |
| `schedule_wakeup` | 8, 9, of 9 | 0, 6, of 6 | stop=false |
| `search_plugins` | 2, 3, of 3 | 6, 6, of 6 | keywords (most) |
| `search_skills` | 2, 3, of 3 | 6, 6, of 6 | keywords (most) |
| `send_feedback` | 3, 3, of 3 | 5, 6, of 6 | none |
| `send_message` | 3, 6, of 6 | 0, 6, of 6 | notify_when_idle; notify_when_idle=true; notify_when_idle=false |
| `send_user_file` | 8, 9, of 9 | 5, 11, of 11 | display=attach |
| `share_onboarding_guide` | 1, 1, of 1 | 1, 1, of 1 | none |
| `show_onboarding_role_picker` | 1, 1, of 1 | 1, 1, of 1 | none |
| `skill` | 2, 2, of 2 | 4, 4, of 4 | none |
| `stop_chat` | 1, 1, of 1 | 1, 3, of 3 | none |
| `stop_job` | 3, 3, of 3 | 2, 4, of 4 | none |
| `subagent_handback` | 1, 1, of 1 | 1, 3, of 3 | none |
| `suggest_connectors` | 1, 1, of 1 | 2, 2, of 2 | none |
| `suggest_plugin_install` | 3, 4, of 4 | 5, 7, of 7 | plugins (most) |
| `suggest_skills` | 3, 4, of 4 | 3, 7, of 7 | skills (most) |
| `tabs_context_mcp` | 2, 3, of 3 | 0, 2, of 2 | createIfEmpty=false |
| `tabs_create_mcp` | 1, 1, of 1 | 1, 1, of 1 | none |
| `task_create` | 4, 4, of 4 | 4, 7, of 7 | none |
| `task_get` | 1, 1, of 1 | 1, 3, of 3 | none |
| `task_list` | 1, 1, of 1 | 1, 1, of 1 | none |
| `task_update` | 13, 13, of 13 | 6, 14, of 14 | none |
| `todo_write` | 9, 9, of 9 | 6, 13, of 13 | none |
| `tool_search` | 2, 2, of 2 | 5, 5, of 5 | none |
| `undo_last_job` | 2, 2, of 3 | 0, 0, of 2 | confirmed=false |
| `update_plan` | 4, 6, of 6 | 4, 11, of 11 | domains (most); approach (most) |
| `update_scheduled_task` | 6, 12, of 12 | 0, 10, of 10 | description; fireAt; folder; worktree; worktree=true; worktree=false |
| `upload_image` | 6, 9, of 9 | 0, 12, of 12 | tabId; tabId (minimum); tabId (maximum) |
| `wait_for_mcp_servers` | 0, 2, of 2 | 0, 4, of 4 | servers; timeout_seconds |
| `web_fetch` | 3, 4, of 4 | 6, 7, of 7 | offset (minimum) |
| `web_search` | 6, 7, of 7 | 6, 11, of 11 | mode=extended |
| `workflow` | 5, 7, of 7 | 0, 7, of 7 | title; description |
| `write` | 2, 2, of 2 | 2, 5, of 5 | none |

**Not tested:** real Grok (no paid run): whether it reads these refusals and calls again correctly. The wording is the one its other tools already answer with.
