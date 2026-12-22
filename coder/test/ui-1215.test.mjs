// THE DESKTOP SHORTCUTS, THE TRANSCRIPT VIEW, REVIEW.md, ULTRATHINK AND /clear <name> (2026-12-15; the owner approved each, built
// the way the reference does it: desktop.md "Keyboard shortcuts" and "Switch view modes", code-review-local.md "What the review
// reads and edits", model-config.md "Use ultrathink for one-off deep reasoning", commands.md "/clear [name]").
// No model call: the agent runs on a scripted model; the page runs in Chromium with the desktop bridge stubbed.
//
//   UI_SHOTS=<folder> node --test test/ui-1215.test.mjs   saves the light-theme screenshots
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
import * as A from "../container/coder-agent.mjs";
import * as SS from "../container/coder-skill-settings.mjs";
import * as RM from "../container/coder-reviewmd.mjs";
import { CODER_MODELS } from "../container/coder-model.mjs";
import { slashTurn } from "../src/coder-routes.mjs";

const require = createRequire(import.meta.url);
const src = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const PAGE = src("../public/coder.js"), CSS = src("../public/coder.css");

// ── ULTRATHINK (item 4) ─────────────────────────────────────────────────────────────────────────────────────────────────
const PAGE_UT = new Function("return " + PAGE.slice(PAGE.indexOf("  function ultrathinkSpans(text) {"), PAGE.indexOf("  function composerHTML() {")).trim())();
const UT_CASES = [
  ["ultrathink about the cache", true], ["please ultrathink.", true], ["ULTRATHINK! fix it", true], ["ultrathink: go", true], ["don't stop, ultrathink", true],
  ["/review ultrathink", false], ["!echo ultrathink", false], ['say "ultrathink" now', false], ["say 'ultrathink' now", false], ["(ultrathink)", false], ["[ultrathink]", false],
  ["`ultrathink`", false], ["“ultrathink”", false], ["src/ultrathink.md", false], ["ultrathink.md", false], ["--ultrathink", false], ["ultrathinking", false], ["myultrathink", false], ["think hard", false], ["", false],
];
test("U1 ultrathink counts only as a whole word outside quotes, brackets, paths and commands, in a message not starting with / or !; the page's copy says the same", () => {
  for (const [t, want] of UT_CASES) {
    assert.equal(SS.promptUltrathink(t), want, t);
    assert.deepEqual(PAGE_UT(t), SS.ultrathinkSpans(t), "page: " + t);
  }
  assert.deepEqual(SS.ultrathinkSpans("a ultrathink b ultrathink"), [[2, 12], [15, 25]]);
});

const call = (name, args, id) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const ROOT = "/home/dev/shop";
async function job(steps, { text = "go", extra = {}, exec = null } = {}) {
  const events = [], seen = [], ran = [];
  let n = 0;
  await A.runCoder({
    send: async (req) => { seen.push(JSON.parse(JSON.stringify(req))); return steps[Math.min(n++, steps.length - 1)]; },
    exec: exec || (async (x) => { if (/--porcelain=v1/.test(x.command)) return { code: 0, output: "__git_rc=128\n" }; ran.push(x.command); return { code: 0, output: "out\n" }; }),
    emit: (e) => events.push(e), sleep: async () => {},
    here: () => ROOT, root: ROOT, home: "/home/dev", chatId: "shop-ui", where: (p) => (p.startsWith("/") ? p : ROOT + "/" + p),
    ask: async () => ({ choice: "yes" }),
  }, { text, mode: "acceptEdits", ...extra });
  return { events, seen, ran };
}
const MODEL = CODER_MODELS[0].id;
const notes = (req) => req.messages.filter((m) => m.role === "user" && typeof m.content === "string").map((m) => m.content);

