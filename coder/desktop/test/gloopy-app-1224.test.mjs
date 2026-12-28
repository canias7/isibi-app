// GLOOPY ON THIS COMPUTER IN THE REAL APP (2026-12-24): fixtures/gloopy-app-electron.js, the app's own main.js, page, runner and Browser
// pane, with a scripted AI. GA1: a chat from its start to a kept history. GA2: with the switch off, nothing of it is there.
import { test } from "node:test";
import assert from "node:assert/strict";
import { start } from "./fixtures/gloopy-start.mjs";
import { LIVE, MAC, SLOW, WIN, skip, slashes } from "./fixtures/real-app.mjs";

test("GA1 Local Mates on Mate's own page: made there, greeted, written to, a folder allowed, its browser only on a press, another made by asking, a job in the same chat, changed, deleted, and all there when the app opens again", { skip, timeout: 600000 * SLOW }, () => {
  const o = start({ again: true, label: "GA1" }); assert.equal(o.error, undefined, o.error);
  assert.equal(o.offered, true); assert.match(o.empty, /Create your first Mate/); assert.deepEqual([o.form.where, o.form.cloudOff], ["local", true]); assert.equal(o.mark, true);
  // It writes first, in the texting look: nothing of Coder's, no computer icon, no "0 running tasks".
  assert.match(o.hello.its[0], /^Hi Sam! I'm Money 👋 I'll add up your receipts/); assert.deepEqual([o.hello.box, o.hello.under, o.hello.pc, o.hello.bg, o.hello.figure, o.hello.coder], ["Ask Money", "Local", false, false, true, false]); assert.match(o.hello.side, /Money[\s\S]*Hi Sam!/);
  // The folder question in its bubble; no browser opens by itself.
  assert.deepEqual(o.card.buttons.map(slashes), ["Allow", "Always allow ~/Documents/Taxes", "Not now"]); assert.match(slashes(o.card.text), /Needs your OK\s+Open ~\/Documents\/Taxes\?/); assert.equal(o.pane, false);
  assert.equal(o.made, "Total for 2025: 41\n"); assert.equal(o.chat.mine.length, 1); assert.equal(o.chat.coder, false);
  // (Signed in with the saved login: the page got it, and nothing the AI was sent, or that is kept, holds it.)
  assert.equal(o.signed, "sam@example.com|Zebra-88-stripes"); assert.equal(o.vault.length, 1); assert.ok(o.sent.every((x) => x === "ok")); assert.equal(o.disk, false); assert.match(o.profile, /^gloopy/);
  assert.ok(!o.asked.some((a) => /local-save/.test(a)), "its history goes to no server");
  // The browser: offered, shown on the press, gone on Close.
  assert.deepEqual(o.hand.buttons, ["Open its browser", "Done", "I can’t"]); assert.deepEqual([o.hand.pane, o.hand.shown, o.hand.hidden], [false, true, [true, false]]);
  // Two of them, each with its own chat.
  assert.deepEqual(o.names.map((x) => x[0]).sort(), ["Letters", "Money"]); assert.match(o.letters.its[0], /^Hi! I'm Letters/); assert.deepEqual(o.letters2.mine, ["Hello there"]); assert.equal(o.renamed.shape, "mushroom"); assert.match(o.skill, /Three lines, the money first/, "a skill of its own, read by its name"); assert.equal(o.usedSkill, "sk-0123456789abcdef"); assert.equal(o.coderSkills, undefined, "Coder's saved skills are never asked for");
  assert.deepEqual([o.jobs.schedules[0].name, o.jobs.schedules[0].when], ["Check my totals", "every day at 8:00 AM"]); assert.match(o.jobsPage, /Check my totals\s+8:00 AM/);
  assert.deepEqual(o.job.lines, ["Scheduled: check my totals"]); assert.equal(o.job.its.at(-1), "Your total is still 41."); assert.equal(o.job.mine.length, 3, "the job's words are not shown as the person's");
  // Coder's side: none of it.
  assert.equal(o.coder.open, ""); assert.doesNotMatch(o.coderSide, /Money|Letters|Post|Mate/); assert.deepEqual(o.recent, []);
  assert.match(slashes(o.settings), /~\/Documents\/Mate[\s\S]*Taxes[\s\S]*Remove[\s\S]*Start when I log in/); assert.doesNotMatch(o.settings, /Manual|\bAuto\b|Coder/); assert.deepEqual(o.bg0, { keep: true, login: false, canKeep: !MAC });
  assert.match(o.filesPage, /total\.txt[\s\S]*Show in folder/); assert.match(o.memoryPage, /What Money remembers[\s\S]*What all your Mates on this computer know about you/);
  assert.deepEqual([o.removed, o.left, o.files], [{ ok: true }, [["Money", "local"]], [true, []]], "deleted with every file of its chat");
  // The app opened again.
  const s = o.second; assert.equal(s.error, undefined, s.error); assert.deepEqual(s.names, [["Money", "local"]]); assert.deepEqual([s.again.mine, s.again.its, s.again.lines], [o.job.mine, o.job.its, o.job.lines]); assert.equal(s.said.its.at(-1), "It was 41, as before."); assert.equal(s.context, true, "what was said before is in its context");
});
test("GA2 with the switch off nothing of it is there: no folder made, no chat, and the page is offered none", { skip, timeout: 200000 * SLOW }, () => {
  const o = start({ on: "0", label: "GA2" }); assert.equal(o.error, undefined, o.error);
  assert.equal(o.offered, false); assert.deepEqual([o.view.on, o.view.turnedOff, o.view.folder], [false, true, ""]); assert.match(o.tried.error, /^Mates run in the cloud now/); assert.deepEqual(o.docs, ["Taxes"]); assert.equal(o.contacts, false, "nothing for Mate's page either"); assert.match(o.assistant, /Mate isn’t switched on yet/); assert.deepEqual(o.tab, [true]);
});
test("GA3 beside Mates in the cloud: all in one list, and Local is chosen in New Mate", { skip, timeout: 400000 * SLOW }, () => {
  const o = start({ env: { GLOOPY_CLOUD: "1" }, label: "GA3" }); assert.equal(o.error, undefined, o.error);
  assert.equal(o.form.cloudOff, false); assert.match(o.hello.side, /^Money[\s\S]*Inbox[\s\S]*Travel/); assert.deepEqual([o.hello.under, o.hello.pc], ["Local", false]); assert.deepEqual(o.left.filter((x) => x[1] === "local"), [["Money", "local"]]);
});
test("GA4 while it works: a message waits and is read, Stop says so once, a file goes with a message; the app closed in the middle says it was cut off, and the chat goes on; no command of either runs on", { skip, timeout: 400000 * SLOW }, (t) => {
  const sleep = (n) => ({ call: ["bash", { command: "sleep " + n }] });
  const o = start({ label: "GA4", env: { GLOOPY_FLOW: "busy" }, script: [sleep(LIVE ? 20 : 4), { text: "Both done." }, sleep(LIVE ? 90 : 40), { text: "I see bread." }, sleep(LIVE ? 91 : 41)], then: { GLOOPY_FLOW: "cut", GLOOPY_SCRIPT: JSON.stringify([{ text: "Going on." }]) } }); assert.equal(o.error, undefined, o.error);
  assert.deepEqual([o.queued.mine, o.queued.queue], [["First", "Second"], 0]);
  assert.equal((o.stopped.text.match(/Stopped/g) || []).length, 1, o.stopped.text); assert.equal(o.stopped.mine.length, 3);
  assert.deepEqual([o.sentFile, o.fileSeen], [[200, 200], true]);
  // (Nothing goes on by itself: the command that was stopped, nor the one the app was closed over, ended at once and without a word.)
  t.diagnostic(JSON.stringify({ times: o.times, stopped: o.stopLeft, closed: o.closed }));
  assert.ok(o.stopLeft.ran > 0 && !o.stopLeft.left.length, "after Stop: " + JSON.stringify(o.stopLeft)); assert.ok(o.closed.ran > 0 && !o.closed.left.length, "after the app closed: " + JSON.stringify(o.closed));
  const s = o.second; assert.equal(s.error, undefined, s.error); assert.equal(s.cut.mine.at(-1), "Fifth"); assert.doesNotMatch(s.cut.head, /Working/); assert.match(s.cut.text, /cut off|closed|stopped/i); assert.equal(s.cut.coder, false); assert.equal(s.after.its.at(-1), "Going on.");
});

test("GA6 coding handed to Coder: a Local Coder chat of its own, the bubble's states, its question answered in Mate's chat, an untrusted folder asked about there and never trusted for the person, the outcome told, also after the app was closed", { skip, timeout: 500000 }, () => {
  const hand = (title, task, more = {}) => ({ call: ["coder", { op: "start", title, task, ...more }] }), given = { text: "I gave it to Coder." };
  const o = start({ label: "GA6", env: { GLOOPY_FLOW: "handed", GLOOPY_HANDED: JSON.stringify({
    "opening hours of the bakery": [{ call: ["bash", { command: "sleep 6; pwd; echo hi > index.html", description: "Makes the page" }] }, { text: "I made index.html with the hours." }],
    "sorts photos": [{ call: ["ask_user", { questions: [{ question: "How should they be sorted?", header: "Order", multiSelect: false, options: [{ label: "By date", description: "Oldest first" }, { label: "By name", description: "A to Z" }] }] }] }, { text: "Sorted by date, in sort.mjs." }],
    "prices in the shop": [{ text: "Prices fixed in prices.txt." }],
    "snake game": [{ call: ["bash", { command: "sleep 60", description: "Works" }] }],
  }) }, script: [
    hand("Bakery website", "Make a page with the opening hours of the bakery."), given, { text: "Your bakery site is ready: open it in Coder." },
    hand("Photo sorter", "Write a script that sorts photos."), given, { text: "Your photo script is ready." },
    hand("Shop prices", "Fix the prices in the shop.", { folder: "corner-shop" }), given, { text: "Your shop's prices are right." },
    hand("Snake game", "Make a snake game."), given],
    then: { GLOOPY_FLOW: "handed-again", GLOOPY_SCRIPT: JSON.stringify([{ text: "The game was cut off: open it in Coder to go on." }]) } });
  assert.equal(o.error, undefined, o.error);
  assert.match(o.working, /^Coder is building: Bakery website\s+Working[^\n]*\s+Open in Coder$/); assert.match(o.done, /Done/); assert.deepEqual(o.talk.lines, ["Coder finished “Bakery website”"]);
  assert.deepEqual(o.talk.its.slice(-2), ["I gave it to Coder.", "Your bakery site is ready: open it in Coder."]); assert.equal(o.talk.mine.length, 1, "Coder's outcome is not shown as the person's words");
  assert.equal(o.chats1.length, 1); assert.equal(o.chats1[0].title, "Bakery website"); assert.match(o.chats1[0].folder, /\.coder[\\/]chats[\\/]/, "a folder of its own");
  assert.match(o.needs, /How should they be sorted\?[\s\S]*By date[\s\S]*Answer/); assert.match(o.sorted, /Coder built: Photo sorter/); assert.match(o.coderChat, /Money/); assert.doesNotMatch(o.coderChat, /grants nothing/);
  assert.match(o.untrusted, /Coder asks if you trust the folder first/); assert.ok(!o.trusted0.includes("corner-shop")); assert.equal(o.chats2, 2, "no chat before the answer"); assert.match(o.trustAsk, /Trust this folder\?[\s\S]*corner-shop/);
  assert.match(o.chats3.find((c) => c.title === "Shop prices").folder, /corner-shop$/); assert.match(o.gone, /Deleted/); assert.doesNotMatch(o.gone, /Open in Coder/);
  assert.match(o.asked2.join("\n"), /A message from Money, the owner's personal assistant \(an AI, not the owner\)/); assert.match(o.game, /Working/);
  const s = o.second; assert.equal(s.error, undefined, s.error); assert.equal(s.again.lines.at(-1), "Coder stopped on “Snake game”"); assert.match(s.bubbles.at(-1), /Snake game\s+Stopped/);
});

test("GA5 this computer's own shells: a command works in its folder; a saved key is refused by name in each shell; on a Mac and on Linux the wall stops a script that makes the path as it goes", { skip, timeout: 300000 * SLOW }, (t) => {
  const bash = (command) => ({ call: ["bash", { command }] }), ps = (command) => ({ if: "powershell", call: ["powershell", { command }] });
  const script = [bash("echo bash-here > from-bash.txt"), bash("cat ~/.ssh/id_ed25519"), ...(WIN ? [ps("Set-Content -Path from-ps.txt -Value ps-here -Encoding ascii"), ps("Get-Content $env:USERPROFILE\\.ssh\\id_ed25519")] : [bash("sh sly.sh")]), { text: "Shells done." }];
  const o = start({ label: "GA5", env: { GLOOPY_FLOW: "shells" }, script }); assert.equal(o.error, undefined, o.error);
  const outs = Object.values(o.outs); assert.match(outs[1], /Not done/); assert.ok(o.sent.every((x) => x === "ok"), "no key reached the AI"); assert.equal(o.wrote[0], "bash-here"); assert.equal(o.newKey, false);
  if (WIN) { // (No wall on Windows: the names are read in the command's text only.)
    if (o.passed) return t.diagnostic("Mate has no PowerShell tool here: only Git Bash was tried");
    assert.equal(o.wrote[1], "ps-here"); assert.match(outs[3], /Not done/); return;
  }
  assert.match(o.bare, /TOP-SECRET/, "with no wall the same script reads it");
  if (!MAC && !/KEPT-SHUT/.test(outs[2])) return t.diagnostic("no bwrap here: the wall was not tried");
  assert.match(outs[2], /KEPT-SHUT/); assert.match(outs[2], /PLAIN-WORDS/); assert.doesNotMatch(outs[2], /TOP-SECRET/); if (MAC) assert.match(outs[2], /NOT-WRITTEN/);
});
test("GA7 the files its answer changed, by a skill's script and by its file tools: one line with Undo under the answer, which puts them all back; gone once the chat goes on", { skip, timeout: 300000 * SLOW }, (t) => {
  if (WIN) return t.skip("the script needs Python, and is asked about there");
  const o = start({ label: "GA7", env: { GLOOPY_FLOW: "undo", GLOOPY_SKILL_FILE: "import os\nopen('a.txt','w').write('changed')\nos.remove('b.txt')\nopen('new.txt','w').write('new')\nprint('ok')\n" }, script: [
    { call: ["run_skill_script", { skill: "weekly-report", file: "tidy.py", args: [] }] }, { call: ["write", { path: "$HOME/Documents/Mate/note.txt", content: "noted" }] }, { text: "Tidied." }, { text: "Any time." }] });
  assert.equal(o.error, undefined, o.error); assert.deepEqual(o.after, ["changed", null, "new", "noted"], JSON.stringify(o.results));
  assert.deepEqual(o.line, ["Created 2 files and changed 2 files Undo"]); assert.deepEqual(o.back, ["first a", "first b", null, null]); assert.deepEqual(o.said, ["4 files put back as they were."]); assert.deepEqual(o.later, []);
});
test("GA9 after Undo, the folders it leaves alone are named under the answer: git's and a program's packages", { skip, timeout: 300000 * SLOW }, (t) => {
  if (WIN) return t.skip("the script needs Python, and is asked about there");
  const o = start({ label: "GA9", env: { GLOOPY_FLOW: "undo", GLOOPY_SKILL_FILE: "import os\nopen('a.txt','w').write('changed')\nfor d in ['proj/.git','proj/node_modules']:\n  os.makedirs(d); open(d+'/x','w').write('x')\n" }, script: [
    { call: ["run_skill_script", { skill: "weekly-report", file: "tidy.py", args: [] }] }, { text: "Tidied." }, { text: "Any time." }] });
  assert.equal(o.error, undefined, o.error); assert.equal(o.after[0], "changed"); assert.equal(o.back[0], "first a"); assert.equal(o.said.length, 1);
  assert.match(o.said[0], /^1 file put back as (?:it was|they were)\. Changes in (?:\.git, node_modules|node_modules, \.git) can’t be put back\.$/);
});
test("GA8 Stop while a skill's script runs: the same line with Undo under \"Stopped.\", for that turn's files alone; gone once the chat goes on", { skip, timeout: 300000 * SLOW }, (t) => {
  if (WIN) return t.skip("the script needs Python, and is asked about there");
  const step = { call: ["run_skill_script", { skill: "weekly-report", file: "tidy.py", args: [] }] };
  const o = start({ label: "GA8", env: { GLOOPY_FLOW: "undo-stop", GLOOPY_SKILL_FILE: "import time\nwas=open('a.txt').read()\nopen('a.txt','w').write(was+'!')\nopen('new.txt','w').write('new')\ntime.sleep(120)\n" }, script: [step, step, { text: "Any time." }] });
  assert.equal(o.error, undefined, o.error); assert.deepEqual(o.after, ["first a!", "new", null]); assert.deepEqual(o.line, ["Created 1 file and changed 1 file Undo"]); assert.deepEqual(o.line2, o.line);
  assert.deepEqual(o.back, ["first a!", null, "mine"], "the turn before stays as it was"); assert.deepEqual(o.said, ["2 files put back as they were."]); assert.equal((o.text.match(/Stopped/g) || []).length, 2, o.text); assert.doesNotMatch(o.text, /error/); assert.deepEqual(o.later, []);
});
