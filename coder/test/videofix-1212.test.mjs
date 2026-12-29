// THE FLOW VIDEO'S FIXES (2026-12-12, the owner's approved video v5): what the video had to fake, built for real.
//   V1  Recents: a GitHub mark or a folder at the start of each row.
//   V2  Step rows in the past: "Clicked “Dark mode”", "Ran the settings tests"; live: "Running the settings tests".
//   V3  The command ask as the browser ask: three lines, Yes and No-and-tell.
//   V4  While an ask waits, the steps line stays live, naming the waiting step, with no Run in background.
//   V5  The files card's diff: 10 lines, "Show all N lines ⌄", then "Show less ⌃".
//   V6  The Files pane's root reads the repository's name.
//   V7  The title bar's right-hand group at the far right whatever comes first in it.
//   V8  The repository and branch under the box wrap instead of being cut when a pane is open.
//   V9  Attachments in the new-chat box: the +, chips, long paste as a chip; they go with the first message.
//   V10 A sent message: chips above the bubble for every attachment (picture, file, Pasted text), only the words inside.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const grab = (start, end) => { const a = PAGE.indexOf(start); assert.ok(a >= 0, start); const b = PAGE.indexOf(end, a + start.length); assert.ok(b > a, end); return PAGE.slice(a, b); };

