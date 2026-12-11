import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.CHGFILES2_SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const INST = "a".repeat(32);
const FOLDER = "/Users/ana/testingforclaude";
const NOTES = "# Tour\n\n- Apples are crisp.\n- Mangoes are juicy.\n- Oranges are citrus.\n\n## Notes\nPrices are per kilo.";
const desktop = (git) => `(() => { const ok = async () => ({ ok: true }); window.__opened = [];
  const files = { '.mcp.json': '{}', 'README.md': 'Hello', 'notes.md': ${JSON.stringify(NOTES)}, 'tour-data.csv': 'a,b', 'src/app.js': 'let a = 1;', 'pic.png': null };
  const many = Array.from({ length: 14 }, (_, i) => '+line ' + (i + 1));
  window.__writes = []; window.__revealed = []; window.__copied = []; window.__disk = null;
  try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t); } } }); } catch (e) {}
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'vscode', label: 'VS Code' }, { id: 'files', label: 'Finder' }], open: async (o) => { window.__opened.push(o); return { ok: true }; },
      fileWrite: async (o) => { window.__writes.push(o); if (!o.force && window.__disk !== null && window.__disk !== o.expect) return { ok: false, changed: true, file: o.file }; files[o.file] = o.text; window.__disk = null; return { ok: true, file: o.file }; },
      reveal: async (o) => { window.__revealed.push(o); return { ok: true }; },
      filesList: async () => ({ files: Object.keys(files).sort(), cut: false }),
      fileRead: async (o) => files[o.file] === null ? { ok: true, binary: true } : { ok: true, binary: false, text: files[o.file], lines: files[o.file].split('\\n').length, cut: false },
      changes: async () => (${git} ? { ok: true, git: true, branch: 'coder/local-eeuhj5', base: 'main', repo: 'canias7/testingforclaude', files: [
        { path: 'coder/public/coder.js', status: 'M', add: 2, del: 1, patch: 'diff --git a/x b/x\\n--- a/x\\n+++ b/x\\n@@ -1,2 +1,3 @@\\n one\\n-two\\n+TWO\\n+three' },
        { path: 'notes.md', status: 'A', add: 5, del: 0, patch: '@@ -0,0 +1,5 @@\\n+# Tour\\n+\\n+- Apples are crisp.\\n+- Mangoes are juicy.\\n+- Oranges are citrus.' },
        { path: 'docs/long.md', status: 'A', add: 14, del: 0, patch: '@@ -0,0 +1,14 @@\\n' + many.join('\\n') }] } : { ok: true, git: false, files: [] }),
      previewList: async () => ({ found: false, configurations: [], errors: [] }), paneBounds: ok, onPreview: () => {}, onBrowser: () => {}, onTerm: () => {}, onTermDock: () => {}, termStart: ok, termStop: ok, termResize: ok, termInput: ok },
    local: { envs: async () => [], info: async () => ({ computer: 'vm', computerId: '${INST}', platform: 'darwin', signedIn: true }), recent: async () => [{ path: '${FOLDER}', name: 'testingforclaude', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${INST}' }), start: ok, stop: ok,
      call: async (q) => { (window.__calls = window.__calls || []).push(JSON.stringify(q)); if (q.path.startsWith('/state')) return { status: 200, body: { running: false, events: [], next: 0 } }; if (q.path.startsWith('/bgstate')) return { status: 200, body: { ok: true, background: [], finished: [], running: false } }; return { status: 200, body: { ok: true } }; } } }; })();`;

