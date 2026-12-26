// FIXES FROM THE LIVE TEST IN THE DESKTOP APP (owner, 2026-12-12; screenshots live1212 01-19, mock 44f).
//   LF1 source: one box for every pane (deskPaneBox), sizes in bytes under 1 KB, the Files pane's folder on one line.
//   LF2 Chromium: Terminal, Changes, Browser and Files float alike (inset 10px under the top bar, white, radius 14, the same
//       border and shadow, the same place); the chat narrows to their left, the top bar stays full width; the Browser's
//       header is globe · address bar with Live inside · ↻ · ×.
//   LF3 a terminal that can't start says why in its pane, never a blank pane.
//   LF4 the Files pane's folder outside your home folder: its name only, one line, the full path on hover.
//   LF5 a folder trusted on the new-chat page: the repository list closes, its name shows in a chip under the box.
//   LF6 the first message of a new chat shows at once, with the working line, while the chat is still being made.
//   LF7 a message sent in a chat shows at once with its file (29 B), before the runner answers.
// LIVEFIX2_SHOTS=<folder> saves a screenshot of each.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { createRequire } from "node:module";

const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.LIVEFIX2_SHOTS || "";
const shot = async (p, n) => { if (SHOTS) await p.screenshot({ path: join(SHOTS, n) }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "b".repeat(32);

test("LF1 source: one box for every pane; sizes under 1 KB in bytes; the Files folder on one line", () => {
  assert.match(JS, /function deskPaneBox\(r, w0\)/);
  assert.match(JS, /const b = deskPaneBox\(r\);/, "Changes and Files use it");
  assert.match(JS, /left: box\.left \+ 'px', top: box\.top \+ 'px', width: box\.width/, "the Terminal and the Browser too");
  assert.match(CSS, /#gfApp\.has-pane \.cd \{ padding-right: var\(--pane-w, 0px\);/);
  assert.match(CSS, /body:has\(#gfApp\) \.cd-tp\.is-float, #gfApp \.cd-bw\.cd-bw-local\.is-dock, #gfApp \.cd-sp \{ background: #ffffff; border: 1px solid #eaeaea; border-radius: 14px; box-shadow: 0 8px 28px rgba\(0,0,0,\.08\);/);
  const sizeWords = new Function("return " + JS.match(/const sizeWords = (\(n\) => \{[^\n]*\});/)[1])();
  assert.deepEqual([0, 29, 1023, 1024, 2458, 10239, 10240, 52000, 1048576 * 2.5].map(sizeWords), ["0 B", "29 B", "1023 B", "1 KB", "2.4 KB", "10 KB", "10 KB", "51 KB", "2.5 MB"]);
  const deskHome = new Function("return " + JS.match(/const deskHome = (\(f\) => [^\n]*);/)[1])();
  const deskShort = new Function("deskHome", "return " + JS.match(/const deskShort = (\(f\) => \{[^\n]*\});/)[1])(deskHome);
  assert.equal(deskShort("/Users/ana/shop"), "~/shop");
  assert.equal(deskShort("/Users/ana/code/clients/shop"), "~/…/shop");
  assert.equal(deskShort("/tmp/claude-0/x/scratchpad/live1212/tourrepo"), "tourrepo");
  assert.equal(deskShort("C:\\Users\\ana\\work\\shop"), "~/…/shop");
  assert.doesNotMatch(JS.slice(JS.indexOf("function deskBrowserPane"), JS.indexOf("function deskBrowserPaint")), /Claude|Anthropic/);
});

// ── In Chromium: a local chat with the desktop bridge stubbed ────────────────────────────────────────────────────────────
const bridge = ({ folder, term = "ok", slowTurn = 0 }) => `(() => { const ok = async () => ({ ok: true }); window.__calls = []; let ev = [];
  const files = { 'README.md': 'Hello', 'notes.md': '# Tour', 'tour-data.csv': 'a,b' };
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'vscode', label: 'VS Code' }], open: ok,
      filesList: async () => ({ files: Object.keys(files).sort(), cut: false }),
      fileRead: async (o) => ({ ok: true, binary: false, text: files[o.file], lines: 1, cut: false }),
      changes: async () => ({ ok: true, git: false, files: [] }),
      previewList: async () => ({ found: false, configurations: [], errors: [] }), paneBounds: ok, paneNav: ok, paneClear: ok, onPreview: () => {}, onBrowser: () => {},
      onTerm: (fn) => { window.__termFn = fn; return () => {}; }, onTermDock: () => () => {}, termResize: ok, termInput: ok, termStop: ok, termBuffer: async () => ({ ok: true, buffer: '' }),
      termStart: async (o) => { window.__calls.push(['termStart', o.folder]);
        ${term === "fail" ? "return { ok: false, error: \"The terminal couldn't start: Cannot find module 'node-pty'\" };" : "setTimeout(() => window.__termFn && window.__termFn({ id: o.id, data: 'ana@mac tourrepo % ', exit: null }), 30); return { ok: true, shell: 'zsh' };"} } },
    local: { envs: async () => [], info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'darwin', signedIn: true }),
      recent: async () => [{ path: '${folder}', name: 'tourrepo', trusted: true }],
      choose: async () => ({ path: '/Users/ana/code/new-app', label: '/Users/ana/code/new-app', name: 'new-app', trusted: false }),
      trust: async () => true, forget: async () => true, scratch: async () => null, inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
      signin: async () => ({ ok: true, computerId: '${CID}' }), start: ok, stop: ok,
      call: async (q) => { window.__calls.push([q.path]);
        if (q.path === '/turn') { await new Promise((r) => setTimeout(r, ${slowTurn})); ev = [{ type: 'user', text: q.body.shown || q.body.text, at: Date.now(), ...(q.body.localFiles ? { files: q.body.localFiles.map((f) => ({ id: '', name: f.name, size: f.size })) } : {}) }]; return { status: 200, body: { ok: true } }; }
        if (q.path.startsWith('/state')) return { status: 200, body: { running: true, events: ev.slice(0), next: ev.length } };
        if (q.path.startsWith('/bgstate')) return { status: 200, body: { ok: true, background: [], finished: [], running: false } };
        return { status: 200, body: { ok: true } }; } } }; })();`;

async function site(browser, { folder = "/Users/ana/tourrepo", term = "ok", slowTurn = 0, slowMake = 0, open = true } = {}) {
  const LP = { id: "local-lf1", name: "tourrepo", repo: "", title: "Make notes", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder, mode: "default", turn: 1, at: Date.now(), status: "idle" };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: "block" });
  await ctx.addInitScript("Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' });" + bridge({ folder, term, slowTurn }));
  const errors = [];
  const events = [{ type: "user", text: "Make notes.md", at: 1 }, { type: "done", text: "Done. I made `notes.md` with a heading.", at: 4 }];
  let made = false;
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-lf1";
      if (m === "POST" && u.pathname === "/api/coder/projects") { await new Promise((r) => setTimeout(r, slowMake)); made = true; return j({ ok: true, project: { ...LP, title: "", turn: 0, folder: "/Users/ana/code/new-app" } }); }
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (m === "GET" && u.pathname === P) return j({ project: made ? { ...LP, title: "", turn: 0, folder: "/Users/ana/code/new-app" } : LP, events: made ? [] : events, messages: [], queue: [] });
      if (u.pathname.startsWith(P + "/")) return j({ ok: true, project: LP });
      const API = { "GET /api/coder/github": { connected: false }, "GET /api/coder/projects": { projects: open ? [{ ...LP }] : [] }, "GET /api/coder/settings": { prefs: {} }, "GET /api/coder/connectors": { connectors: [] } };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  if (open) { await p.click('.gf-item[data-chat="local-lf1"]'); await p.waitForSelector("#cdChgBtn", { timeout: 15000 }); }
  return { p, errors };
}
const rect = (p, s) => p.$eval(s, (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); });

test("LF2 the four panes float alike; the chat narrows to their left; the Browser's header", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    const panes = [["#cdTermBtn", "#cdTerm"], ["#cdChgBtn", "#cdSidePane"], ["#cdBrBtn", "#cdBrowser"], ["#cdFlBtn", "#cdSidePane"]];
    const boxes = [];
    for (const [btn, pane] of panes) {
      await p.click(btn); await p.waitForSelector(pane + ":not([hidden])");
      await p.waitForTimeout(80);
      const b = await rect(p, pane); boxes.push(b);
      const headB = await p.$eval(".cd-head", (e) => Math.round(e.getBoundingClientRect().bottom));
      const st = await p.$eval(pane, (e) => { const c = getComputedStyle(e); return [c.borderTopLeftRadius, c.backgroundColor, c.borderTopColor, c.borderLeftWidth, c.boxShadow]; });
      assert.deepEqual(st, ["14px", "rgb(255, 255, 255)", "rgb(234, 234, 234)", "1px", "rgba(0, 0, 0, 0.08) 0px 8px 28px 0px"], pane);
      assert.equal(b[0] + b[2], 1280 - 10, pane + " 10px from the right edge");
      assert.equal(b[1], headB + 8, pane + " under the top bar");
      assert.equal(b[1] + b[3], 800 - 10, pane + " 10px from the bottom");
      const log = await rect(p, "#cdLog"), compose = await rect(p, ".cd-composewrap"), head = await rect(p, ".cd-head");
      assert.ok(log[0] + log[2] <= b[0], pane + ": the chat ends left of it");
      assert.ok(compose[0] + compose[2] <= b[0], pane + ": the message box too");
      assert.equal(head[0] + head[2], 1280, pane + ": the top bar keeps its full width");
      await shot(p, "lf2-pane-" + pane.slice(3).toLowerCase() + ".png");
    }
    assert.ok(boxes.every((b) => JSON.stringify(b) === JSON.stringify(boxes[0])), "the same place: " + JSON.stringify(boxes));
    // The Browser's header (mock 44f).
    await p.click("#cdBrBtn"); await p.waitForSelector("#cdBrowser:not([hidden])", { timeout: 3000 }); // (again after another pane: it came back, 2026-12-12)
    assert.deepEqual(await p.$$eval("#cdBrowser .cd-brw-head > *", (a) => a.map((x) => x.className || x.tagName)), ["cd-web-x cd-brw-way", "cd-web-x cd-brw-way", "cd-brw-globe", "cd-brw-url", "cd-web-x", "cd-web-x cd-brw-big", "cd-web-x"]);
    assert.ok(await p.$("#cdBrowser .cd-brw-url #cdBrwUrl + #cdBrwMore #cdBrwSt"), "Live sits inside the address bar");
    assert.equal(await p.getAttribute("#cdBrowser [data-bn=reload]", "aria-label"), "Reload");
    assert.equal(await p.$("#cdBrowser [data-bn=back]"), null);
    // Closing a pane gives the chat its room back.
    await p.click("#cdBrwClose");
    await p.waitForFunction(() => !document.getElementById("gfApp").classList.contains("has-pane"));
    assert.equal((await rect(p, "#cdLog"))[2], 1004); // (1280 less the side, 276)
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LF3 a terminal that can't start says why; one that starts runs in the chat's folder and shows its prompt", skip, async () => {
  const browser = await chromium.launch();
  try {
    let { p, errors } = await site(browser, { term: "fail" });
    await p.click("#cdTermBtn");
    await p.waitForSelector("#cdTerm .cd-tp-err");
    assert.equal(await p.textContent("#cdTerm .cd-tp-err"), "The terminal couldn't start: Cannot find module 'node-pty'");
    assert.equal(await p.$("#cdTerm .xterm"), null, "no empty terminal under it");
    await shot(p, "lf3-terminal-error.png");
    assert.deepEqual(errors, []);
    await p.context().close();
    ({ p, errors } = await site(browser));
    await p.click("#cdTermBtn");
    await p.waitForFunction(() => /ana@mac tourrepo %/.test((document.querySelector("#cdTerm .xterm-rows") || {}).textContent || ""));
    assert.deepEqual(await p.evaluate(() => window.__calls.filter((c) => c[0] === "termStart")), [["termStart", "/Users/ana/tourrepo"]]);
    await shot(p, "lf3-terminal-prompt.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LF4 the Files pane's folder outside your home folder: its name only, on one line, the full path on hover", skip, async () => {
  const browser = await chromium.launch();
  try {
    const long = "/tmp/claude-0/-home-user-isibi-app/cc50ce04-dfa2-5fd8-84f3-1e3bfb3830be/scratchpad/live1212/tourrepo";
    const { p, errors } = await site(browser, { folder: long });
    await p.click("#cdFlBtn"); await p.waitForSelector(".cd-ft-row[data-dk]");
    assert.equal(await p.textContent(".cd-sp-head"), "Files· tourrepo×");
    assert.equal(await p.getAttribute(".cd-sp-path", "data-tip"), long);
    const h = await p.$eval(".cd-sp-path", (e) => [e.getClientRects().length, getComputedStyle(e).whiteSpace, getComputedStyle(e).textOverflow]);
    assert.deepEqual(h, [1, "nowrap", "ellipsis"]);
    await shot(p, "lf4-files-header.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LF5 a folder trusted on the new-chat page: the list closes and the folder's name shows under the box", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { open: false });
    await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm");
    await p.click("#cdNlOpenFolder");
    await p.waitForSelector("#cdTrustWrap #cdTrustYes:not([disabled])"); await p.click("#cdTrustYes");
    await p.waitForSelector("#cdNlPickFolder");
    assert.equal(await p.textContent("#cdNlPickFolder"), "new-app");
    assert.equal(await p.getAttribute("#cdNlPickFolder", "data-tip"), "/Users/ana/code/new-app");
    assert.ok(await p.$("#cdNlPickFolder svg"), "the folder icon");
    assert.equal(await p.$(".cd-nl-pcard"), null, "the list closed");
    assert.equal(await p.$eval("#cdNlOpenFolder", (b) => b.classList.contains("is-on")), true);
    await shot(p, "lf5-folder-picked.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LF6 the first message of a new chat shows at once, with the working line, while the chat is made", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { open: false, slowMake: 1500, slowTurn: 400 });
    await p.click("#cdSideNew"); await p.waitForSelector("#cdNlForm");
    await p.click("#cdNlOpenFolder"); await p.waitForSelector("#cdTrustYes:not([disabled])"); await p.click("#cdTrustYes");
    await p.waitForSelector("#cdNlPickFolder");
    await p.fill("#cdNlIn", "Make a notes file with three fruits.");
    const t0 = Date.now();
    await p.press("#cdNlIn", "Enter");
    await p.waitForSelector(".cd-user-pending .cd-bubble", { timeout: 600 });
    assert.ok(Date.now() - t0 < 600, "at once");
    assert.equal(await p.textContent(".cd-user .cd-bubble"), "Make a notes file with three fruits.");
    assert.equal(await p.$(".cd-turnline"), null, "no time line over the box (owner, 2026-12-12)");
    await shot(p, "lf6-first-message-at-once.png");
    // The chat is made: one bubble all along, the runner's own in the end.
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "/turn"), null, { timeout: 10000 });
    await p.waitForFunction(() => window.__calls.some((c) => /^\/state/.test(c[0])), null, { timeout: 10000 });
    await p.waitForTimeout(400);
    assert.deepEqual(await p.$$eval(".cd-user .cd-bubble", (b) => b.map((x) => x.textContent)), ["Make a notes file with three fruits."]);
    assert.equal(await p.$(".cd-empty"), null, "never the empty chat");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LF7 a message sent in a chat shows at once with its file, its size in bytes", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { slowTurn: 1500 });
    await p.setInputFiles("#cdFile", { name: "fruit.csv", mimeType: "text/csv", buffer: Buffer.from("fruit,qty\napples,3\npears,5\nk\n") });
    await p.waitForSelector("#cdForm .cd-file-chip:not(.is-up)");
    assert.match(await p.textContent("#cdForm .cd-file-chip"), /fruit\.csv\s*29 B/);
    await p.fill("#cdIn", "Sum these up.");
    await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => [...document.querySelectorAll(".cd-user .cd-bubble")].some((b) => b.textContent === "Sum these up."), null, { timeout: 600 });
    // (The "Thinking" line now follows the message, so the last message is found by class, not as the last div.)
    assert.match(await p.locator(".cd-user").last().locator(".cd-user-att").textContent(), /fruit\.csv\s*29 B/);
    // (The bubble shows before the turn is asked for; on a busy machine the ask comes a moment later.)
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "/turn"), null, { timeout: 10000 }).catch(() => {});
    assert.equal(await p.evaluate(() => window.__calls.some((c) => c[0] === "/turn" )), true, "the turn is still on its way");
    await shot(p, "lf7-sent-at-once.png");
    await p.waitForFunction(() => window.__calls.some((c) => /^\/state/.test(c[0])), null, { timeout: 10000 });
    await p.waitForTimeout(400);
    assert.equal(await p.$$eval(".cd-user .cd-bubble", (b) => b.filter((x) => x.textContent === "Sum these up.").length), 1, "one bubble once the runner's own came");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
