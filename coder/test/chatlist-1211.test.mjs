// THE CHAT LIST AND SIDEBAR FIXES (2026-12-11, found live in the desktop app, local chats):
//   CL1  A new chat joins Recents as its first message is sent, titled from it (joinRecents), even when it was not in the list.
//   CL2  The row's ⋯ menu: Rename, Pin, a line and Delete (Delete goes through removeChat, which asks first).
//   CL3  Archiving the open chat opens a new chat; archive itself stays one click.
//   CL4  Search chats over Recents (Ctrl/Cmd+K), filtering by title.
//   CL5  The GitHub icon only for GitHub-workspace chats, never for a local folder chat with a repo.
//   CL6  The account menu opens from the name and avatar too, and has Sign out (the existing app.js flow).
//   CL7  "Are you sure?" dialogs: one at a time, closed on answer, and closed on navigation (page, chat, new chat).
//   CL8  The side panel's branch: only this chat's, and redrawn when it changes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const APP = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
const HTML = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/app.css", import.meta.url), "utf8");

// Pull one top-level arrow/function out of coder.js by its name, to run it on its own.
function grab(start, end) {
  const i = PAGE.indexOf(start); assert.ok(i >= 0, start);
  const j = PAGE.indexOf(end, i); assert.ok(j > i, end);
  return PAGE.slice(i, j);
}

test("CL1 a new chat joins Recents at once, titled from its first message", () => {
  const src = grab("  const firstTitle =", "  // AN EMPTY CHAT");
  const S = { projects: [{ id: "old", title: "Old" }], project: { id: "n1", title: "", where: "local" } };
  let drawn = 0;
  const entryOf = (m) => ({ id: m.id, title: m.title || "", where: m.where, empty: true });
  const fn = new Function("S", "entryOf", "drawSide", src + "; return joinRecents;")(S, entryOf, () => drawn++);
  fn(S.project, "  Fix the   login page\nplease ");
  assert.equal(S.projects[0].id, "n1");
  assert.equal(S.projects[0].empty, false);
  assert.equal(S.projects[0].title, "Fix the login page please");
  assert.equal(S.project.title, "Fix the login page please");
  assert.equal(drawn, 1);
  // Already listed and titled: kept.
  S.projects[0].title = "Named"; fn(S.project, "other");
  assert.equal(S.projects.filter((x) => x.id === "n1").length, 1);
  assert.equal(S.projects[0].title, "Named");
  // The local send uses it.
  assert.match(PAGE, /joinRecents\(p, bang \|\| \/\^\\\/\/\.test\(String\(text\)\.trim\(\)\) \? '' : text\);/);
});