test("U2 a message with ultrathink runs its turn at Extra high with the in-context instruction; the chat's own effort is untouched; quoted or after / it does nothing", async () => {
  const a = await job([say("ok")], { text: "ultrathink: why is the cache slow?", extra: { model: MODEL, effort: "low" } });
  assert.equal(a.seen[0].effort, "xhigh");
  assert.ok(notes(a.seen[0]).includes(SS.ULTRATHINK_NOTE));
  assert.equal(/Claude|Anthropic/.test(SS.ULTRATHINK_NOTE), false);
  const b = await job([say("ok")], { text: 'what does "ultrathink" mean?', extra: { model: MODEL, effort: "low" } });
  assert.equal(b.seen[0].effort, "low");
  assert.equal(notes(b.seen[0]).includes(SS.ULTRATHINK_NOTE), false);
  const c = await job([say("ok")], { text: "the next one, plain", extra: { model: MODEL, effort: "medium" } });
  assert.equal(c.seen[0].effort, "medium", "a later turn without the word keeps the chat's own level");
  // (Never lowered: a turn already at the top level stays there.)
  const d = await job([say("ok")], { text: "ultrathink it", extra: { model: MODEL, effort: "xhigh" } });
  assert.equal(d.seen[0].effort, "xhigh");
});

test("U3 the box draws ultrathink in a rainbow over its own letters where it counts (a layer above the text)", () => {
  assert.ok(PAGE.includes("<div class=\"cd-in-hl cd-in-ut\" aria-hidden=\"true\" hidden></div>"));
  assert.ok(PAGE.includes("sp = GLOOPY ? [] : ultrathinkSpans(v)"));
  assert.ok(CSS.includes("#gfApp .cd-in-hl.cd-in-ut{z-index:2}"));
  assert.match(CSS, /#gfApp \.cd-in-ut \.cd-ut\{[^}]*linear-gradient\(90deg,#e5484d,#f76b15,#e2a336,#30a46c,#0090ff,#6e56cf,#ab4aba\)[^}]*background-clip:text/);
});

// ── REVIEW.md (item 3) ──────────────────────────────────────────────────────────────────────────────────────────────────
test("U4 which REVIEW.md files apply: the root one, and with no target or a range the subdirectory ones where files changed, test and vendor folders skipped", () => {
  const files = ["REVIEW.md", "svc/billing/REVIEW.md", "svc/REVIEW.md", "tests/x/REVIEW.md", "web/Vendor/lib/REVIEW.md", "docs/REVIEW.md"];
  const changed = ["svc/billing/pay.js", "tests/x/t.js", "web/Vendor/lib/a.js", "README.md"];
  assert.deepEqual(RM.reviewMdPicks({ files, changed }, true), ["REVIEW.md", "svc/REVIEW.md", "svc/billing/REVIEW.md"]);
  assert.deepEqual(RM.reviewMdPicks({ files, changed }, false), ["REVIEW.md"]);
  assert.deepEqual(RM.reviewMdPicks({ files: ["svc/REVIEW.md"], changed }, false), []);
  for (const d of ["Tests", "__snapshots__", "node_modules", "third-party", "generated", "examples"]) assert.equal(RM.reviewMdSkipped(d + "/REVIEW.md"), true, d);
  assert.equal(RM.reviewMdSkipped("integration-tests/REVIEW.md"), false);
  assert.equal(RM.reviewMdScope(""), "all");
  assert.equal(RM.reviewMdScope("main...feature"), "all");
  assert.equal(RM.reviewMdScope("abc1234^..abc1234"), "all");
  assert.equal(RM.reviewMdScope("1234"), "root");
  assert.equal(RM.reviewMdScope("src/auth"), "root");
  assert.equal(slashTurn("/code-review", { local: true }).reviewMd, "all");
  assert.equal(slashTurn("/code-review high --fix", { local: true }).reviewMd, "root", "text after the level is a target");
  assert.equal(slashTurn("/code-review high", { local: true }).reviewMd, "all");
  assert.equal(slashTurn("/review 42", { local: true }).reviewMd, "root");
  assert.equal(slashTurn("/review main..topic", { local: true }).reviewMd, "all");
  // (The subdirectory files stay within 150,000 bytes in all, the root file apart.)
  const big = "x".repeat(100000);
  const kept = RM.parseReviewMdShow(["@@CODER-REVIEWMD@@ file REVIEW.md", big, "@@CODER-REVIEWMD@@ file a/REVIEW.md", big, "@@CODER-REVIEWMD@@ file b/REVIEW.md", big, "@@CODER-REVIEWMD@@ file c/REVIEW.md", "small"].join("\n"));
  assert.deepEqual(kept.map((x) => x.file), ["REVIEW.md", "a/REVIEW.md", "c/REVIEW.md"]);
});

const gitOk = (() => { try { execSync("git --version", { stdio: "ignore" }); return true; } catch { return false; } })();
test("U5 with real git: the default branch's REVIEW.md files are read from origin (never the branch's own copy), and a /code-review turn gives them to Coder", { skip: !gitOk && "no git" }, async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "rmd-"));
  const sh = (c, cwd) => execSync(c, { cwd, shell: "/bin/bash", stdio: "pipe" }).toString();
  const up = path.join(dir, "up"), work = path.join(dir, "work");
  sh("git init -q -b main up", dir);
  sh("git config user.email t@t && git config user.name t && mkdir -p svc/billing tests/x && printf 'Root: flag every TODO\\n' > REVIEW.md && printf 'Billing: money in cents\\n' > svc/billing/REVIEW.md && printf 'skip me\\n' > tests/x/REVIEW.md && echo a > svc/billing/a.js && echo t > tests/x/t.js && git add -A && git commit -qm init", up);
  sh("git clone -q up work", dir);
  sh("git config user.email t@t && git config user.name t && git checkout -qb feat && echo b >> svc/billing/a.js && echo u >> tests/x/t.js && printf 'branch copy: ignore\\n' > REVIEW.md && git commit -qam ch", work);
  const exec = async ({ command }) => { try { return { code: 0, output: sh(command, work) }; } catch (e) { return { code: 1, output: String(e.stdout || "") }; } };
  const all = await RM.reviewMdFor(exec, "all");
  assert.match(all, /REVIEW\.md from origin\/main/);
  assert.match(all, /=== REVIEW\.md ===\nRoot: flag every TODO/);
  assert.match(all, /=== svc\/billing\/REVIEW\.md ===\nBilling: money in cents/);
  assert.doesNotMatch(all, /skip me|branch copy/);
  const root = await RM.reviewMdFor(exec, "root");
  assert.match(root, /Root: flag every TODO/);
  assert.doesNotMatch(root, /Billing/);
  // (No origin: nothing.)
  const lone = path.join(dir, "lone");
  sh("git init -q -b main lone", dir);
  assert.equal(await RM.reviewMdFor(async ({ command }) => { try { return { code: 0, output: sh(command, lone) }; } catch { return { code: 1, output: "" }; } }, "all"), "");
  // In a turn: the note goes with the review's ask; without reviewMd (any other turn) no git is run for it.
  const t = await job([say("ok")], { text: slashTurn("/code-review", { local: true }).text, extra: { reviewMd: "all", reviewLevel: "medium" }, exec: async (x) => (/CODER-REVIEWMD/.test(x.command) ? exec(x) : { code: 0, output: "" }) });
  assert.ok(notes(t.seen[0]).some((c) => /this repository's review rules, REVIEW\.md from origin\/main/.test(c) && /Billing: money in cents/.test(c)));
  const u = await job([say("ok")], { text: "hello", exec: async (x) => { assert.doesNotMatch(String(x.command), /CODER-REVIEWMD/); return { code: 0, output: "" }; } });
  assert.equal(notes(u.seen[0]).some((c) => /review rules/.test(c)), false);
  // (The page and the runner pass it on: the turn's reviewMd goes with the body, and the runner takes only "all" or "root".)
  assert.ok(PAGE.includes("...(turn.reviewMd === 'all' || turn.reviewMd === 'root' ? { reviewMd: turn.reviewMd } : {})"));
  assert.ok(src("../container/server.mjs").includes('reviewMd: !gloopy && (body.reviewMd === "all" || body.reviewMd === "root") ? body.reviewMd : "", '));
});