async function site(browser, { git = true, repo = "", more = [] } = {}) {
  const LP = { id: "local-cf1", name: "testingforclaude", repo, title: "Make notes", base: repo ? "main" : "", branch: repo ? "coder/local-eeuhj5" : "", where: "local", computer: "vm", computerId: INST, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: "block" });
  await ctx.addInitScript("Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });" + desktop(git));
  const errors = [];
  const events = [{ type: "user", text: "Make notes.md", at: 1 },
    { type: "bash", id: "w1", tool: "write", path: FOLDER + "/notes.md", command: "notes.md", at: 2 },
    { type: "result", id: "w1", code: 0, change: { kind: "create", add: 5, del: 0, lines: ["+# Tour", "+", "+- Apples are crisp.", "+- Mangoes are juicy.", "+- Oranges are citrus."] }, at: 3 },
    { type: "done", text: "Done. I made `notes.md` with a heading.", at: 4 }, ...more];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-cf1";
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (m === "GET" && u.pathname === P) return j({ project: LP, events, messages: [], queue: [] });
      if (u.pathname.startsWith(P + "/")) return j({ ok: true, project: LP });
      const API = { "GET /api/coder/github": { connected: true, login: "ana" }, "GET /api/coder/github/repos": { repos: [] }, "GET /api/coder/projects": { projects: [{ ...LP }] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] } };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click('.gf-item[data-chat="local-cf1"]');
  await p.waitForSelector("#cdChgBtn", { timeout: 15000 });
  return { p, errors, ctx };
}
const sel = (p) => p.evaluate(() => ["cdTermBtn", "cdChgBtn", "cdBrBtn", "cdFlBtn"].filter((id) => document.getElementById(id).classList.contains("is-sel")));
const MSG = "Review comments:\n\n`coder/public/coder.js:2`\n> TWO\nSay why\nin a word\n\n`notes.md:3`\n> - Apples are crisp.\nBolder";
const typing = (p) => p.waitForFunction(() => document.activeElement && document.activeElement.id === "cdLcIn");
const shot = (p, n) => SHOTS ? p.screenshot({ path: join(SHOTS, n) }) : null;

// THE CHANGES AND FILES PANES, ROUND 2 (owner-approved 2026-12-12; the reference app's "Review changes with diff view" and
// "Open and edit files"): line comments in diffs sent as one message, editing a local chat's file with Auto save, and a
// file's right-click menu. CHGFILES2_SHOTS=<folder> saves lc-bar.png, fe-save.png, fctx.png.

