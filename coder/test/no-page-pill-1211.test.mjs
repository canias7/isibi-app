// NO PAGE SHORTCUT UNDER THE CHAT BOX (owner, 2026-12-11): the row under the box is for the repository and branch. A page
// the chat published opens from its card in the chat (Copy link, Open in chat), never from a chip under the box.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");

test("N1 after a page publish nothing page-shaped is drawn under the box: no pill, its list or its styles", () => {
  assert.doesNotMatch(JS, /pagePillHTML|pagePillOpen|cd-pagepill|data-pagepill-list/);
  assert.doesNotMatch(CSS + DARK, /cd-pagepill/);
  // Between the shell-mode line and the picks row (repository and branch) there is nothing else.
  assert.match(JS, /Tab completes<\/div>' \+\s*(?:\/\/[^\n]*\s*)*\(BOX\(\) \? '' : '<div class="cd-picks">'/);
});

test("N2 the page card in the chat stream keeps Copy link and Open in chat", () => {
  assert.match(JS, /data-page-copyid/);
  assert.match(JS, /data-page-win/);
  assert.match(JS, /cd-pagecard/);
});