// ── THE TRANSCRIPT VIEW'S INPUT (item 2) ────────────────────────────────────────────────────────────────────────────────
test("U6 a tool step carries its whole input for the Verbose view: JSON, at most 4,000 characters; none for Gloopy", () => {
  assert.deepEqual(A.stepInput({ path: "src/a.js", offset: 3 }), { input: '{"path":"src/a.js","offset":3}' });
  assert.deepEqual(A.stepInput({}), {});
  assert.deepEqual(A.stepInput(null), {});
  assert.equal(A.stepInput({ content: "y".repeat(9000) }).input.length, A.STEP_INPUT_MAX);
  const agent = src("../container/coder-agent.mjs");
  assert.ok(agent.includes('.slice(0, 300), ...(who === "Gloopy" ? {} : stepInput(args)) });'));
  assert.ok(agent.includes("...(t.readOnly === true ? { readOnly: true } : {}), ...stepInput(c.args) });"));
});
test("U7 a step from the runner has the input in a turn", async () => {
  const t = await job([say("", [call("read", { file_path: "src/a.js" }, "g1")]), say("done")]);
  const step = t.events.find((e) => e.type === "bash" && e.id === "g1");
  assert.ok(step);
  assert.equal(JSON.parse(step.input).file_path, "src/a.js", "the call's own arguments, as sent");
});

