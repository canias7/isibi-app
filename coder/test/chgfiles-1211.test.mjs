// THE CHANGES AND FILES PANES OF A LOCAL CHAT (owner, 2026-12-11, mockups 49chg, 48A, 48B): top bar >_ · Changes · globe · Files,
// one pane at a time, selected look, Cmd/Ctrl+Shift+D and +F, Changes rows with the diff in place, ↗ and a file name in the
// answer open Files, the tree, search and one file whole. CHGFILES_SHOTS=<folder> saves chg-gh.png, files-folder.png, files-gh.png.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.CHGFILES_SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const INST = "a".repeat(32);
const FOLDER = "/Users/ana/testingforclaude";
const NOTES = "# Tour\n\n- Apples are crisp.\n- Mangoes are juicy.\n- Oranges are citrus.\n\n## Notes\nPrices are per kilo.";
const desktop = (git) => `(() => { const ok = async () => ({ ok: true }); window.__opened = [];
  const files = { 'README.md': 'Hello', 'notes.md': ${JSON.stringify(NOTES)}, 'tour-data.csv': 'a,b', 'src/app.js': 'let a = 1;', 'pic.png': null };
  const many = Array.from({ length: 14 }, (_, i) => '+line ' + (i + 1));
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'vscode', label: 'VS Code' }, { id: 'files', label: 'Finder' }], open: async (o) => { window.__opened.push(o); return { ok: true }; },
      filesList: async () => ({ files: Object.keys(files).sort(), cut: false }),
      fileRead: async (o) => files[o.file] === null ? { ok: true, binary: true } : { ok: true, binary: false, text: files[o.file], lines: files[o.file].split('\\n').length, cut: false },
      changes: async () => (${git} ? { ok: true, git: true, branch: 'coder/local-eeuhj5', base: 'main', repo: 'canias7/testingforclaude', files: [
        { path: 'coder/public/coder.js', status: 'M', add: 2, del: 1, patch: 'diff --git a/x b/x\\n--- a/x\\n+++ b/x\\n@@ -1,2 +1,3 @@\\n one\\n-two\\n+TWO\\n+three' },
        { path: 'notes.md', status: 'A', add: 5, del: 0, patch: '@@ -0,0 +1,5 @@\\n+# Tour\\n+\\n+- Apples are crisp.\\n+- Mangoes are juicy.\\n+- Oranges are citrus.' },
        { path: 'docs/long.md', status: 'A', add: 14, del: 0, patch: '@@ -0,0 +1,14 @@\\n' + many.join('\\n') }] } : { ok: true, git: false, files: [] }),
      previewList: async () => ({ found: false, configurations: [], errors: [] }), paneBounds: ok, onPreview: () => {}, onBrowser: () => {}, onTerm: () => {}, onTermDock: () => {}, termStart: ok, termStop: ok, termResize: ok, termInput: ok },
    local: { envs: async () => [], info: async () => ({ computer: 'vm', computerId: '${INST}', platform: 'darwin', signedIn: true }), recent: async () => [{ path: '${FOLDER}', name: 'testingforclaude', trusted: true }],
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${INST}' }), start: ok, stop: ok,
      call: async (q) => { if (q.path.startsWith('/state')) return { status: 200, body: { running: false, events: [], next: 0 } }; if (q.path.startsWith('/bgstate')) return { status: 200, body: { ok: true, background: [], finished: [], running: false } }; return { status: 200, body: { ok: true } }; } } }; })();`;

async function site(browser, { git = true, repo = "" } = {}) {
  const LP = { id: "local-cf1", name: "testingforclaude", repo, title: "Make notes", base: repo ? "main" : "", branch: repo ? "coder/local-eeuhj5" : "", where: "local", computer: "vm", computerId: INST, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: "block" });
  await ctx.addInitScript("Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });" + desktop(git));
  const errors = [];
  const events = [{ type: "user", text: "Make notes.md", at: 1 },
    { type: "bash", id: "w1", tool: "write", path: FOLDER + "/notes.md", command: "notes.md", at: 2 },
    { type: "result", id: "w1", code: 0, change: { kind: "create", add: 5, del: 0, lines: ["+# Tour", "+", "+- Apples are crisp.", "+- Mangoes are juicy.", "+- Oranges are citrus."] }, at: 3 },
    { type: "done", text: "Done. I made `notes.md` with a heading.", at: 4 }];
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

