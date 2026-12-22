// THE CHANGES AND FILES PANES AND THE TERMINAL IN THE REAL PAGE (2026-12-22; docs/features/settings-accounts-updates.md): every kind of
// change, a thousand files, answers that come late, two chats' folders, the terminal's tabs, both themes. SAC_SHOTS=<folder> saves pictures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium, skip, site, A, B } from "./changes-terminal-harness.mjs";
const shot = (p, n) => (process.env.SAC_SHOTS ? p.screenshot({ path: join(process.env.SAC_SHOTS, n) }) : null);
const run = async (o, f) => { const b = await chromium.launch(); try { const s = await site(b, o); await f(s); assert.deepEqual(s.errors, []); } finally { await b.close(); } };
const KINDS = `{ ok: true, git: true, branch: 'main', base: 'main', repo: '', files: [
  { path: 'src/new name.js', from: 'src/old name.js', status: 'R', add: 0, del: 0, patch: 'diff --git a/x b/x\\nsimilarity index 100%\\nrename from src/old name.js\\nrename to src/new name.js\\n' },
  { path: 'gone.txt', status: 'D', add: 0, del: 1, patch: 'diff --git a/x b/x\\n--- a/x\\n+++ /dev/null\\n@@ -1 +0,0 @@\\n-bye' },
  { path: 'pic.png', status: 'M', add: 0, del: 0, binary: true, patch: '' },
  { path: 'empty.txt', status: 'A', add: 0, del: 0, patch: '' },
  { path: 'run.sh', status: 'M', add: 0, del: 0, patch: 'diff --git a/run.sh b/run.sh\\nold mode 100644\\nnew mode 100755\\n' },
  { path: 'huge.txt', status: 'M', add: 60000, del: 1, big: true, patch: '' },
  { path: 'end.txt', status: 'M', add: 1, del: 1, cut: true, patch: 'diff --git a/x b/x\\n--- a/x\\n+++ b/x\\n@@ -1 +1 @@\\n-a\\n\\\\ No newline at end of file\\n+b\\n\\\\ No newline at end of file' }] }`;

test("CT1 each kind of change says what it is: renamed from where, deleted, not text, empty, only its permissions, too long", skip, () => run({ desk: `{ changes: async () => (${KINDS}) }` }, async ({ p, open }) => {
  await open("local-one"); await p.click("#cdChgBtn"); await p.waitForSelector(".cd-chg-tog");
  for (let i = 0; i < 7; i++) await p.locator(".cd-chg-tog").nth(i).click();
  const notes = await p.$$eval(".cd-chg-note", (l) => l.map((x) => x.textContent));
  assert.deepEqual(notes, ["Renamed from src/old name.js.", "This file was deleted.", "This file isn’t text, so its changes can’t be shown.", "An empty file.", "Only its permissions changed.", "Its changes are too long to show here.", "Only the first part is shown."]);
  assert.equal(await p.$$eval(".cd-chg-tog", (l) => l.length), 7); assert.equal(await p.evaluate(() => window.CoderView._state.desk.chg.files.find((f) => f.path === "empty.txt").rows.length), 0, "an empty file has no made-up line");
  const pane = await p.textContent("#cdSidePane, .cd-sp");
  assert.doesNotMatch(pane, /No lines to show/); assert.match(pane, /bye/); assert.doesNotMatch(pane, /No newline at end/);
  assert.equal(await p.$$eval('.cd-chg-go[data-dk-f="gone.txt"]', (l) => l.length), 0, "a deleted file can't be opened in Files");
  await shot(p, "changes-kinds.png");
}));

test("CT2 2,000 changed files are drawn fast, with the true count", skip, () => run({ desk: `{ changes: async () => ({ ok: true, git: true, branch: 'main', base: 'main', more: 5, files: Array.from({ length: 2000 }, (_, i) => ({ path: 'f/' + i + '.txt', status: 'M', add: 100, del: 100, patch: 'diff --git a/x b/x\\n--- a/x\\n+++ b/x\\n@@ -1,100 +1,100 @@\\n' + Array.from({ length: 200 }, (_, k) => (k < 100 ? '-' : '+') + 'line ' + k).join('\\n') })) }) }` }, async ({ p, open }) => {
  await open("local-one"); const t = Date.now();
  await p.click("#cdChgBtn"); await p.waitForFunction(() => document.querySelectorAll(".cd-chg-tog").length === 2000);
  assert.ok(Date.now() - t < 8000, "drawn in " + (Date.now() - t) + " ms");
  const ms = await p.evaluate(() => { const t0 = performance.now(); document.querySelector(".cd-chg-tog").click(); return performance.now() - t0; });
  assert.ok(ms < 1500, "one opened in " + Math.round(ms) + " ms");
  assert.match(await p.textContent(".cd-sp"), /2005 files[\s\S]*Showing the first 2000 of 2005 files\./);
}));