// ── THE DESKTOP APP (item 1) ────────────────────────────────────────────────────────────────────────────────────────────
test("U8 the desktop app leaves Cmd+W to the page (close the chat): Close Window is Cmd+Shift+W, Ctrl+Shift+W on Windows; Select an element is wired", () => {
  const main = src("../desktop/main.js");
  // (changed 2026-12-19: the voice view is the app) the same keys now close Coder's window by name (the focused window may be the
  // voice view, which only quitting closes).
  assert.match(main, /\.\.\.\(mac \? \[(?:ONE \? \{ label: "Close Window", accelerator: "Cmd\+Shift\+W", [^\n]*? : )?\{ label: "Close Coder", accelerator: "Cmd\+Shift\+W", click: \(\) => coderClose(?:Ask)?\(\) \}\] : quitItems\(\)\)/);
  assert.match(main, /mac \? \{ role: "windowMenu" \} : (?:ONE \? \{ label: "Window", [^\n]*? : )?\{ label: "Window", submenu: \[\{ label: "Minimize Coder", click: \(\) => coderMinimize\(\) \}, \{ label: "Close Coder", accelerator: "Ctrl\+Shift\+W", click: \(\) => coderClose(?:Ask)?\(\) \}\] \},/);
  assert.equal(/accelerator: "(CmdOrCtrl|Cmd|Ctrl)\+(\/|W|;|O|Shift\+(I|E|S|\]|\[))"/.test(main), false, "no menu item takes the page's keys");
  assert.ok(main.includes('ipcMain.handle("desk:panePick", allowed('));
  assert.ok(src("../desktop/preload.js").includes('panePick: (o) => ipcRenderer.invoke("desk:panePick", { folder: String((o && o.folder) || ""), chat: String((o && o.chat) || ""), cancel: !!(o && o.cancel) }),'), "(chat since 2026-12-17: each chat's own tabs)");
});
test("U9 the Browser pane's element picker: a click gives the element, Esc or a new page gives nothing", async () => {
  const { makePane, PICK_JS } = require("../desktop/browser-pane.js");
  assert.doesNotThrow(() => new Function("return " + PICK_JS));
  let answer = null;
  const wc = { getURL: () => "http://localhost:3000/", getTitle: () => "Shop", focus: () => {}, once: () => {}, removeListener: () => {}, on: () => {}, setWindowOpenHandler: () => {}, session: { webRequest: { onCompleted: () => {}, onErrorOccurred: () => {} } }, executeJavaScript: async (js) => (js === PICK_JS ? answer : true) };
  class View { constructor() { this.webContents = wc; } setBounds() {} setVisible() {} }
  const pane = makePane({ View, win: () => ({ contentView: { addChildView: () => {} } }), desk: {}, wait: async () => {} });
  pane.setBounds({ folder: "/f", x: 0, y: 0, width: 10, height: 10 });
  pane.tab({ folder: "/f", action: "new" }); // (since 2026-12-17 the pane's place alone opens no tab: browser-tabs-1217.test.mjs)
  answer = { tag: "button", path: "main > button.go", text: "Go", html: "<button class=\"go\">Go</button>" };
  assert.deepEqual(await pane.pick({ folder: "/f" }), { ok: true, url: "http://localhost:3000/", title: "Shop", element: answer });
  answer = null;
  assert.deepEqual(await pane.pick({ folder: "/f" }), { ok: false, cancelled: true });
  assert.equal((await pane.pick({ folder: "/other" })).ok, false);
});

// ── IN CHROMIUM ─────────────────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const SHOTS = process.env.UI_SHOTS || "";
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, name + ".png") }); };
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SHOP = "/Users/ana/projects/shop";
// (A turn's answer: a command with a long output, a read with its input, then the words.)
const OUT = Array.from({ length: 14 }, (_, i) => "line " + (i + 1)).join("\n");
const BRIDGE = `(() => { const F = [{ path: '${SHOP}', label: '~/projects/shop', name: 'shop', trusted: true }];
  window.__calls = []; let ev = [];
  const steps = [{ type: 'bash', id: 'b1', command: 'ls -la src', desc: 'List the source files' }, { type: 'result', id: 'b1', code: 0, output: ${JSON.stringify(OUT)} },
    { type: 'bash', id: 'r1', tool: 'read', verb: 'Read', command: 'src/app.js', input: '{"path":"src/app.js","offset":10,"limit":5}' }, { type: 'result', id: 'r1', code: 0, output: '10  const app = 1;' }];
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: (fn) => { window.__brFn = fn; return () => {}; },
      panePick: async (o) => { window.__calls.push(['pick', o.folder, !!o.cancel]); if (o.cancel) return { ok: true }; return window.__pick || { ok: false, cancelled: true }; },
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'linux' }), recent: async () => F.map((x) => ({ ...x })),
    choose: async () => { if (!window.__choose) return null; return { ...F[0] }; },
    trust: async () => true, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0], o.body && o.body.text, o.body && o.body.effort]);
      if (o.path === '/turn') { window.__n = (window.__n || 0) + 1; ev = [{ type: 'user', text: o.body.shown || o.body.text }, ...steps, { type: 'done', text: 'Answer ' + window.__n + '.' }]; return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/checkpoints')) return { status: 200, body: { ok: true, checkpoints: [] } };
      if (o.path.startsWith('/state')) { return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Answer.' }] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-shop1", name: "shop", repo: "", title: "Shop chat", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 0, at: Date.now(), status: "idle" };
const CLOUD = (id, title) => ({ id, title, repo: "ana/shop", branch: "coder/" + id, at: Date.now() - 1000 });

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: "light" });
  await ctx.addInitScript(BRIDGE);
  const errors = [];
  const st = { made: false, turn: 0 };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (m === "POST" && u.pathname === "/api/coder/projects") { st.made = true; return j({ ok: true, project: LOCAL }); }
      if (m === "POST" && u.pathname.endsWith("/local-save")) { st.turn++; return j({ ok: true, project: { ...LOCAL, turn: st.turn } }); }
      if (u.pathname === "/api/coder/projects/local-shop1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-shop1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [{ repo: "ana/shop" }] },
        "GET /api/coder/projects": { projects: [...(st.made ? [{ ...LOCAL, turn: st.turn }] : []), CLOUD("c1", "Alpha chat"), CLOUD("c2", "Beta chat")] },
        "GET /api/coder/projects/local-shop1": { project: { ...LOCAL, turn: st.turn }, events: [], messages: [], queue: [] },
        "GET /api/coder/projects/c1": { project: CLOUD("c1", "Alpha chat"), events: [], queue: [] },
        "GET /api/coder/projects/c2": { project: CLOUD("c2", "Beta chat"), events: [], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || isAppPath(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.click("#cdSideNew");
  return { ctx, p, errors };
}
/** A local chat in shop with one answer (its steps folded in Normal), opened from the new-chat screen. */
async function chat(browser) {
  const s = await site(browser);
  const { p } = s;
  await p.waitForSelector("#cdNlForm");
  await p.evaluate(() => { window.__choose = true; });
  await p.click("#cdNlOpenFolder");
  await p.waitForSelector("#cdNlOpenFolder.is-on");
  await p.fill("#cdNlIn", "look at the app");
  await p.press("#cdNlIn", "Enter");
  await p.waitForFunction(() => document.body.textContent.includes("Answer 1."));
  await p.waitForSelector("#cdIn");
  return s;
}
const title = (p) => p.evaluate(() => (document.querySelector("#cdTitleBar") || {}).textContent || "");

test("P1 Ctrl+/ shows the keyboard shortcuts (the new ones among them), again closes it; Esc too", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    await p.keyboard.press("Control+/");
    await p.waitForSelector(".cd-keys[role=dialog]");
    const text = await p.textContent(".cd-keys");
    for (const k of ["Ctrl+/", "Ctrl+W", "Ctrl+Tab / Ctrl+Shift+Tab", "Ctrl+Shift+] / Ctrl+Shift+[", "Ctrl+;", "Ctrl+O", "Ctrl+Shift+I", "Ctrl+Shift+E", "Ctrl+Shift+S", "Select an element in the browser", "Switch the transcript view: Normal, Verbose", "Ctrl+Shift+M"]) assert.ok(text.includes(k), k);
    assert.equal(/Claude|Anthropic|Cmd\+Ctrl\+W/.test(text), false);
    assert.equal(await p.$(".cd-keys #cdHelpQ"), null, "only the shortcuts, no command search");
    await shot(p, "01-shortcuts");
    await p.keyboard.press("Control+/");
    await p.waitForSelector(".cd-help-wrap", { state: "detached" });
    await p.keyboard.press("Control+/");
    await p.waitForSelector(".cd-keys");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".cd-help-wrap", { state: "detached" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("P2 Ctrl+O switches the transcript view: Verbose opens every step with its input and whole output; Normal is the folded chat again", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    // Normal: the steps are one folded line.
    await p.waitForSelector(".cd-sf:not(.is-open) .cd-sf-sum");
    assert.equal(await p.$(".cd-sf-box"), null);
    await p.focus("#cdIn");
    await p.keyboard.press("Control+o");
    await p.waitForSelector(".cd-sf.is-open .cd-sf-box");
    assert.match(await p.textContent(".cd-keyhint"), /Transcript view: Verbose/);
    const rows = await p.$$eval(".cd-sf-row", (l) => l.map((r) => r.classList.contains("is-open")));
    assert.deepEqual(rows, [true, true], "every step open");
    const box = await p.textContent(".cd-sf-box");
    assert.ok(box.includes("$ ls -la src"), "the command");
    assert.ok(box.includes("line 14"), "the whole output, past the first lines");
    assert.equal(await p.$(".cd-sf-box .cd-sf-all"), null, "no Show all: it is all there");
    const inp = await p.textContent(".cd-sf-in");
    assert.match(inp, /"path": "src\/app\.js",\s*"offset": 10,\s*"limit": 5/, "the read's whole input");
    await shot(p, "02-verbose");
    // A click still folds one.
    await p.click(".cd-sf-row:nth-child(1) .cd-sf-rh");
    await p.waitForFunction(() => !document.querySelector(".cd-sf-row").classList.contains("is-open"));
    // The choice is kept on this device for every chat (2026-12-15): `cd.tview` in the browser's storage.
    assert.equal(await p.evaluate(() => localStorage.getItem("cd.tview")), "verbose");
    await p.keyboard.press("Control+o");
    await p.waitForSelector(".cd-sf:not(.is-open)");
    assert.equal(await p.$(".cd-sf-in"), null);
    assert.match(await p.textContent(".cd-keyhint"), /Transcript view: Normal/);
    assert.equal(await p.evaluate(() => localStorage.getItem("cd.tview")), null, "Normal is the default: nothing kept");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("P3 chats from the keyboard: Ctrl+Shift+] and [ go down and up the list, Ctrl+Tab goes back to the chat before, Ctrl+W closes the chat to the new-chat screen", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    const order = await p.$$eval(".gf-item[data-chat]", (l) => l.map((x) => x.dataset.chat));
    assert.deepEqual(order.slice(0, 3), ["local-shop1", "c1", "c2"]);
    await p.keyboard.press("Control+Shift+BracketRight");
    await p.waitForFunction(() => (document.querySelector("#cdTitleBar") || {}).textContent === "Alpha chat");
    await p.keyboard.press("Control+Shift+BracketRight");
    await p.waitForFunction(() => (document.querySelector("#cdTitleBar") || {}).textContent === "Beta chat");
    await p.keyboard.press("Control+Shift+BracketLeft");
    await p.waitForFunction(() => (document.querySelector("#cdTitleBar") || {}).textContent === "Alpha chat");
    // Ctrl+Tab: the chat opened before this one (Beta), then, Ctrl held, the one before that.
    await p.keyboard.down("Control");
    await p.keyboard.press("Tab");
    await p.waitForFunction(() => (document.querySelector("#cdTitleBar") || {}).textContent === "Beta chat");
    await p.keyboard.press("Tab");
    await p.waitForFunction(() => (document.querySelector("#cdTitleBar") || {}).textContent === "Shop chat");
    await p.keyboard.up("Control");
    await p.keyboard.press("Control+Tab");
    await p.waitForFunction(() => (document.querySelector("#cdTitleBar") || {}).textContent === "Beta chat");
    // (Ctrl+Shift+Tab goes the other way round the same order: Beta, Shop, Alpha, so from Beta to Alpha.)
    await p.keyboard.press("Control+Shift+Tab");
    await p.waitForFunction(() => (document.querySelector("#cdTitleBar") || {}).textContent === "Alpha chat");
    // Ctrl+W: the new-chat screen; the chat is still in the list.
    await p.keyboard.press("Control+w");
    await p.waitForSelector("#cdNlForm");
    assert.ok(await p.$(".gf-item[data-chat='c1']"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("P4 Ctrl+Shift+I and Ctrl+Shift+E open the model and effort menu on their part; 1–9 picks; Ctrl+; starts a side question; Ctrl+Shift+S selects an element in the Browser", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    await p.focus("#cdIn");
    await p.keyboard.press("Control+Shift+I");
    await p.waitForSelector(".cd-mdd-me");
    assert.equal(await p.evaluate(() => document.activeElement.hasAttribute("data-me-model")), true);
    await p.keyboard.press("Escape");
    await p.waitForSelector(".cd-mdd-me", { state: "detached" });
    await p.keyboard.press("Control+Shift+E");
    await p.waitForSelector(".cd-mdd-me");
    assert.equal(await p.evaluate(() => document.activeElement.hasAttribute("data-me-effort")), true);
    await p.keyboard.press("2");
    await p.waitForSelector(".cd-mdd-me", { state: "detached" });
    assert.match(await p.textContent("#cdModelEff"), /Medium/);
    // Ctrl+; : the box asks a side question.
    await p.fill("#cdIn", "what is this file");
    await p.keyboard.press("Control+;");
    assert.equal(await p.inputValue("#cdIn"), "/btw what is this file");
    await p.fill("#cdIn", "");
    // Ctrl+Shift+S: the Browser pane opens; with a page in it, the picked element becomes a chip in the box.
    await p.keyboard.press("Control+Shift+S");
    await p.waitForFunction(() => /Open a page in the Browser first/.test((document.querySelector(".cd-keyhint") || {}).textContent || ""));
    await p.evaluate((f) => { window.__brFn({ folder: f, url: "http://localhost:3000/", title: "Shop" }); window.__pick = { ok: true, url: "http://localhost:3000/", title: "Shop", element: { tag: "button", path: "main > button.go", text: "Go", html: "<button class=\"go\">Go</button>" } }; }, SHOP);
    await p.keyboard.press("Control+Shift+S");
    await p.waitForFunction(() => [...document.querySelectorAll(".cd-paste-chip .cd-file-n")].some((x) => x.textContent === "Browser element"));
    const sent = (await p.evaluate(() => window.__calls)).filter((c) => c[0] === "pick");
    assert.deepEqual(sent.at(-1), ["pick", SHOP, false]);
    await p.fill("#cdIn", "make this bigger");
    await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => document.body.textContent.includes("Answer 2."));
    const turn = (await p.evaluate(() => window.__calls)).filter((c) => c[2] === "/turn").at(-1);
    assert.match(turn[3], /^make this bigger\n\nThe element I selected in the Browser pane, on http:\/\/localhost:3000\/ \(Shop\):\nElement: <button>\nCSS path: main > button\.go\nText: Go\nMarkup:\n<button class="go">Go<\/button>$/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("P5 ultrathink in the box shows in a rainbow where it counts, and the turn is sent as typed", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    await p.click("#cdIn");
    await p.keyboard.type("please ultrathink about the cache");
    await p.waitForSelector(".cd-in-ut:not([hidden]) .cd-ut");
    assert.equal(await p.textContent(".cd-in-ut .cd-ut"), "ultrathink");
    const geo = await p.evaluate(() => { const a = document.querySelector(".cd-in-ut").getBoundingClientRect(), i = document.querySelector("#cdIn"), b = i.getBoundingClientRect(); return [Math.round(a.left - b.left), Math.round(a.top - b.top), Math.round(a.width - i.clientWidth)]; });
    assert.deepEqual(geo, [0, 0, 0], "the layer sits on the box");
    await shot(p, "03-ultrathink");
    await p.fill("#cdIn", 'what does "ultrathink" do');
    await p.dispatchEvent("#cdIn", "input");
    await p.waitForSelector(".cd-in-ut[hidden]", { state: "attached" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("P6 /clear <name>: the note names the conversation before it, and /rewind's /resume entry carries the name", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await chat(browser);
    await p.fill("#cdIn", "/clear first try");
    await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => document.body.textContent.includes("The conversation before it is named “first try”"));
    await p.fill("#cdIn", "/rewind");
    await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => document.body.textContent.includes("/resume (previous session): first try"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