test("V1 each Recents row starts with where it runs", () => {
  assert.match(PAGE, /const whereIcon = \(x\) =>/);
  assert.match(PAGE, /data-tip="' \+ esc\(rowTip\(x\)\) \+ '">' \+ whereIcon\(x\)/);
  assert.match(PAGE, /gf-where-' \+ \(gh \? 'github' : 'folder'\)/);
  assert.match(CSS, /\.gf-where \{[^}]*margin-right: 8px/);
});

test("V2 finished steps read in the past, running ones in -ing", () => {
  const src = grab("  const PAST_IRREG", "  function stepFoldLabel(");
  const { pastDesc, ingDesc } = new Function(src + "; return { pastDesc, ingDesc };")();
  assert.equal(pastDesc("Run the settings tests"), "Ran the settings tests");
  assert.equal(pastDesc("Install the packages"), "Installed the packages");
  assert.equal(pastDesc("Settings tests"), "Settings tests");
  assert.equal(ingDesc("Run the settings tests"), "Running the settings tests");
  assert.equal(ingDesc("Compile the app"), "Compiling the app");
  assert.match(PAGE, /return pastDesc\(e\.desc\);/);
  const br = grab("  const BR_NAMES", "  const BR_ING");
  const brWords = new Function(br + grab("  function brWords(e)", "  const BR_ING") + "; return brWords;")();
  assert.equal(brWords({ tool: "browser", chrome: "left_click", verb: "Click", command: "Dark mode" }), "Clicked “Dark mode”");
  assert.notEqual(brWords({ tool: "browser", chrome: "left_click", command: "Dark mode" }), "Used the browser");
  // A page that was refused or did not load was not "Opened" (2026-12-22, BR33); back and forward are said as such.
  const label = new Function(br + grab("  function brWords(e)", "  const BR_ING") + grab("  function stepFoldLabel(", "    const cmd = String(e.command") + "}; return stepFoldLabel;")();
  const nav = { tool: "browser", chrome: "navigate", verb: "Open", command: "https://a.test/" };
  assert.equal(label(nav, { code: 0 }), "Opened https://a.test/");
  assert.equal(label(nav, { code: 1 }), "Didn\u2019t open https://a.test/");
  assert.equal(label(nav, { code: -1, ran: false }), "Didn\u2019t open https://a.test/");
  assert.equal(label({ ...nav, command: "back" }, { code: 0 }), "Went back");
});

test("V3 the command ask is the browser ask's three lines with Yes and No-and-tell", () => {
  assert.match(PAGE, /function isCmdAsk\(e\)/);
  assert.match(PAGE, /function isEditCard\(e\) \{ return isHelperAsk\(e\) \|\| isCmdAsk\(e\)/);
  assert.match(PAGE, /if \(isCmdAsk\(e\)\) \{[^\n]*file: true, ask: \(typeof e\.desc === 'string' && e\.desc\.trim\(\)\) \|\| 'Let Coder run this command\?'/);
});

test("V4 a waiting ask keeps the steps line live", () => {
  assert.match(PAGE, /stateOf\(e, i\) === 'wait' \|\| wfGoing\(e\)\)/);
  assert.doesNotMatch(PAGE, /lastFlush && S\.events\.some\(\(x, k\) => k > lastUser && \(x\.type === 'permission'/);
  assert.match(PAGE, /const held = !cur && lastFlush \?/);
  assert.match(PAGE, /const may = S\.running && \(e\.tool === 'agent' \? e\.movable === true : !e\.tool && !e\.noBg && !waiting\);/);
});

test("V5 the files card's diff shows 10 lines, then Show all and Show less", () => {
  assert.match(PAGE, /\(open \? inlineDiffHTML\(f, k, true\) : ''\)/);
  assert.match(PAGE, /'Show all ' \+ n \+ ' lines' \+ \(card \? ' ⌄' : ''\)/);
  assert.match(PAGE, /'Show less' \+ \(card \? ' ⌃' : ''\)/);
  assert.match(PAGE, /on\('\[data-sfd-all\]', 'click'/);
  assert.match(CSS, /\.cd-idiff-card\.is-long:not\(\.is-all\) \.cd-sfd \{ max-height: 240px; overflow: hidden; \}/);
});

test("V6 the Files root is the repository's name", () => {
  const src = grab("  function filesRootName(p)", "  const NL_CARET");
  const f = new Function(src + "; return filesRootName;")();
  assert.equal(f({ folder: "/Users/c/.coder/repos/cristiananias7__tourapp" }), "tourapp");
  assert.equal(f({ folder: "/Users/c/.coder/worktrees/cristiananias7__tourapp/abc123" }), "tourapp");
  assert.equal(f({ folder: "/Users/c/work/shop/" }), "shop");
});

test("V7 the right-hand group is pushed right by a spacer", () => {
  assert.match(PAGE, /'<span class="cd-head-sp" aria-hidden="true"><\/span>' \+[^\n]*\n\s*envPillHTML\(p\)/);
  assert.match(CSS, /\.cd-head > \.cd-head-sp \{ flex: 1 1 auto;[^}]*margin-left: auto; \}/);
});

test("V8 the chips under the box wrap when a pane is open", () => {
  assert.match(CSS, /\.cd-composewrap \.cd-picks \{ flex-wrap: wrap;/);
  assert.match(CSS, /#gfApp\.has-pane \.cd-composewrap \.cd-picks > :is\(\.cd-ghline, \.cd-dir-wrap\) \{ flex: 1 0 100%;/);
});

test("V9 the new-chat box takes attachments", () => {
  const nl = grab("  function newLocalHTML()", "  async function nlSend(");
  assert.match(nl, /id="cdNlForm">' \+ boxAttHTML\(\)/);
  assert.match(nl, /id="cdAttach"/);
  assert.match(nl, /id="cdFile"/);
  assert.match(PAGE, /on\('#cdNlIn', 'paste'/);
  assert.match(PAGE, /chat = S\.phase === 'pick' \? null : S\.project,[\s\S]*?if \(!chat \|\| chat\.where === 'local'\) \{\n\s*const data = await readB64\(f\);/);
  assert.match(PAGE, /on\('#cdAttach', 'click', \(e\) => \{ if \(window\.gfPlus && !S\.glOff\) window\.gfPlus\.open\(/);
  const send = grab("  async function nlSend(", "  // TRUST THIS FOLDER?");
  assert.match(send, /boxText\(/);
  assert.match(PAGE, /S\.nlPending = \{ text, at: Date\.now\(\), pics: S\.pics \|\| \[\], attach: S\.attach \|\| \[\],/);
  assert.match(CSS, /#gfApp \.cd-nl-form > \.cd-boxatt/);
});

test("V10 a sent message shows its attachments as chips, only the words in the bubble", () => {
  const src = grab("  const PASTE_SENT = new Map();", "  function boxText(v)");
  const { PASTE_SENT, userPastes } = new Function("const GLOOPY = false;" + src + "; return { PASTE_SENT, userPastes };")();
  const paste = Array.from({ length: 30 }, (_, i) => "--c" + i + ": #fff;").join("\n");
  assert.deepEqual(userPastes("Use these" + "\n\n" + paste), { text: "Use these" + "\n\n" + paste, pastes: [] });
  PASTE_SENT.set(paste, 0);
  assert.deepEqual(userPastes("Use these" + "\n\n" + paste), { text: "Use these", pastes: [paste] });
  assert.match(PAGE, /data-upeek-paste="' \+ esc\(String\(PASTE_SENT\.has\(t\) \? PASTE_SENT\.get\(t\) : ''\)\)/);
  assert.match(PAGE, /on\('\[data-upeek-paste\]', 'click'/);
  assert.match(PAGE, /u\.thumbs = S\.localThumbs\.urls; u\.images = u\.images \|\| u\.thumbs\.length;/);
});