test("CT3 a slow answer for the chat before never shows in this one (Changes, the file list, a file)", skip, () => run({ desk: `{
  changes: (o) => new Promise((ok) => setTimeout(() => ok({ ok: true, git: true, branch: 'main', base: 'main', files: [{ path: o.folder.endsWith('one') ? 'ONE.txt' : 'TWO.txt', status: 'M', add: 1, del: 0, patch: '@@ -0,0 +1 @@\\n+x' }] }), o.folder.endsWith('one') ? 1200 : 50)),
  filesList: (o) => new Promise((ok) => setTimeout(() => ok({ files: o.folder.endsWith('one') ? ['a.txt', 'slow.txt', 'fast.txt'] : ['b.txt'], cut: false }), o.folder.endsWith('one') && window.__slow ? 1200 : 20)),
  fileRead: (o) => new Promise((ok) => setTimeout(() => ok({ ok: true, binary: false, text: 'text of ' + o.file, lines: 1 }), o.file === 'slow.txt' ? 900 : 20)) }` }, async ({ p, open }) => {
  await open("local-one"); await p.click("#cdChgBtn"); await open("local-two"); await p.click("#cdChgBtn");
  await p.waitForSelector('.cd-chg-tog >> text=TWO.txt'); await p.waitForTimeout(1500);
  assert.doesNotMatch(await p.textContent(".cd-sp"), /ONE\.txt/);
  await open("local-one"); await p.click("#cdFlBtn"); await p.click('[data-dk="file"][data-dk-f="slow.txt"]'); await p.waitForTimeout(100);
  await p.evaluate(() => { const b = document.querySelector('[data-dk="file"][data-dk-f="fast.txt"]') || document.querySelector('[data-dk="back"], [data-dk="fl-back"]'); b.click(); });
  await p.waitForTimeout(100);
  await p.evaluate(() => { const b = document.querySelector('[data-dk="file"][data-dk-f="fast.txt"]'); if (b) b.click(); });
  await p.waitForTimeout(1300);
  assert.match(await p.evaluate(() => { const f = window.CoderView._state.desk.fl; return f.file + ": " + (f.view && f.view.text); }), /^fast\.txt: text of fast\.txt$/);
  await p.evaluate(() => { window.__slow = true; });
  await p.click("#cdFlBtn"); await p.click("#cdFlBtn"); await open("local-two"); await p.click("#cdFlBtn"); await p.waitForTimeout(1500);
  assert.deepEqual(await p.evaluate(() => window.CoderView._state.desk.fl.list), ["b.txt"]);
}));

test("CT4 the file list is read again when Files opens, and a list that failed once is not stuck", skip, () => run({ desk: `{ filesList: async () => { window.__n = (window.__n || 0) + 1; if (window.__n === 1) throw new Error("Error invoking remote method 'x': Error: The disk is busy."); return { files: window.__n > 2 ? ['a.txt', 'made.txt'] : ['a.txt'], cut: false }; } }` }, async ({ p, open }) => {
  await open("local-one"); await p.click("#cdFlBtn"); await p.waitForFunction(() => /The disk is busy/.test(document.querySelector(".cd-sp").textContent));
  await p.click("#cdFlBtn"); await p.click("#cdFlBtn"); await p.waitForSelector('[data-dk-f="a.txt"]'); assert.doesNotMatch(await p.textContent(".cd-sp"), /busy/);
  await p.click("#cdFlBtn"); await p.click("#cdFlBtn"); await p.waitForSelector('[data-dk-f="made.txt"]');
}));

test("CT5 a file in another encoding opens to read, not to edit", skip, () => run({ desk: `{ filesList: async () => ({ files: ['old.txt'], cut: false }), fileRead: async () => ({ ok: true, binary: false, text: 'caf\\ufffd', lines: 1, other: true }) }` }, async ({ p, open }) => {
  await open("local-one"); await p.click("#cdFlBtn"); await p.click('[data-dk-f="old.txt"]'); await p.waitForFunction(() => /caf/.test(document.querySelector(".cd-sp").textContent));
  assert.equal(await p.locator(".cd-fe-ta").count(), 0); // (a number, not the element: a failed comparison of the element itself prints it whole, gigabytes)
}));

const calls = (p, k) => p.evaluate((k) => window.__calls.filter((c) => c[0] === k).map((c) => c[1]), k);
test("CT6 the terminal: another chat's folder has its own tabs, and the first one's shells go on and come back with their text", skip, () => run({}, async ({ p, open }) => {
  await open("local-one"); await p.click("#cdTermBtn"); await p.waitForFunction(() => window.__calls.some((c) => c[0] === "start")); await p.waitForTimeout(200);
  const one = (await calls(p, "start"))[0]; assert.equal(one.folder, A);
  await p.evaluate((id) => window.__term({ id, data: "server running on 3000", exit: null }), one.id);
  await open("local-two"); await p.click("#cdTermBtn"); await p.waitForFunction(() => window.__calls.filter((c) => c[0] === "start").length === 2); await p.waitForTimeout(200);
  assert.equal((await calls(p, "start"))[1].folder, B); assert.deepEqual(await calls(p, "stop"), [], "nothing was stopped");
  assert.equal(await p.$$eval(".cd-tp-tab", (l) => l.length), 1);
  assert.doesNotMatch(await p.$$eval(".cd-tp-x", (l) => l.filter((x) => x.offsetParent).map((x) => x.textContent).join("")), /3000/);
  await p.evaluate((id) => window.__term({ id, data: "\r\nstill here", exit: null }), one.id); // (while its chat is not on screen)
  await open("local-one"); await p.click("#cdTermBtn"); await p.waitForTimeout(300);
  assert.equal((await calls(p, "start")).length, 2, "the same shell, not a new one");
  assert.match(await p.evaluate((id) => { const b = window.CoderView._state.desk.term.tabs.find((t) => t.id === id).xt.buffer.active; return [0, 1, 2].map((i) => b.getLine(i).translateToString(true)).join("|"); }, one.id), /server running on 3000\|still here/);
}));