test("CF1 order >_ · Changes · globe · Files; one pane at a time with the selected look; Cmd+Shift+D and Cmd+Shift+F", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { repo: "canias7/testingforclaude" });
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll(".cd-head .cd-term-btn")].map((b) => b.id)), ["cdTermBtn", "cdChgBtn", "cdBrBtn", "cdFlBtn"]);
    await p.click("#cdChgBtn"); await p.waitForSelector("#cdSidePane:not([hidden]) .cd-chg-row");
    assert.deepEqual(await sel(p), ["cdChgBtn"]);
    assert.equal(await p.$eval("#cdChgBtn", (b) => getComputedStyle(b).backgroundColor), "rgb(230, 227, 222)");
    const st = await p.$eval("#cdSidePane", (e) => { const c = getComputedStyle(e); return [c.borderTopLeftRadius, c.backgroundColor, c.borderTopColor]; });
    assert.deepEqual(st, ["14px", "rgb(255, 255, 255)", "rgb(232, 229, 224)"]);
    await p.click("#cdFlBtn"); await p.waitForSelector('#cdSidePane[data-mode="files"]');
    assert.deepEqual(await sel(p), ["cdFlBtn"]);
    await p.click("#cdBrBtn"); assert.deepEqual(await sel(p), ["cdBrBtn"]);
    assert.equal(await p.evaluate(() => { const e = document.getElementById("cdSidePane"); return !e || e.hidden; }), true);
    await p.keyboard.press("Meta+Shift+D"); assert.deepEqual(await sel(p), ["cdChgBtn"]);
    await p.keyboard.press("Meta+Shift+F"); assert.deepEqual(await sel(p), ["cdFlBtn"]);
    await p.keyboard.press("Meta+Shift+F"); assert.deepEqual(await sel(p), []);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("CF2 Changes: count and +/−, Compare against, rows with A for new files, the diff in place with Show all, ↗ opens Files", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { repo: "canias7/testingforclaude" });
    await p.click("#cdChgBtn"); await p.waitForSelector(".cd-chg-row");
    assert.equal(await p.textContent(".cd-sp-head"), "Changes3 files+21−1×");
    assert.match(await p.textContent(".cd-sp-sub"), /testingforclaude\s*main → coder\/local-eeuhj5 ▾/);
    await p.click(".cd-sp-base"); assert.match(await p.textContent(".cd-sp-menu"), /Compare against.*main \(default branch\).*This chat only/);
    await p.click('[data-dk="base"][data-dk-v="chat"]');
    assert.equal(await p.$$eval(".cd-chg-row", (r) => r.length), 1, "this chat only: notes.md");
    await p.click(".cd-sp-base"); await p.click('[data-dk="base"][data-dk-v="default"]');
    const names = await p.$$eval(".cd-chg-row", (r) => r.map((x) => [x.querySelector(".cd-chg-n").textContent, x.querySelector(".cd-chg-n").classList.contains("is-new"), (x.querySelector(".cd-chg-d") || {}).textContent || "", x.querySelector(".cd-chg-c").textContent]));
    assert.deepEqual(names[0], ["coder.js", false, "coder/public", "+2−1"]);
    assert.deepEqual(names[1], ["notes.md", true, "", "A+5"]);
    await p.click('[data-dk="row"][data-dk-f="coder/public/coder.js"]');
    assert.deepEqual(await p.$$eval(".cd-chg-row.is-open .cd-sfd-l", (l) => l.map((x) => x.className + "|" + x.textContent)), ["cd-sfd-l|1one", "cd-sfd-l d|2−two", "cd-sfd-l a|2+TWO", "cd-sfd-l a|3+three"]);
    await p.click('[data-dk="row"][data-dk-f="docs/long.md"]');
    assert.equal(await p.textContent('.cd-chg-row:nth-child(3) .cd-idiff-all'), "Show all 14 lines");
    assert.equal(await p.$eval(".cd-chg-row:nth-child(3) .cd-sfd", (e) => getComputedStyle(e).maxHeight), "240px");
    await p.click(".cd-chg-row:nth-child(3) .cd-idiff-all");
    assert.equal(await p.$eval(".cd-chg-row:nth-child(3) .cd-sfd", (e) => getComputedStyle(e).maxHeight), "none");
    assert.equal(await p.textContent('.cd-chg-row:nth-child(3) .cd-idiff-all'), "Show less");
    if (SHOTS) { await p.click('[data-dk="row"][data-dk-f="docs/long.md"]'); await p.click('[data-dk="row"][data-dk-f="coder/public/coder.js"]'); await p.screenshot({ path: join(SHOTS, "chg-gh.png") }); }
    await p.click('[data-dk="to-file"][data-dk-f="notes.md"]');
    await p.waitForSelector(".cd-fv-code");
    assert.deepEqual(await sel(p), ["cdFlBtn"]);
    assert.equal(await p.textContent(".cd-fv-head b"), "notes.md");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("CF3 Files from a folder: ~/folder, tree, folders open, search, the file whole with changed lines tinted, Open in for the file, binary", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { git: false });
    await p.click("#cdFlBtn"); await p.waitForSelector(".cd-ft-row[data-dk]");
    assert.equal(await p.textContent(".cd-sp-head"), "Files· ~/testingforclaude×");
    assert.equal(await p.$(".cd-sp-sub"), null, "no GitHub line");
    const rows = () => p.$$eval(".cd-ft-row", (r) => r.map((x) => x.textContent));
    assert.deepEqual(await rows(), ["testingforclaude", "src", "README.md", "notes.md+5", "pic.png", "tour-data.csv"]);
    await p.click('[data-dk="dir"][data-dk-f="src"]'); assert.ok((await rows()).includes("app.js"));
    await p.fill("#cdFtQ", "tour"); assert.deepEqual(await rows(), ["tour-data.csv"]);
    await p.fill("#cdFtQ", "");
    await p.click('[data-dk="file"][data-dk-f="notes.md"]'); await p.waitForSelector(".cd-fv-code");
    assert.match(await p.textContent(".cd-fv-head"), /notes\.md8 linesOpen in ▾/);
    assert.deepEqual(await p.$$eval(".cd-fv-l.is-add i", (l) => l.map((x) => x.textContent)), ["1", "2", "3", "4", "5"]);
    assert.equal(await p.$eval(".cd-fv-l.is-add", (e) => getComputedStyle(e).backgroundColor), "rgb(238, 248, 240)");
    assert.match(await p.$eval(".cd-fv-code", (e) => getComputedStyle(e).fontFamily), /Geist Mono/);
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "files-folder.png") });
    await p.click('[data-dk="open-menu"]'); await p.waitForSelector('[data-dk="open-app"]'); await p.click('[data-dk="open-app"][data-dk-v="vscode"]');
    assert.deepEqual(await p.evaluate(() => window.__opened), [{ folder: FOLDER_, app: "vscode", file: "notes.md" }].map((o) => ({ ...o, folder: "/Users/ana/testingforclaude" })));
    await p.click('[data-dk="file"][data-dk-f="pic.png"]'); await p.waitForFunction(() => /Can’t show this file/.test(document.querySelector(".cd-fv").textContent));
    // Changes for a folder without git: its name and "Changed in this chat".
    await p.click("#cdChgBtn"); await p.waitForSelector(".cd-chg-row");
    assert.equal(await p.textContent(".cd-sp-sub"), "testingforclaudeChanged in this chat");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
const FOLDER_ = FOLDER;

test("CF4 Files from a GitHub repo: repo · branch, View on GitHub; a file name in the answer and the card's counts open panes", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { repo: "canias7/testingforclaude" });
    await p.click(".cd-done code, .cd-ai code"); await p.waitForSelector(".cd-fv-code");
    assert.deepEqual(await sel(p), ["cdFlBtn"]);
    assert.equal(await p.textContent(".cd-sp-head"), "Files×");
    assert.equal(await p.textContent(".cd-sp-sub"), "testingforclaude· coder/local-eeuhj5");
    assert.equal(await p.getAttribute(".cd-fv-act", "href"), "https://github.com/canias7/testingforclaude/blob/coder/local-eeuhj5/notes.md");
    assert.equal(await p.textContent(".cd-fv-act"), "View on GitHub ↗");
    if (SHOTS) await p.screenshot({ path: join(SHOTS, "files-gh.png") });
    await p.click(".cd-sf-hnums"); await p.waitForSelector(".cd-chg-row");
    assert.deepEqual(await sel(p), ["cdChgBtn"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
