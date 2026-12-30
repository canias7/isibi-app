// THE CLEANUP OF 2026-12-13 (docs/owner-notes.md): the dark fixes and the old words, pinned.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { darkColor } from "../make-dark-css.mjs";

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const JS = read("../public/coder.js"), CSS = read("../public/coder.css"), DARK = read("../public/coder-dark.css"), DOCS = read("../public/docs.html");
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");

test("CL1 dark: the dim layer behind a dialog stays dark, and a small see-through dark button is left as it was", () => {
  assert.equal(darkColor("rgba(20,20,19,.35)", "bg"), "rgba(0, 0, 0, 0.55)");
  assert.equal(darkColor("rgba(0, 0, 0, 0.25)", "bg"), "rgba(0, 0, 0, 0.45)");
  assert.match(darkColor("rgba(0, 0, 0, 0.6)", "bg"), /^rgba\(2\d\d, 2\d\d, 2\d\d, 0\.6\)$/, "a stronger dark surface still turns light");
  assert.match(darkColor("rgba(0, 0, 0, 0.05)", "bg"), /^rgba\(2\d\d, 2\d\d, 2\d\d, 0\.05\)$/, "a faint hover tint still turns light");
  for (const sel of [".cd-sure", "#gfApp .cd-mcp-wrap", "#gfApp .cd-sc-form-wrap", "#gfApp .cd-bgp-back, #gfGloopyApp .cd-bgp-back", ":is(#gfApp, .gfs-host) .gfs-wrap"]) {
    const m = new RegExp("^" + sel.replace(/[.#()]/g, "\\$&") + " \\{ background: (rgba\\([^)]*\\)) \\}", "m").exec(DARK);
    assert.ok(m, sel + " has a dark rule");
    assert.match(m[1], /^rgba\(0, 0, 0, 0\.[45]\d?\)$/, sel + ": " + m[1]);
  }
});

test("CL2 dark: the running step's words keep their shape (no background shorthand), and an off switch can be seen", () => {
  assert.match(CSS, /#gfApp \.cd-sf-sh \{ background-image: linear-gradient\([^)]*\); background-size: 250% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;/);
  const sh = DARK.split("\n").filter((l) => l.startsWith("#gfApp .cd-sf-sh {"));
  assert.ok(sh.length >= 2);
  for (const l of sh) assert.doesNotMatch(l, /background:/, "the shorthand would reset background-clip: " + l);
  assert.match(DARK, /#gfApp \.cd-switch, input\.cd-switch\[type="checkbox"\], \.cx-switch span \{ background: #6c6c6c; \}/);
  assert.match(DARK, /#gfApp \.cd-switch::after, input\.cd-switch\[type="checkbox"\]::after, \.cx-switch span::after \{ background: #f1f1f1; \}/);
  assert.match(DARK, /#gfApp \.cd-switch:checked::after, input\.cd-switch\[type="checkbox"\]:checked::after, \.cx-switch input:checked \+ span::after \{ background: #252525; \}/);
});

// (MANUAL IS BACK, the owner 2026-12-15: the schedule form offers Manual, Plan and Auto. This test held, from 2026-12-13,
// that it offered no Manual; it now holds the new form and keeps the other checks.)
test("CL3 words: the schedule form offers Manual, Plan and Auto; Remote Control's chats start in Auto; Permissions, not the Tools page; no code names in General", () => {
  const page = noComments(JS);
  assert.match(page, /const LSC_FORM_MODES = \[\['default', 'Manual'\], \['plan', 'Plan'\], \['auto', 'Auto'\]\];/, "Manual is still sent as 'default'");
  assert.match(page, /Chats with Remote Control on start in Auto\./);
  assert.doesNotMatch(page, /start in Manual|chats in Manual/);
  assert.doesNotMatch(page, /Tools page/, "the page is called Permissions");
  assert.doesNotMatch(page, /More, then Tools/);
  for (const code of ["(syncAccountPlugins)", "(showClearContextOnPlanAccept)", "(bashEditDiffEnabled)", "(skillListingMaxDescChars)", "(autoSubmit)", "CODER_MAX_MCP_OUTPUT_TOKENS on the computer"]) assert.equal(page.includes(code), false, code);
  // The agent's cards say the same.
  for (const f of ["coder-perms.mjs", "coder-toolsearch.mjs", "coder-toolchoices.mjs"]) {
    const said = [...noComments(read("../container/" + f)).matchAll(/"[^"\n]*Tools page[^"\n]*"/g)].map((m) => m[0]);
    assert.deepEqual(said, [], f);
  }
});

test("CL4 the guide: no setting named after the reference product, and no gear's menu", () => {
  assert.doesNotMatch(DOCS, /CLAUDE_CODE_/);
  assert.doesNotMatch(DOCS, /gear's menu/);
  assert.match(DOCS, /In the sidebar, <b>Plugins<\/b>, then <b>Connectors<\/b> at the top\./);
  assert.match(DOCS, /<code>CODER_FILE_READ_MAX_OUTPUT_TOKENS<\/code>/);
});

test("CL5 the owner's notes: this month in docs/owner-notes.md, earlier months in docs/owner-notes/", () => {
  const notes = read("../../docs/owner-notes.md");
  assert.match(notes, /Earlier months are in\s+\[`docs\/owner-notes\/`\]/);
  const heads = [...notes.matchAll(/^## (\d{4}-\d{2})-\d{2}/gm)].map((m) => m[1]);
  assert.ok(heads.length > 0);
  assert.equal(heads.includes("2026-11"), false, "November is in the archive");
  assert.match(notes, /^## Waiting on you/m, "the owner's to-do list stays in the main file");
  const dir = new URL("../../docs/owner-notes/", import.meta.url);
  assert.ok(existsSync(dir));
  for (const f of readdirSync(dir)) {
    assert.match(f, /^\d{4}-\d{2}\.md$/);
    assert.equal(heads.includes(f.slice(0, 7)), false, "a month is in one place only: " + f);
    const months = new Set([...read("../../docs/owner-notes/" + f).matchAll(/^## (\d{4}-\d{2})-\d{2}/gm)].map((m) => m[1]));
    assert.deepEqual([...months], [f.slice(0, 7)], f);
  }
});