test("CF2-1 line comments: + by a line, Enter adds a chip, × removes, they collect across files and the bar sends one message", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { repo: "canias7/testingforclaude" });
    await p.click("#cdChgBtn"); await p.waitForSelector(".cd-chg-row");
    await p.click('[data-dk="row"][data-dk-f="coder/public/coder.js"]');
    const row = '.cd-chg-row.is-open .cd-sfd-l[data-lc-ln="2"][data-lc-k="a"]';
    // (Read once the page's styles have loaded: before them, the computed value is empty.)
    await p.waitForFunction((sel) => { const b = document.querySelector(sel); return !!b && getComputedStyle(b).opacity !== "" && getComputedStyle(b).opacity !== "1"; }, row + " .cd-lc-add", { timeout: 15000 }).catch(() => {});
    assert.equal(await p.$eval(row + " .cd-lc-add", (b) => getComputedStyle(b).opacity), "0", "the + shows on hover only");
    await p.hover(row); assert.equal(await p.$eval(row + " .cd-lc-add", (b) => getComputedStyle(b).opacity), "1");
    await p.click(row + " .cd-lc-add"); await p.waitForSelector(".cd-lc-in");
    await typing(p);
    await p.keyboard.type("Say why"); await p.keyboard.press("Shift+Enter"); await p.keyboard.type("in a word"); console.log("DBG1", await p.evaluate(() => { const i = document.getElementById("cdLcIn"); return [i && i.value, document.activeElement && (document.activeElement.id || document.activeElement.className), document.querySelectorAll("#cdLcIn").length]; })); await p.keyboard.press("Enter"); console.log("DBG2", errors, await p.evaluate(() => [document.querySelector("#cdSidePane").hidden, document.querySelector("#cdSidePane").dataset.mode, document.querySelectorAll(".cd-chg-row.is-open").length, JSON.stringify(window.__lcd), document.querySelectorAll(".cd-lc-chip").length, !!document.getElementById("cdLcIn"), document.getElementById("cdIn") && document.getElementById("cdIn").value]));
    assert.deepEqual(await p.$$eval(".cd-lc-chip span", (c) => c.map((x) => x.textContent)), ["Say why\nin a word"]);
    assert.equal(await p.$(".cd-lc-in"), null);
    assert.equal(await p.textContent(".cd-lc-bar"), "1 commentSend to Coder ⌘↵");
    // A second one, removed with ×; a third on another file.
    await p.hover('.cd-chg-row.is-open .cd-sfd-l[data-lc-ln="1"]'); await p.click('.cd-chg-row.is-open .cd-sfd-l[data-lc-ln="1"] .cd-lc-add'); await typing(p);
    await p.keyboard.type("gone"); await p.keyboard.press("Enter");
    assert.equal(await p.textContent(".cd-lc-bar span"), "2 comments");
    await p.click('.cd-lc-chip:has-text("gone") [data-lc-del]');
    assert.equal(await p.textContent(".cd-lc-bar span"), "1 comment");
    await p.hover('.cd-chg-row.is-open .cd-sfd-l[data-lc-ln="2"][data-lc-k="d"]'); await p.click('.cd-chg-row.is-open .cd-sfd-l[data-lc-ln="2"][data-lc-k="d"] .cd-lc-add'); await typing(p);
    await p.keyboard.type("Esc closes"); await p.keyboard.press("Escape");
    assert.equal(await p.$(".cd-lc-in"), null);
    await p.click('[data-dk="row"][data-dk-f="notes.md"]');
    const n3 = '.cd-chg-row.is-open .cd-sfd[data-lc-file="notes.md"] .cd-sfd-l[data-lc-ln="3"]';
    await p.hover(n3); await p.click(n3 + " .cd-lc-add"); await typing(p); await p.keyboard.type("Bolder");
    await p.keyboard.press("Enter");
    await shot(p, "lc-bar.png");
    // Cmd+Enter sends both as one message, shown with file:line in mono; the comments clear.
    await p.keyboard.press("Meta+Enter");
    await p.waitForFunction(() => (window.__calls || []).some((c) => c.includes("Review comments")));
    assert.equal(await p.$(".cd-lc-bar"), null, "the comments clear");
    const sent = await p.evaluate(() => JSON.parse(window.__calls.find((c) => c.includes("Review comments"))));
    assert.ok(JSON.stringify(sent).includes(JSON.stringify(MSG).slice(1, -1)), "one message: " + JSON.stringify(sent).slice(0, 400));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("CF2-2 the message's words and the chat card's diff: comments from the files card, Send to Coder with the button", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { git: false });
    await p.click(".cd-sf-file"); await p.waitForSelector('.cd-sfd[data-lc-file="notes.md"]');
    const r = '.cd-sfd[data-lc-file="notes.md"] .cd-sfd-l[data-lc-ln="1"]';
    await p.hover(r); await p.click(r + " .cd-lc-add"); await typing(p); await p.keyboard.type("Shorter title"); await p.keyboard.press("Enter");
    assert.equal(await p.textContent('.cd-sfd[data-lc-file="notes.md"] .cd-lc-chip span'), "Shorter title");
    await p.click("#cdChgBtn"); await p.waitForSelector(".cd-lc-bar");
    await p.click("[data-lc-send]");
    await p.waitForFunction(() => (window.__calls || []).some((c) => c.includes("Review comments")));
    assert.ok((await p.evaluate(() => window.__calls.find((c) => c.includes("Review comments")))).includes(JSON.stringify("Review comments:\n\n`notes.md:1`\n> # Tour\nShorter title").slice(1, -1)));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("CF2-6 a comments message in the chat: each file:line in mono, its line quoted, then the comment", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { git: false, more: [{ type: "user", text: MSG, at: 5 }] });
    await p.waitForSelector(".cd-bubble-lc");
    assert.deepEqual(await p.$$eval(".cd-bubble-lc .cd-lc-m", (m) => m.map((x) => [x.querySelector("code").textContent, (x.querySelector(".cd-lc-q") || {}).textContent, x.querySelector(".cd-lc-t").textContent])),
      [["coder/public/coder.js:2", "TWO", "Say why\nin a word"], ["notes.md:3", "- Apples are crisp.", "Bolder"]]);
    assert.equal(await p.textContent(".cd-bubble-lc .cd-lc-mh"), "Review comments");
    assert.match(await p.$eval(".cd-bubble-lc code", (e) => getComputedStyle(e).fontFamily), /Geist Mono/);
    await shot(p, "lc-msg.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("CF2-3 editing: Auto save 800 ms after typing stops through the bridge; Changes reloads; ⋯ Auto save off shows Save and Cancel", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { git: false });
    await p.click("#cdFlBtn"); await p.click('[data-dk="file"][data-dk-f="notes.md"]'); await p.waitForSelector(".cd-fe-ta");
    assert.deepEqual(await p.$$eval(".cd-fv-l.is-add i", (l) => l.map((x) => x.textContent)), ["1", "2", "3", "4", "5"], "changed lines still tinted");
    await p.click(".cd-fe-ta"); await p.keyboard.press("ControlOrMeta+End"); await p.keyboard.type("\nMore.");
    assert.equal(await p.$$eval(".cd-fe .cd-fv-l", (l) => l.length), 9, "a row for the new line");
    await p.waitForTimeout(300); assert.equal((await p.evaluate(() => window.__writes)).length, 0, "not before 800 ms");
    await p.waitForFunction(() => window.__writes.length === 1, null, { timeout: 3000 });
    const w = (await p.evaluate(() => window.__writes))[0];
    assert.equal(w.file, "notes.md"); assert.equal(w.text, NOTES + "\nMore."); assert.equal(w.expect, NOTES); assert.equal(w.force, false);
    await p.waitForFunction(() => document.querySelector(".cd-fe-st").textContent === "Saved");
    assert.equal(await p.evaluate(() => document.activeElement.className), "cd-fe-ta", "still typing after the save");
    // Auto save off: Save and Cancel once the file changed.
    await p.click('[data-dk="fe-menu"]'); assert.equal(await p.getAttribute('[data-dk="fe-auto"]', "aria-checked"), "true");
    await p.click('[data-dk="fe-auto"]');
    assert.equal(await p.$('[data-dk="fe-save"]'), null);
    await p.click(".cd-fe-ta"); await p.keyboard.type("!");
    await p.waitForSelector('[data-dk="fe-save"]'); assert.ok(await p.$('[data-dk="fe-cancel"]'));
    await shot(p, "fe-save.png");
    await p.waitForTimeout(1000); assert.equal((await p.evaluate(() => window.__writes)).length, 1, "no auto save while it is off");
    await p.click('[data-dk="fe-cancel"]'); assert.equal(await p.$eval(".cd-fe-ta", (t) => t.value), NOTES + "\nMore.");
    await p.click(".cd-fe-ta"); await p.keyboard.type("?"); await p.click('[data-dk="fe-save"]');
    await p.waitForFunction(() => window.__writes.length === 2);
    assert.equal(await p.$('[data-dk="fe-save"]'), null);
    await p.click('[data-dk="fe-menu"]'); await p.click('[data-dk="fe-auto"]'); // (back on for the next tests)
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("CF2-4 changed on disk: the warning, Save over it forces, Discard my edits reloads; settings files are View only", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { git: false });
    await p.click("#cdFlBtn"); await p.click('[data-dk="file"][data-dk-f="README.md"]'); await p.waitForSelector(".cd-fe-ta");
    await p.evaluate(() => { window.__disk = "Changed elsewhere"; });
    await p.click(".cd-fe-ta"); await p.keyboard.press("ControlOrMeta+End"); await p.keyboard.type(" there");
    await p.waitForSelector(".cd-fe-warn", { timeout: 3000 });
    assert.equal(await p.textContent(".cd-fe-warn"), "This file changed on disk.Save over itDiscard my edits");
    await p.click('[data-dk="fe-over"]'); await p.waitForFunction(() => window.__writes.length === 2);
    assert.equal((await p.evaluate(() => window.__writes))[1].force, true);
    assert.equal(await p.$(".cd-fe-warn"), null);
    await p.evaluate(() => { window.__disk = "Changed again"; });
    await p.click(".cd-fe-ta"); await p.keyboard.type("!"); await p.waitForSelector(".cd-fe-warn", { timeout: 3000 });
    await p.click('[data-dk="fe-discard"]'); await p.waitForFunction(() => !document.querySelector(".cd-fe-warn") && document.querySelector(".cd-fe-ta"));
    assert.equal(await p.$eval(".cd-fe-ta", (t) => t.value), "Hello there", "the file as it is now");
    await p.click('[data-dk="file"][data-dk-f=".mcp.json"]'); await p.waitForSelector(".cd-fv-tag");
    assert.equal(await p.textContent(".cd-fv-tag"), "View only");
    assert.equal(await p.$(".cd-fe-ta"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("CF2-5 the right-click menu on a file in the Files tree, a Changes row and the chat: attach, Open in, Show in Finder, copy paths, Esc", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { repo: "canias7/testingforclaude" });
    await p.click("#cdFlBtn"); await p.waitForSelector('.cd-ft-row[data-dk-f="notes.md"]');
    await p.click('.cd-ft-row[data-dk-f="notes.md"]', { button: "right" }); await p.waitForSelector("#cdFileCtx");
    assert.deepEqual(await p.$$eval("#cdFileCtx > button, #cdFileCtx > .cd-fctx-subw > button", (b) => b.map((x) => x.textContent)), ["Attach as context", "Open in›", "Show in Finder", "Copy path", "Copy relative path"]);
    assert.deepEqual(await p.$eval("#cdFileCtx", (e) => { const c = getComputedStyle(e); return [c.borderTopLeftRadius, c.position]; }), ["10px", "fixed"]);
    await p.hover('[data-fx="open"]'); await p.waitForSelector('[data-fx="app"][data-fx-app="vscode"]');
    assert.deepEqual(await p.$$eval('[data-fx="app"]', (b) => b.map((x) => x.textContent)), ["VS Code"], "Finder is its own item");
    await shot(p, "fctx.png");
    await p.click('[data-fx="app"][data-fx-app="vscode"]');
    assert.deepEqual((await p.evaluate(() => window.__opened)).pop(), { folder: FOLDER, app: "vscode", file: "notes.md" });
    assert.equal(await p.$("#cdFileCtx"), null);
    await p.click('.cd-ft-row[data-dk-f="notes.md"]', { button: "right" }); await p.click('[data-fx="reveal"]');
    assert.deepEqual(await p.evaluate(() => window.__revealed), [{ folder: FOLDER, file: "notes.md" }]);
    await p.click('.cd-ft-row[data-dk-f="notes.md"]', { button: "right" }); await p.click('[data-fx="copy"]');
    await p.click('.cd-ft-row[data-dk-f="notes.md"]', { button: "right" }); await p.click('[data-fx="copy-rel"]');
    assert.deepEqual(await p.evaluate(() => window.__copied), [FOLDER + "/notes.md", "notes.md"]);
    await p.click('.cd-ft-row[data-dk-f="notes.md"]', { button: "right" }); await p.keyboard.press("Escape");
    assert.equal(await p.$("#cdFileCtx"), null);
    // A Changes row, then a file name in Coder's answer: Attach as context adds an @file tag to the box.
    await p.click("#cdChgBtn"); await p.waitForSelector(".cd-chg-row");
    await p.click('.cd-chg-h:has([data-dk-f="coder/public/coder.js"])', { button: "right" }); await p.click('[data-fx="attach"]');
    assert.equal(await p.$eval("#cdIn", (i) => i.value), "@coder/public/coder.js ");
    await p.click(".cd-done code, .cd-ai code", { button: "right" }); await p.waitForSelector("#cdFileCtx"); await p.click('[data-fx="attach"]');
    assert.equal(await p.$eval("#cdIn", (i) => i.value), "@coder/public/coder.js @notes.md ");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
