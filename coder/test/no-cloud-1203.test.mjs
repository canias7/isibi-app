// 2026-12-03 (owner): no GitHub wall, and nothing from the cloud in the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const page = fs.readFileSync(new URL('../public/coder.js', import.meta.url), 'utf8');
const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
test('NC1: load() no longer stops at the GitHub wall', () => {
  assert.doesNotMatch(page, /if \(!g\.data\.connected\) \{ S\.phase = 'connect'; return draw\(\); \}/);
});
test('NC2: Repositories shows a Connect card in the page, not the wall', () => {
  assert.match(page, /S\.reposConnect = true; return drawRepos\(\);/);
  assert.match(page, /id="cdReposConnect"/);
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
  assert.match(page, /\(false && envs\.length \? '<div class="cd-nl-group">Cloud/);
  assert.match(page, /\(false && p\.where === 'local'/);
  assert.match(html, /data-agent="gloopy" hidden/);
});