test("CL2 the row menu has Rename, Pin, a line and Delete (owner, 2026-12-11; Archive left the menu; a cloud chat's has it again, 2026-12-24)", () => {
  assert.match(PAGE, /data-rename="' \+ esc\(x\.id\) \+ '">' \+ menuSign\('pen'\) \+ 'Rename<\/button>(?:' \+ \(isPrivateId\(x\.id\) \? '' : ')?<button type="button" role="menuitem" data-pin="' \+ esc\(x\.id\) \+ '">' \+ menuSign\('pin'\) \+ \(isPinned\(x\.id\) \? 'Unpin' : 'Pin'\) \+ '<\/button>(?:'\) \+ (?:\([^)]*window\.gfCloud(?:Env|Continue)[^)]*\([^)]*\) : ''\) \+ )*(?:\(isCloudChat\(x\) \? archItemHTML\(x\) : ''\) \+ )?')?<div class="gf-rowmenu-sep" role="separator"><\/div><button type="button" role="menuitem" class="gf-rowmenu-del" data-delete="/);
  assert.match(PAGE, /\[data-delete\]', 'click', \(e\) => \{ e\.stopPropagation\(\); S\.rowMenu = ''; drawSide\(\); removeChat\(/);
  assert.match(PAGE, /\[data-rename\]', 'click', \(e\) => \{ e\.stopPropagation\(\); renameChat\(/);
  assert.match(grab("  async function saveChatTitle(id, v, o = {})", "  // PINNED CHATS"), /method: 'POST', body: JSON\.stringify\(\{ title: t \}\)/);
  assert.match(grab("  async function removeChat(id)", "if (x.removing) return;"), /askSure\('Delete this chat\?', "This can't be undone\. "/);
});

test("CL3 archiving the open chat goes to a new chat, with no confirm", () => {
  const a = grab("  async function archiveChat(id, archived)", "  // WHAT CODER CHANGED");
  assert.doesNotMatch(a, /askSure/);
  assert.match(a, /if \(archived && S\.project && S\.project\.id === id && S\.phase === 'chat'\) showPicker\('new'\);/);
});

test("CL4 search chats filters Recents by title, Ctrl/Cmd+K focuses it", () => {
  // (A chat kept on another computer has no title here: it shows, and is found, by its folder's name. 2026-12-24.)
  assert.match(PAGE, /placeholder="Search chats"/);
  assert.match(PAGE, /const hit = \(x\) => !q \|\| String\(x\.title \|\| \(x\.kept && !x\.empty && x\.name\) \|\| 'New chat'\)\.toLowerCase\(\)\.includes\(q\);/);
  assert.match(PAGE, /filter\(\(x\) => !x\.archived && !x\.empty && hit\(x\) && !pins\.includes\(x\.id\)\)/);
  assert.match(PAGE, /No chats match “/);
  assert.match(PAGE, /\(e\.metaKey \|\| e\.ctrlKey\)[^\n]*'k'/);
  assert.match(CSS, /\.gf-search \{/);
});

test("CL5 the GitHub icon only for cloud chats on a repository; every chat on this computer is a folder chat", () => {
  const src = grab("  const rowKind = (x) => {", "  const kindIcon");
  const helper = grab("  function copyRepoOf(x) {", "  const NL_CARET = ");
  const rowKind = new Function(helper + src + "; return rowKind;")();
  assert.equal(rowKind({ where: "local", repo: "ana/shop", folder: "/Users/ana/shop" }).kind, "folder");
  assert.equal(rowKind({ where: "local", kind: "folder", repo: "ana/shop", folder: "/Users/ana/shop" }).kind, "folder");
  assert.equal(rowKind({ where: "local", kind: "github", repo: "ana/shop", folder: "/x" }).kind, "folder");
  assert.equal(rowKind({ where: "local", folder: "/Users/ana/.coder/repos/ana__shop" }).kind, "folder");
  assert.equal(rowKind({ repo: "ana/shop" }).kind, "github");
  assert.equal(rowKind({ where: "local", folder: "/Users/ana/.coder/chats/abc" }), null);
});

// (Since the settings screen, 2026-12-11: the name, the avatar and the gear open Settings at Profile, where Sign out is.)
test("CL6 the name opens the settings screen, whose Profile has Sign out", () => {
  assert.match(HTML, /id="gfEmail" role="button" tabindex="0" aria-label="Settings"/);
  assert.doesNotMatch(HTML, /id="gfOut"/);
  assert.match(APP, /\$\('gfEmail'\)\.addEventListener\('click', openSettings\)/);
  assert.match(APP, /\$\('gfMeAv'\)\.addEventListener\('click', openSettings\)/);
  assert.match(APP, /window\.gfSignOut = async \((?:o)?\) => \{\s*await \(window\.gfPhone \? window\.gfPhone\.signingOut\(\) : hush\(true\)\);[^\n]*\s*const done = await window\.Auth\.signOut\(\);/);
  // (The phone app stops its notifications first, 2026-12-24: a few seconds at most, and a failure there never keeps anyone signed in.)
  assert.match(readFileSync(new URL("../public/phone-app.js", import.meta.url), "utf8"), /const signingOut = \(\) => \(store\.get\(ON\) \? Promise\.race\(\[push\.off\(\)\.catch\(\(\) => \{\}\), new Promise\(\(ok\) => setTimeout\(ok, 3000\)\)\]\) : Promise\.resolve\(\)\);/);
});

test("CL7 'are you sure?' closes on answer, on a second one and on navigation", async () => {
  const src = grab("  const SURE_OPEN = new Set();", "  // NOTIFICATIONS ON THIS DEVICE");
  // A tiny stand-in for the DOM.
  const removed = [];
  const el = () => { const n = { children: [], className: "", append(...c) { n.children.push(...c); }, setAttribute() {}, remove() { removed.push(n); }, focus() {} }; return n; };
  const document = { createElement: el, body: { append() {} }, addEventListener() {}, removeEventListener() {} };
  const { askSure, sureCloseAll, SURE_OPEN } = new Function("document", "performance", src + "; return { askSure, sureCloseAll, SURE_OPEN };")(document, { now: () => 0 });
  const a = askSure("Disconnect X?", "t", "Disconnect");
  assert.equal(SURE_OPEN.size, 1);
  const b = askSure("Again?", "t", "Yes");
  assert.equal(await a, false, "a second dialog answers the first with no");
  assert.equal(SURE_OPEN.size, 1);
  sureCloseAll();
  assert.equal(await b, false);
  assert.equal(SURE_OPEN.size, 0);
  assert.equal(removed.length, 2, "both dialogs are gone from the page");
  // Navigation closes them.
  assert.match(PAGE, /P\.mount = \(wrap, hash, close\) => \{\s*if \(typeof sureCloseAll === 'function'\) sureCloseAll\(\);/);
  assert.match(PAGE, /P\.close = \(keepHash, home\) => \{\s*if \(typeof sureCloseAll === 'function'\) sureCloseAll\(\);/);
  assert.match(PAGE, /async function openProject\(id, own, known\) \{\s*navMark\(own\);[\s\S]{0,300}?stopPoll\(\);\s*keepDraft\(S, id\);\s*sureCloseAll\(\);/);
  assert.match(PAGE, /async function showPicker\(mode, own\) \{\s*navMark\(own\);(?:\s*\/\/[^\n]*)*\s*S\.openSeq = [^\n]*\n\s*sureCloseAll\(\);/);
  // Disconnect: nothing after the page closed; one already gone counts as disconnected.
  const pane = readFileSync(new URL("../public/mate-connectors.js", import.meta.url), "utf8"), gone = pane.slice(pane.indexOf("async function disconnect(c)"), pane.indexOf("const leave = ", pane.indexOf("async function disconnect(c)")));
  assert.match(gone, /ui\.ask\('Disconnect '[^\n]*\) \|\| !alive\(\)\) return;/);
  assert.match(gone, /r\.status !== 200 && r\.status !== 404/);
});

test("CL8 the side panel's branch is this chat's and follows changes", () => {
  assert.match(PAGE, /br = L && L\.id === p\.id && L\.changes && L\.changes\.branch;/);
  assert.match(PAGE, /if \(S\.lpr && S\.lpr\.id !== id\) S\.lpr = null;/);
  assert.match(PAGE, /sureCloseAll\(\); S\.lpr = null;/);
  assert.match(PAGE, /const brMoved = had && /);
  assert.match(PAGE, /if \(\(!lprPut\(\) \|\| brMoved\) && !\(look && S\.lpr\.open\)\) draw\(\);/);
});
