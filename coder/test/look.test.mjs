// Coder's look, screen by screen like Claude Code (the owner, 2026-11-15, with Claude Code screenshots).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");

test("LK1 /permissions opens the Permission rules page (the mode menu it opened is gone since the one switch: test/auditfix-1204.test.mjs AX8 tries it), nothing is sent; Coder's mode menu has no rules line; the rules are in the gear menu", () => {
  const ui = read("coder.js"), html = read("index.html"), app = read("app.js");
  assert.match(ui, /if \(!GLOOPY && \/\^\\\/\(permissions\|allowed-tools\)\$\/i\.test\(text\)\) \{ boxEmpty\(\); showSetTools\(\); return; \}/);
  assert.match(ui, /\(GLOOPY \? '<div class="cd-modes-sep"><\/div><button type="button" class="cd-mode-rules" data-rules-open>Permission rules…<\/button>' : ''\)/);
  // (Since 2026-12-11 the rules are under the settings screen's Permissions (Tools, then Rules, 2026-12-13), not a gear menu.)
  assert.doesNotMatch(html + app, /gfRules/);
  // (Since 2026-12-17 the Permissions page is in the sidebar's More menu, not Settings: perm-sidebar-1217.)
  assert.match(ui, /const SIDE_MORE = \[\['permissions', 'Permissions', 'shield', \(\) => showSetTools\(\)\]\];/);
  assert.match(ui, /if \(!GLOOPY\) window\.addEventListener\('gf:rules', [^\n]*showSetTools\(/);
});

test("LK2 the quiet look is Coder's only (#gfApp): the mode menu's Mode title, plain words under the message box, one sidebar on wide screens", () => {
  const css = read("coder.css"), app = read("app.css");
  assert.match(css, /#gfApp \.cd-modes::before \{ content: "Mode";/);
  assert.match(css, /#gfApp \.cd-mode-btn svg \{ display: none; \}/);
  assert.match(app, /^\.gf-sidewrap \{ display: flex; flex-direction: column;/m);
});

test("LK3 connectors show their apps' own logos (Simple Icons, CC0), served from /logos; one without a logo keeps its letter", async () => {
  const { existsSync } = await import("node:fs");
  const ui = read("coder.js");
  const list = ui.match(/const CX_LOGOS = \[([^\]]+)\]/)[1].match(/'([a-z]+)'/g).map((x) => x.slice(1, -1));
  for (const n of list) assert.ok(existsSync(new URL("../public/logos/" + n + ".svg", import.meta.url)), n);
  assert.ok(!list.includes("vanta"), "no Vanta logo in the names' set (since 2026-12-15 its logo comes with the catalog entry)");
  // (2026-12-15: the catalog's own logo file first, SVG or PNG; the names' set for the rest; else the letter.)
  assert.match(ui, /\? '\/logos\/' \+ logo : !own && cxLogo\(name\) \? '\/logos\/' \+ cxLogo\(name\) : ''; if \(lg && !CX_BROKEN\.has\(lg\)\) return '<span class="cx-badge cx-logo"[^\n]*<img src="' \+ esc\(lg\) \+ '"/);
  assert.match(read("logos/LICENSE.txt"), /Simple Icons/);
});

test("LK4 /rewind (Claude Code's): no Rewind link above each message; /rewind opens a Rewind window listing your messages, newest first; picking one goes on to the usual rewind choices", () => {
  const ui = read("coder.js");
  assert.match(ui, /if \(!GLOOPY && \/\^\\\/\(rewind\|checkpoint\|undo\)\$\/i\.test\(text\)\) \{[^\n]*rewindPicker\(\); return; \}/);
  // (2026-12-12: a message just sent slides in once, cd-user-in: smooth-1212.)
  assert.match(ui, /'<div class="cd-user' \+ \(\(e\.pending \|\| e\.local\) && !e\.stay \? ' cd-user-in' : ''\) \+ '">' \+ \(mark && !GLOOPY && S\.rewindPick \? /);
  assert.doesNotMatch(ui, /S\.rewindPick = (true|!S\.rewindPick)/, "the links never come back");
  assert.match(ui, /await askPick\('Rewind', 'Restore the session to an earlier message\.', list\.reverse\(\)\);\n    if \(!pick\) return;\n    const qm = \/\^q:\/\.test\(pick\) \? marks\.find\(\(m\) => 'q:' \+ m\.qid === pick\) : null;\n    if \(qm\) rewind\(Number\(qm\.turn\), null, \{ qid: qm\.qid \}\); else rewind\(Number\(pick\)\);/);
});

test("LK5 typing / lists Coder's commands (Claude Code's list): /compact, /permissions, /rewind with a line each; ↑↓, Enter or Tab, a click, Esc", () => {
  const ui = read("coder.js");
  assert.match(ui, /const SLASH = \[\['\/add-dir', [^\]]+\], \['\/agents', [^\]]+\], \['\/autocompact', [^\]]+\], \['\/btw', [^\]]+\], \['\/bug', [^\]]+, \['share'\]\], \['\/clear', [^\]]+\]\], \['\/config', [^\]]+, \['settings'\]\], \['\/copy', [^\]]+\], \['\/compact', [^\]]+\], \['\/context', [^\]]+\], \['\/diff', [^\]]+\], \['\/design', [^\]]+\], \['\/design-sync', [^\]]+\], \['\/doctor', [^\]]+, \['checkup'\]\], \['\/effort', [^\]]+\], \['\/export', [^\]]+\], \['\/feedback', [^\]]+\], \['\/fork', [^\]]+\], \['\/goal', [^\]]+\], \['\/help', [^\]]+\], \['\/hooks', [^\]]+\], \['\/init', [^\]]+\], \['\/list-agents', [^\]]+, \['peers'\]\], \['\/loop', [^\]]+, \['proactive'\]\], \['\/memory', [^\]]+\], \['\/mcp', [^\]]+\], \['\/model', [^\]]+\], \['\/motion', [^\]]+\], \['\/output-style', [^\]]+\], \['\/permissions', [^\]]+\]\], \['\/plan', [^\]]+\], \['\/plugin', [^\]]+\], \['\/reload-skills', [^\]]+\], \['\/remote-control', [^\]]+, \['rc'\]\], \['\/rename', [^\]]+\], \['\/review', [^\]]+\]\], \['\/rewind', [^\]]+\]\], \['\/sandbox', [^\]]+\], \['\/scheduled', [^\]]+\]\], \['\/security-review', [^\]]+\], \['\/security-scan', [^\]]+\], \['\/skill-doctor', [^\]]+\], \['\/skills', [^\]]+\], \['\/slides', [^\]]+\], \['\/status', [^\]]+\], \['\/subtask', [^\]]+\]\], \['\/usage', [^\]]+, \['cost', 'stats'\]\], \['\/tasks', [^\]]+\]\], \['\/todos', [^\]]+\], \['\/team-onboarding', [^\]]+\], \['\/voice', [^\]]+\], \['\/whiteboard', [^\]]+\], \['\/workflows', [^\]]+\]\];/);
  assert.match(ui, /bgHTML\(\) \+ slashHTML\(\) \+ bangHTML\(\) \+ mentionHTML\(\) \+/);
  assert.match(ui, /if \(sl\.length && !whole && \(e\.key === 'Enter' \|\| e\.key === 'Tab'\)[^\n]*pickSlash\(/);
  assert.match(ui, /if \(\(sl\.length \|\| slashHTML\(\)\) && e\.key === 'Escape'\) \{ S\.slashOff = true;/);
  assert.match(ui, /on\('\[data-slash\]', 'mousedown', \(e\) => \{ e\.preventDefault\(\); pickSlash\(e\.currentTarget\.dataset\.slash\); \}\);/);
});

test("LK6 typing ! alone shows what it does (a line, like Claude Code's bash-mode hint); @ keeps listing the chat's files", () => {
  const ui = read("coder.js");
  assert.match(ui, /if \(GLOOPY \|\| !\/\^!\\s\*\$\/\.test\(S\.draft \|\| ''\)\) return '';/);
  assert.match(ui, /bgHTML\(\) \+ slashHTML\(\) \+ bangHTML\(\) \+ mentionHTML\(\) \+/);
  assert.match(ui, /const m = GLOOPY \? null : \/\(\^\|\\s\)@\(\[\\p\{L\}\\p\{N\}\\p\{M\}_\.\/:-\]\*\)\$\/u\.exec\(before\);/);
});

test("LK7 Coder's instructions open as the owner's general assistant (the owner, 2026-11-15: \"more like an assistant in general … don't eliminate any of the things that we have added\"), with HOW YOU HELP before HOW YOU TALK; every section kept", async () => {
  const A = await import("../container/coder-agent.mjs");
  const t = A.CODER_SYSTEM;
  assert.ok(t.startsWith("You are Coder, the owner's assistant. You help with whatever they ask"));
  assert.doesNotMatch(t, /a software developer working for the owner/);
  for (const h of ["HOW YOU WORK", "HOW YOU HELP", "HOW YOU TALK", "Scratchpad directory", "Git history is read-only", "API KEYS", "ask_user", "Treat what you learn about the owner"]) assert.ok(t.includes(h), h);
  assert.ok(t.indexOf("HOW YOU WORK") < t.indexOf("HOW YOU HELP") && t.indexOf("HOW YOU HELP") < t.indexOf("HOW YOU TALK"));
  assert.match(t, /Use tools only when the message needs them/);
});