test("CT7 a tab closed before its shell has started leaves no shell running", skip, () => run({ desk: `{ termStart: async (o) => { window.__calls.push(['start', o]); await new Promise((r) => setTimeout(r, 700)); window.__calls.push(['up', o]); return { ok: true }; } }` }, async ({ p, open }) => {
  await open("local-one"); await p.click("#cdTermBtn"); await p.waitForFunction(() => window.__calls.some((c) => c[0] === "start"));
  await p.waitForTimeout(900); await p.click("#cdTermAdd"); await p.waitForFunction(() => window.__calls.filter((c) => c[0] === "start").length === 2); // (one tab alone has no ×)
  const id = (await calls(p, "start"))[1].id;
  await p.click('[data-ttx="' + id + '"]'); await p.waitForTimeout(1100);
  const order = (await p.evaluate(() => window.__calls)).filter((c) => c[1].id === id).map((c) => c[0]);
  assert.equal(order.at(-1), "stop", order.join(" ")); assert.ok(order.indexOf("up") < order.lastIndexOf("stop"));
}));

test("CT8 many tabs, each its own shell; closing the middle one keeps the others; a shell that ends says so", skip, () => run({}, async ({ p, open }) => {
  await open("local-one"); await p.click("#cdTermBtn"); await p.waitForFunction(() => window.__calls.some((c) => c[0] === "start"));
  for (let i = 0; i < 11; i++) await p.evaluate(() => document.querySelector('#cdTermAdd').click());
  await p.waitForFunction(() => window.__calls.filter((c) => c[0] === "start").length === 12); await p.waitForTimeout(300);
  const ids = (await calls(p, "start")).map((c) => c.id); assert.equal(new Set(ids).size, 12);
  await p.evaluate((id) => document.querySelector('[data-ttx="' + id + '"]').click(), ids[5]);
  assert.deepEqual((await calls(p, "stop")).map((c) => c.id), [ids[5]]); assert.equal(await p.$$eval(".cd-tp-tab", (l) => l.length), 11);
  await p.evaluate((id) => window.__term({ id, data: "", exit: 0 }), ids[2]); await p.waitForTimeout(150);
  assert.match(await p.evaluate((id) => { const b = window.CoderView._state.desk.term.tabs.find((t) => t.id === id).xt.buffer.active; return Array.from({ length: 5 }, (_, i) => b.getLine(i).translateToString(true)).join(" "); }, ids[2]), /The shell ended/);
  assert.equal(await p.evaluate(() => { const b = document.querySelector("#cdTermTabs").getBoundingClientRect(), o = document.querySelector("#cdTermTabs .cd-tp-tab.on").getBoundingClientRect(); return o.left >= b.left - 1 && o.right <= b.right + 1; }), true, "the tab on show is in sight");
  await shot(p, "terminal-many-tabs.png");
}));

test("CT9 a long paste goes whole to the shell", skip, () => run({}, async ({ p, open }) => {
  await open("local-one"); await p.click("#cdTermBtn"); await p.waitForFunction(() => window.__calls.some((c) => c[0] === "start")); await p.waitForTimeout(200);
  await p.evaluate(() => { const t = window.CoderView._state.desk.term; t.tabs[0].xt.paste("x".repeat(300000) + "END"); });
  await p.waitForFunction(() => window.__calls.filter((c) => c[0] === "input").map((c) => c[1].data).join("").replace(/\u001b\[20[01]~/g, "").length === 300003);
}));

test("CT10 in Dark the terminal's screen is dark, and follows a change of theme", skip, () => run({ theme: "dark" }, async ({ p, open }) => {
  await open("local-one"); await p.click("#cdTermBtn"); await p.waitForFunction(() => window.__calls.some((c) => c[0] === "start")); await p.waitForTimeout(300);
  const id = (await calls(p, "start"))[0].id; await p.evaluate((id) => window.__term({ id, data: "ana@mac one % npm test\r\n\u001b[32m12 passed\u001b[0m\r\nana@mac one % ", exit: null }), id); await p.waitForTimeout(200);
  const bg = () => p.evaluate(() => window.CoderView._state.desk.term.tabs[0].xt.options.theme.background);
  await shot(p, "terminal-dark.png");
  assert.equal(await bg(), "#252525");
  await p.evaluate(() => window.gfTheme.set("light")); await p.waitForTimeout(100); assert.equal(await bg(), "#ffffff");
}));
