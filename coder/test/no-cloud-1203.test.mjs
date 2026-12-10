// 2026-12-03 (owner): no GitHub wall, and nothing from the cloud in the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const page = fs.readFileSync(new URL('../public/coder.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
test('NC1: load() no longer stops at the GitHub wall', () => {
  assert.doesNotMatch(page, /if \(!g\.data\.connected\) \{ S\.phase = 'connect'; return draw\(\); \}/);
});
test('NC2: the old cloud Repositories page and its Connect card are gone (2026-12-04); the local Repositories page came back 2026-12-10 (repos-page-1210)', () => {
  assert.doesNotMatch(page, /drawRepos|reposConnect|id="cdReposConnect"/);
});
test('NC3: no Cloud/Local switch or paused note on the new-chat screen', () => {
  assert.doesNotMatch(page, /Cloud chats are paused\. Use Local mode/);
  assert.doesNotMatch(page, /playFig\(\) \+ whereHTML\(\)/);
});
test('NC4: Recents no longer says Connect GitHub to start', () => {
  assert.doesNotMatch(page, /'Connect GitHub to start\.'/);
});
test('NC5: no Cloud scheduled tasks, cloud group, cloud badge; Gloopy tab hidden', () => {
  assert.doesNotMatch(page, /Cloud scheduled tasks<\/p>/);
  assert.doesNotMatch(page, /cd-nl-group">Cloud/, "the env menu's Cloud group is deleted, not only switched off (2026-12-03)");
  assert.doesNotMatch(page, /☁ Cloud' \+ LOCK_IC/);
  assert.match(html, /data-agent="gloopy" hidden/);
});

test("NC6 the terminal is a light panel on the right with Terminal, +, ⋯, ⤢ and ✕ (like the reference app)", async () => {
  const { readFileSync } = await import("node:fs");
  const js = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), css = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
  for (const id of ["cdTermAdd", "cdTermMore", "cdTermBig", "cdTermClose", "cdTermPop"]) assert.match(js, new RegExp('id="' + id + '"'));
  assert.match(css, /#gfApp\.has-term \{ padding-right: var\(--term-w/);
  assert.match(js, /background: '#ffffff'/);
});
