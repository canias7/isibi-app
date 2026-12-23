// YOUR OWN COMMAND IN A LOCAL CHAT, AND THREE THINGS SEEN IN THE SAME LIVE TEST (2026-12-05).
//
// 1. "! command" typed in a local chat was sent to the AI as words and nothing ran: only the old cloud route turned a
//    leading "!" into the turn's `shell` field (src/coder-routes.mjs); the local path (localSend, ltBody, then the runner's
//    POST /turn) never set it, and the runner runs an own command only when `shell` is given. Claude Code's shell mode: "! npm
//    test" runs the command directly, "without Claude interpreting or approving it", and "adds the command and its output to
//    the conversation"; queued ones "run one at a time"; sandboxing.md: "a command you enter at the ! shell-mode prompt runs
//    unsandboxed". Here: the page sends `shell` (with and without a space after the "!"), a bare "!" is refused with words,
//    one typed while Coder works waits and runs alone when the turn ends, Plan runs it too, and nothing that was not typed
//    (a pull request's comments, a scheduled prompt) is ever taken for a command. The real runner then runs it without
//    asking, outside the chat's folder too, shows "You ran" with what it printed, and gives both to the model.
// 2. The "Allow this site?" card says its reason once, on two plain lines.
// 3. /sandbox, Config: "Locked" shows each name once; the panel keeps one height and its body scrolls inside it.
// 4. The round Browser button never covers the folder's path under Environment.
//
// In the browser, with the desktop bridge stubbed and a stub runner. Every check is an in-page waitForFunction on the live
// elements, never a fixed sleep or a kept handle.
//   BANG_SHOTS=<folder> BANG_TAG=before|after [BANG_PUB=<an older public/ folder>]  writes the owner's screenshots only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";
import { protectedPaths } from "../container/coder-local-sandbox.mjs";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
const SHOTS = process.env.BANG_SHOTS || "", TAG = process.env.BANG_TAG || "after";

test("BL1 the page's wiring: a typed \"!\" becomes the turn's shell field; only what was typed or queued; the styles are in both sheets; no vendor names", () => {
  assert.match(PAGE, /const localBang = \(text\) => \(\/\^!\/\.test\(String\(text \|\| ''\)\) \? String\(text\)\.replace\(\/\^!\\s\*\/, ''\)\.trim\(\) : null\);/);
  assert.match(PAGE, /return busy\(\) \? localQueue\(t, now\) : localSend\(t, \{ typed: true \}\);/, "the message box's own path says it was typed");
  assert.match(PAGE, /const bang = opts && opts\.typed === true && !pics\.length && !att\.length \? localBang\(text\) \|\| '' : '';/, "never with a picture or a file, never unless typed");
  assert.match(PAGE, /text: bang \? '' : turn \? turn\.text : text, \.\.\.\(bang \? \{ shell: bang \} : \{\}\)/, "the runner gets `shell`, and no words for the AI");
  // What is sent for you is never a command: a /loop round, a held batch of line comments. (A pull request's failing checks
  // and comments, which strangers write, are no longer sent at all: the card's Auto-fix was removed on 2026-12-05.)
  assert.equal(PAGE.includes("localSend(next.text"), false);
  assert.match(PAGE, /setTimeout\(\(\) => localSend\(w, \{ auto: true \}\), 0\);/);
  assert.match(PAGE, /localSend\(text, \{ auto: true, nobody: true, shown: shown\.slice\(0, 300\) \}\)/, "a scheduled task's run (local-cron-1207)");
  assert.match(PAGE, /setTimeout\(\(\) => localSend\(w, \{ auto: true \}\), 0\)/);
  // (2026-12-13, reliab-1213: a message that waited goes out through localQueueGo, on screen or not, and again when its chat
  // is opened; so the turn's end and a stopped send no longer have their own, and localQueueGo has three.)
  assert.equal((PAGE.match(/typed: true/g) || []).length, 8, "the box, /plan's task (typed-cmds-1206), a command that waited (chat-queue-1222), localQueueSend's (on screen: the turn's end, a chat opened with a message waiting, opened meanwhile), localQueueGo's own (not on screen), a message typed on the phone, open or not on screen (remote-control-1210), and /btw's Fork to a helper (skills-1215)");
  assert.match(CSS, /\.cd-pl-d\.cd-pl-stack \{/); assert.match(CSS, /\.cd-sbx > \.cd-sbx-body \{/); assert.match(CSS, /ul\.cd-sbx-chips \{/);
  assert.match(DARK, /ul\.cd-sbx-chips li code \{/, "the dark sheet was made again (it holds the colours only)");
  for (const [name, text] of [["coder.js", PAGE], ["coder.css", CSS], ["coder-dark.css", DARK]]) assert.equal(/Claude|Anthropic/.test(text), false, "no vendor names in " + name);
});

// ── The real runner ──────────────────────────────────────────────────────────────────────────────────────────────
const HARNESS = fileURLToPath(new URL("./local-bugs-harness.mjs", import.meta.url));
const AGENT = fileURLToPath(new URL("../container/", import.meta.url));
function runner(spec) {
  const dir = mkdtempSync(join(tmpdir(), "bang-"));
  const folder = join(dir, "shop"), home = join(dir, "home");
  mkdirSync(folder, { recursive: true }); mkdirSync(home, { recursive: true });
  const file = join(dir, "spec.json");
  writeFileSync(file, JSON.stringify({ agent: AGENT, folder, home, calls: [], waitMs: 60_000, ...spec(dir) }));
  const r = spawnSync(process.execPath, [HARNESS, file], { encoding: "utf8", timeout: 120_000, env: { ...process.env, CODER_ENABLE_PROMPT_SUGGESTION: "false" } });
  let out = null; try { out = JSON.parse(String(r.stdout || "").trim().split("\n").pop()); } catch { out = null; }
  return { out, dir, err: String(r.stderr || "").slice(-800), done: () => rmSync(dir, { recursive: true, force: true }) };
}
const noBash = { skip: process.platform === "win32" && "bash is not there" };

test("BL2 the runner, given `shell` as the page now sends it: the command runs without a card in Manual with Bash on Ask, outside the folder too, shows as You ran with its output, and the model is given both", noBash, () => {
  const t = runner((dir) => ({ mode: "default", answer: false, marks: ["bang-ok", "echo bang-ok"], turn: { text: "", shell: "touch " + JSON.stringify(join(dir, "outside-bang.txt")) + " && echo bang-ok", toolsPage: { choices: { bash: "ask" } } } }));
  try {
    assert.ok(t.out, "the harness answered: " + t.err);
    assert.equal(t.out.error, "", t.out.error);
    assert.equal(t.out.turn.status, 200);
    const ev = t.out.events;
    const u = ev.find((e) => e.type === "user");
    assert.equal(u.shell, true); assert.match(u.text, /^! touch .*outside-bang\.txt" && echo bang-ok$/);
    const b = ev.find((e) => e.type === "bash");
    assert.equal(b.verb, "You ran"); assert.equal(b.by, "owner");
    const res = ev.find((e) => e.type === "result" && e.id === b.id);
    assert.equal(res.code, 0); assert.match(res.output, /bang-ok/);
    assert.equal(ev.some((e) => e.type === "permission"), false, "no card: it is the person's own command");
    assert.equal(existsSync(join(t.dir, "outside-bang.txt")), true, "it ran, outside the chat's folder");
    assert.equal(t.out.marks.length, 1, "one answer of the AI's, after the command");
    assert.deepEqual(t.out.marks[0], { "bang-ok": true, "echo bang-ok": true }, "the AI was given the command and what it printed");
    assert.equal(t.out.result.status, "done");
  } finally { t.done(); }
});

test("BL3 the runner in Plan: your own command still runs (a mode is about what the AI may do)", noBash, () => {
  const t = runner((dir) => ({ mode: "plan", answer: false, turn: { text: "", shell: "echo planned > " + JSON.stringify(join(dir, "shop", "plan-bang.txt")) + " && echo plan-ok" } }));
  try {
    assert.ok(t.out, "the harness answered: " + t.err);
    assert.equal(t.out.error, "", t.out.error);
    const b = t.out.events.find((e) => e.type === "bash");
    assert.equal(b.verb, "You ran");
    assert.match(t.out.events.find((e) => e.type === "result" && e.id === b.id).output, /plan-ok/);
    assert.equal(readFileSync(join(t.dir, "shop", "plan-bang.txt"), "utf8").trim(), "planned");
  } finally { t.done(); }
});

// ── In the browser ───────────────────────────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = process.env.BANG_PUB ? process.env.BANG_PUB.replace(/\/?$/, "/") : new URL("../public/", import.meta.url).pathname;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
// (A folder some way down, as a real one is: the settings names are locked in it and in every folder above it.)
const FOLDER = "/Users/ana/work/clients/acme-stores/projects/shop-front";
const PROTECTED = protectedPaths(FOLDER, "/Users/ana");

/**
 * THE STUB RUNNER. A turn's steps follow what it was sent: `shell` (the person's own command: "You ran", its output, then
 * the AI's answer), the words "slow" (runs until the test says go: window.__go = true), "site" (the sandbox's site card),
 * anything else (answered at once). A message queued while it runs is read at once, as the runner reads it.
 */
const bridge = () => `(() => { window.__calls = []; window.__go = false;
  const cfg = { enabled: true, failIfUnavailable: false, excludedCommands: [], fsDisabled: false, allowWrite: [], denyWrite: [], denyRead: [], allowRead: [], allowedDomains: [], deniedDomains: [], denyEnv: [], dirs: [], autoAllow: false, allowUnsandboxed: true, strictAllowlist: false, ignoreViolations: {}, sources: {}, ignored: [], problems: [] };
  const check = { ok: true, kind: 'bwrap', why: '', deps: [] };
  let ev = [], last = null, kind = '', stage = 0, ans = {}, done = false, n = 0, turn = 0;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  const step = () => {
    if (done) return;
    if (kind === 'shell') { push({ type: 'bash', id: 'own' + turn, command: last.shell, verb: 'You ran', by: 'owner' }, { type: 'result', id: 'own' + turn, code: 0, output: 'bang-ok ' + turn }, { type: 'done', text: 'It printed bang-ok.' }); done = true; }
    else if (kind === 'slow') { if (stage === 0) { push({ type: 'text', text: 'Working on it.' }); stage = 1; } else if (window.__go) { push({ type: 'done', text: 'The slow turn is over.' }); done = true; } }
    else if (kind === 'site') {
      if (stage === 0) { push({ type: 'bash', id: 'b' + turn, command: 'curl -sS -m 20 -o /dev/null -w "%{http_code}\\\\n" https://example.com', desc: 'Fetch example.com HTTP status code', sandboxed: true, outside: '' }, { type: 'permission', pid: 'p1', tool: 'sandbox_host', host: 'example.com', port: 443, what: 'curl -sS -m 20 -o /dev/null -w "%{http_code}\\\\n" https://example.com', why: 'A sandboxed command wants to reach a site that is not on your allowed sites.' }); stage = 1; }
      else if (ans.p1) { push({ type: 'permanswer', pid: 'p1', choice: ans.p1 }, { type: 'result', id: 'b' + turn, code: 0, output: '200' }, { type: 'done', text: 'It answered 200.' }); done = true; }
    } else { push({ type: 'done', text: 'Done here.' }); done = true; }
  };
  window.gofartherDesktop = {
    desk: { apps: async () => [{ id: 'terminal', label: 'Terminal' }], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'shop-front', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
      if (path === '/sandbox' && q.method === 'GET') return { status: 200, body: { ok: true, status: { enabled: true, kind: 'bwrap', why: '', cfg }, check, cfg, sources: {}, problems: [], protected: ${JSON.stringify(PROTECTED)} } };
      if (path === '/turn') { last = q.body; kind = typeof q.body.shell === 'string' && q.body.shell ? 'shell' : String(q.body.text || '').trim(); stage = 0; ans = {}; done = false; ev = []; turn++; push(kind === 'shell' ? { type: 'user', text: q.body.shown || '! ' + q.body.shell, shell: true } : { type: 'user', text: q.body.shown || q.body.text }); return { status: 200, body: { ok: true } }; }
      if (path === '/queue') { if (!last || done) return { status: 200, body: { ok: false, notRunning: true } }; push({ type: 'user', text: q.body.text, qid: q.body.qid }); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { ans[q.body.pid] = q.body.choice; return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: true, branch: 'master', add: 1, del: 0, files: [{ path: 'auto.txt', add: 1, del: 0 }] } };
      if (path === '/git/prstatus') return { status: 200, body: { ok: true, pr: null } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: Object.assign({ running: !done, events: ev.slice(since), next: ev.length }, done ? { result: { status: 'done', messages: [...(last.messages || []), { role: 'user', content: last.shell ? '! ' + last.shell : last.text }, { role: 'assistant', content: 'ok' }] } } : {}) }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-shop1", name: "shop-front", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 2, at: Date.now(), status: "idle" };

async function site(browser, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block", deviceScaleFactor: 2 });
  await ctx.addInitScript(bridge());
  const errors = [];
  const meta = { ...LOCALP };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-shop1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: meta });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }] },
        ["GET " + P]: { project: meta, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total in cart.js." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Fixed." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
      };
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
  await p.click('.gf-item[data-chat="local-shop1"]');
  await p.waitForSelector("#cdIn");
  void o;
  return { p, errors, close: () => ctx.close() };
}
const send = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 }).then((h) => h.jsonValue());
const turns = (p) => p.evaluate(() => window.__calls.filter((c) => c[0] === "POST" && c[1] === "/turn").map((c) => (typeof c[2].shell === "string" ? { text: c[2].text, shell: c[2].shell, mode: c[2].mode } : { text: c[2].text, mode: c[2].mode })));
const queued = (p) => p.evaluate(() => window.__calls.filter((c) => c[0] === "POST" && c[1] === "/queue").map((c) => c[2].text));
/** Waits for the n-th turn to be over: its answer is on the page and the box is free again. */
const idle = (p, n, words) => p.waitForFunction(([k, w]) => window.__calls.filter((c) => c[1] === "/turn").length === k && document.body.textContent.includes(w) && !document.querySelector("#cdStop") && !!document.querySelector("#cdIn"), [n, words], { timeout: 15000 });

test("BL4 in a local chat: \"!cmd\" and \"! cmd\" go to the runner as the turn's shell and show as You ran with the output; a bare \"!\" says so; Plan runs it too; one typed while Coder works waits and runs alone after the turn; plain messages are as before", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    // No space after the "!".
    await send(p, "!echo bang-ok");
    await idle(p, 1, "It printed bang-ok.");
    assert.deepEqual(await turns(p), [{ text: "", shell: "echo bang-ok", mode: "auto" }], "a new chat starts in Auto (the owner, 2026-12-15)");
    assert.equal(await until(p, () => { const b = [...document.querySelectorAll(".cd-bubble-shell")].pop(); return b ? b.textContent : false; }), "!echo bang-ok", "the message shows as the command, as it was typed (no space added, 2026-12-05), in the shell look");
    // Its step, folded like any finished step; opened, it says who ran it and what it printed.
    await p.click('.cd-group-head[data-group="fown1"]');
    assert.equal(await until(p, () => { const r = document.querySelector('.cd-cmd-row[data-step="own1"]'); return r ? r.querySelector(".cd-cmd-verb").textContent + "|" + r.querySelector(".cd-cmd-text").textContent : false; }), "You ran|echo bang-ok");
    await p.click('.cd-cmd-row[data-step="own1"]');
    await p.waitForFunction(() => { const g = document.querySelector('.cd-group-head[data-group="fown1"]'); return !!g && /bang-ok 1/.test(g.parentElement.textContent); });
    // A space after it, and more than one word.
    await send(p, "!   touch ~/outside-bang-test.txt && echo bang-ok");
    await idle(p, 2, "It printed bang-ok.");
    assert.deepEqual((await turns(p))[1], { text: "", shell: "touch ~/outside-bang-test.txt && echo bang-ok", mode: "auto" });
    // A bare "!": nothing is sent, the page says what to do, the box keeps it.
    await send(p, "!");
    assert.equal(await until(p, () => { const e = document.querySelector(".cd-error, .cd-err, [role=alert]"); return /Write a command after !/.test(document.body.textContent) ? document.querySelector("#cdIn").value : false; }), "!");
    assert.equal((await turns(p)).length, 2);
    // Plan: your own command still goes as a command, and the turn carries the chat's mode.
    await p.fill("#cdIn", "");
    await p.evaluate(() => { const b = document.querySelector('#cdPlanSw'); const w = b.dataset.cur === 'plan' ? 'default' : 'plan'; b.click(); const r = document.querySelector('[data-mdd="cdPlanSw"][data-sw="' + w + '"]'); if (r) r.click(); });
    await p.waitForFunction(() => { const s = document.querySelector("#cdPlanSw"); return !!s && s.dataset.cur === "plan"; });
    await send(p, "! git status");
    await idle(p, 3, "It printed bang-ok.");
    assert.deepEqual((await turns(p))[2], { text: "", shell: "git status", mode: "plan" });
    await p.evaluate(() => { const b = document.querySelector('#cdPlanSw'); const w = b.dataset.cur === 'plan' ? 'default' : 'plan'; b.click(); const r = document.querySelector('[data-mdd="cdPlanSw"][data-sw="' + w + '"]'); if (r) r.click(); });
    await p.waitForFunction(() => { const s = document.querySelector("#cdPlanSw"); return !!s && s.dataset.cur !== "plan"; });
    // While Coder works: a plain message is handed to the running turn as before; a "!" command is not, it waits.
    await send(p, "slow");
    await p.waitForFunction(() => window.__calls.filter((c) => c[1] === "/turn").length === 4 && document.body.textContent.includes("Working on it."));
    await send(p, "also check the footer");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/queue"));
    await send(p, "!echo queued-one");
    assert.equal(await until(p, () => { const w = document.querySelector("[data-local-bang]"); return w ? w.querySelector(".cd-queued-label").textContent.trim().replace(/\s*✕$/, "") + "|" + w.querySelector(".cd-bubble-shell").textContent : false; }), "Runs when Coder is done|!echo queued-one");
    await send(p, "! echo queued-two");
    await p.waitForFunction(() => document.querySelectorAll("[data-local-bang]").length === 2);
    // ("slow" itself may have waited a moment for the turn before it to be saved, and is then offered to the runner first, which has no turn.)
    assert.deepEqual((await queued(p)).filter((t) => t !== "slow"), ["also check the footer"], "the commands were never handed to the running turn");
    assert.equal((await turns(p)).length, 4);
    // The turn ends: the first command runs alone, then the second.
    await p.evaluate(() => { window.__go = true; });
    await idle(p, 6, "The slow turn is over.");
    assert.deepEqual((await turns(p)).slice(3), [{ text: "slow", mode: "default" }, { text: "", shell: "echo queued-one", mode: "default" }, { text: "", shell: "echo queued-two", mode: "default" }]);
    await p.waitForFunction(() => !document.querySelector("[data-local-bang]"));
    // A waiting command taken back with ✕ comes back into the box and is not run.
    await p.evaluate(() => { window.__go = false; });
    await send(p, "slow");
    await p.waitForFunction(() => window.__calls.filter((c) => c[1] === "/turn").length === 7 && document.body.textContent.split("Working on it.").length > 2);
    await send(p, "!rm -rf build");
    await p.waitForFunction(() => !!document.querySelector("[data-local-bang] [data-unqueue-local]"));
    await p.click("[data-local-bang] [data-unqueue-local]");
    assert.equal(await until(p, () => (!document.querySelector("[data-local-bang]") && document.querySelector("#cdIn").value) || false), "!rm -rf build");
    await p.fill("#cdIn", "");
    await p.evaluate(() => { window.__go = true; });
    await idle(p, 7, "The slow turn is over.");
    // A plain message that only holds a "!" later on is a message.
    await send(p, "wow! it works");
    await idle(p, 8, "Done here.");
    assert.deepEqual((await turns(p))[7], { text: "wow! it works", mode: "default" });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

const rectOf = (p, sel) => p.evaluate((s) => { const x = document.querySelector(s); if (!x) return null; const r = x.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, sel);
const openPanel = async (p) => { await send(p, "/sandbox"); await p.waitForFunction(() => !!document.querySelector(".cd-sbx [data-sbx-pane]")); };
const tab = async (p, k) => { await p.click('.cd-sbx [data-sbx-tab="' + k + '"]'); await p.waitForFunction((x) => { const b = document.querySelector('.cd-sbx [data-sbx-tab="' + x + '"]'); return !!b && b.getAttribute("aria-selected") === "true" && !!document.querySelector('.cd-sbx [data-sbx-pane="' + x + '"]'); }, k); };

test("BL5 the site card says its reason once, on two plain lines with no dots; Allow and Deny are as before", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await send(p, "site");
    const card = await until(p, () => { const c = document.querySelector('.cd-pl.is-live[data-perm="p1"]'); const d = c && c.querySelector(".cd-pl-d"); return d ? { t: c.querySelector(".cd-pl-t").textContent, lines: [...d.querySelectorAll("span")].map((s) => s.textContent), dots: d.querySelectorAll("i").length, stack: d.classList.contains("cd-pl-stack"), dir: getComputedStyle(d).flexDirection, pills: [...c.querySelectorAll(".cd-pl-btn")].map((b) => b.dataset.permChoice) } : false; });
    assert.match(card.t, /Allow this site\?\s*example\.com/);
    assert.deepEqual(card.lines, ['A sandboxed command wants to reach it: curl -sS -m 20 -o /dev/null -w "%{http_code}\\n" https://example.com', "It is not on your allowed sites. Allow is for this chat."]);
    assert.equal(card.lines.join(" ").split("wants to reach").length - 1, 1, "the reason once");
    assert.equal(card.dots, 0); assert.equal(card.stack, true); assert.equal(card.dir, "column");
    assert.deepEqual(card.pills, ["yes", "no"]);
    await p.click('.cd-pl.is-live[data-perm="p1"] .cd-pl-btn[data-perm-choice="yes"]');
    await idle(p, 1, "It answered 200.");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("BL6 /sandbox, Config: Locked shows each name once (about a hundred paths before); the panel keeps one height on every tab, its body scrolls inside it, and the page behind never scrolls or moves it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    assert.ok(PROTECTED.length > 60, "the runner's real list for this folder is long: " + PROTECTED.length);
    await openPanel(p);
    const mode = await rectOf(p, ".cd-sbx");
    await tab(p, "config");
    const locked = await until(p, () => { const k = document.querySelector('.cd-sbx [data-sbx-list="locked"]'); return k ? { up: [...k.querySelectorAll('[data-sbx-lk="up"] code')].map((c) => c.textContent), here: [...k.querySelectorAll('[data-sbx-lk="here"] code')].map((c) => c.textContent), rest: [...k.querySelectorAll('[data-sbx-lk="rest"] code')].map((c) => c.textContent), heads: [...k.querySelectorAll(".cd-sbx-lk-h")].map((h) => h.textContent), tip: (k.querySelector('[data-sbx-lk="up"] code') || { dataset: {} }).dataset.tip } : false; });
    assert.deepEqual(locked.up, [".coder/settings.json", ".coder/settings.local.json", ".coder/skills", ".coder/agents", ".coder/commands", ".coder/hooks", ".coder/workflows", ".coder/scheduled_tasks.json", ".mcp.json"]);
    assert.ok(locked.here.includes(".git/hooks") && locked.here.includes(".zshrc") && locked.here.includes(".git/config"));
    assert.deepEqual(locked.rest, ["/Users/ana/.coder", "/Users/ana/.coder.json"]);
    assert.deepEqual(locked.heads, ["In this folder and the folders above it", "In this folder", "Elsewhere"]);
    assert.equal(locked.tip, "Locked in " + (FOLDER.split("/").length) + " folders");
    assert.equal(new Set([...locked.up, ...locked.here, ...locked.rest]).size, locked.up.length + locked.here.length + locked.rest.length, "nothing twice");
    assert.ok(locked.up.length + locked.here.length + locked.rest.length < 30);
    // One height, the same place, and the scrolling is the body's own.
    const config = await rectOf(p, ".cd-sbx");
    assert.deepEqual([config.x, config.y, config.w, config.h], [mode.x, mode.y, mode.w, mode.h], "the panel does not move or change size between tabs");
    const view = await p.evaluate(() => { const w = document.querySelector(".cd-sbx-wrap"), b = document.querySelector(".cd-sbx-body"), s = document.querySelector(".cd-sbx"); return { wrapScrolls: w.scrollHeight > w.clientHeight + 1, wrapFlow: getComputedStyle(w).overflowY, bodyScrolls: b.scrollHeight > b.clientHeight + 1, bodyFlow: getComputedStyle(b).overflowY, fits: s.getBoundingClientRect().bottom <= window.innerHeight, wide: b.scrollWidth > b.clientWidth + 1, page: document.documentElement.scrollWidth > window.innerWidth }; });
    assert.deepEqual(view, { wrapScrolls: false, wrapFlow: "hidden", bodyScrolls: true, bodyFlow: "auto", fits: true, wide: false, page: false });
    // The end of the body is reached by scrolling the body.
    await p.evaluate(() => { const b = document.querySelector(".cd-sbx-body"); b.scrollTop = b.scrollHeight; });
    await p.waitForFunction(() => { const b = document.querySelector(".cd-sbx-body"), k = document.querySelector('.cd-sbx [data-sbx-list="hidden-from-commands"]'); return !!k && k.getBoundingClientRect().bottom <= b.getBoundingClientRect().bottom + 1; });
    assert.deepEqual(await rectOf(p, ".cd-sbx"), config);
    await tab(p, "over");
    const over = await rectOf(p, ".cd-sbx");
    assert.deepEqual([over.x, over.y, over.w, over.h], [mode.x, mode.y, mode.w, mode.h]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("BL7 the round Browser button never covers the folder's path under Environment: the rows end before it, and take their room back when it is dragged away", { skip: "a local chat has no round Browser button or side panel since 2026-12-11 (the globe in the top bar opens the Browser)" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.waitForFunction(() => !!document.querySelector(".cd-bb") && document.querySelectorAll(".cd-rp-local > .cd-rp-sec .cd-rp-row").length >= 2);
    const over = () => p.evaluate(() => { const b = document.querySelector(".cd-bb").getBoundingClientRect(); return [...document.querySelectorAll(".cd-rp-local > .cd-rp-sec:first-child .cd-rp-row")].map((r) => { const a = r.getBoundingClientRect(); return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom; }); });
    await p.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector(".cd-rp-local > .cd-rp-sec")).paddingRight) > 40);
    assert.equal((await over()).some(Boolean), false, "no row under the button");
    const path = await p.evaluate(() => { const row = document.querySelectorAll(".cd-rp-local > .cd-rp-sec:first-child .cd-rp-row")[1], t = row.querySelector(".cd-ell"); return { text: t.textContent, cut: t.scrollWidth > t.clientWidth, right: t.getBoundingClientRect().right, button: document.querySelector(".cd-bb").getBoundingClientRect().left }; });
    assert.equal(path.text, FOLDER); assert.equal(path.cut, true, "a long path is cut short with …");
    assert.ok(path.right <= path.button - 6, "and ends before the button: " + JSON.stringify(path));
    // It still holds after the chat redraws (a message sent, a turn run).
    await send(p, "hello");
    await idle(p, 1, "Done here.");
    assert.equal((await over()).some(Boolean), false);
    // Dragged down into the chat: the rows get their whole width again.
    const b = await rectOf(p, ".cd-bb");
    await p.mouse.move(b.x + 26, b.y + 26); await p.mouse.down(); await p.mouse.move(b.x - 300, b.y + 400, { steps: 6 }); await p.mouse.up();
    await p.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector(".cd-rp-local > .cd-rp-sec")).paddingRight) < 20);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── The two hints for "!" say the same thing (2026-12-05) ────────────────────────────────────────────────────────
// The popup said "without the AI"; the line under the box said "then Coder answers what it printed", which is what happens.
//   BANG_HINT_SHOT=<file.png>  also saves the popup's picture (2x).
const BANG_POPUP = "Runs a command on this computer yourself; Coder then answers what it printed. For example: ! npm test";
test("BL9 the page's words: the \"!\" popup and the line under the box agree, and the old \"without the AI\" is gone", () => {
  const js = readFileSync(join(PUB, "coder.js"), "utf8");
  assert.ok(js.includes('<b>! command</b><span>' + BANG_POPUP + '</span>'), "the popup's words");
  assert.match(js, /Shell mode: runs this command on this computer, then Coder answers what it printed/);
  assert.doesNotMatch(js, /yourself, without the AI/);
});
test("BL10 in the browser: \"!\" alone shows the popup with the new words above the same promise under the box; with a command after it the line under the box stays", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.fill("#cdIn", "!");
    assert.equal(await until(p, () => { const b = document.querySelector(".cd-bang[role=note] .cd-mention-i"); return b && b.getBoundingClientRect().height > 0 ? b.querySelector("b").textContent + "|" + b.querySelector("span").textContent : false; }), "! command|" + BANG_POPUP);
    // The line under the box, shown at the same time, promises the same thing.
    const under = await until(p, () => { const h = document.querySelector(".cd-shellhint"); return h && getComputedStyle(h).display !== "none" && h.getBoundingClientRect().height > 0 ? h.textContent : false; });
    assert.match(under, /^Shell mode: runs this command on this computer, then Coder answers what it printed/);
    assert.ok(!/without the AI/.test(await p.evaluate(() => document.body.textContent)), "nothing on the page says the AI stays out of it");
    if (process.env.BANG_HINT_SHOT) await p.screenshot({ path: process.env.BANG_HINT_SHOT });
    // A command after the "!": the line under the box stays. (The popup goes: BL11.)
    await p.click("#cdIn"); await p.keyboard.type(" npm test");
    await p.waitForFunction(() => { const h = document.querySelector(".cd-shellhint"); return document.querySelector("#cdIn").value === "! npm test" && !!h && h.getBoundingClientRect().height > 0; });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── The "!" popup goes when a command follows the "!" (2026-12-05, the owner: "Ok fix") ──────────────────────────────
// It stayed on screen over "! npm test" until the page was next drawn: the box's input handler asked "was a popup showing?"
// with the NEW text already in S.draft, so the answer was no and nothing was redrawn. Claude Code's bash mode shows its hint
// for the bare "!" only. Now the popup is put in and taken out in place, and the box itself is never replaced under the typing.
//   BANG_POPUP_SHOTS=<folder>  also saves the two pictures (2x): the bare "!" with the popup, "! npm test" without it.
test("BL11 in the browser: the \"!\" popup is there for a bare \"!\", goes as soon as a command is typed after it and comes back when it is deleted; the box is the same box throughout, with its focus, caret and every character", skip, async () => {
  const browser = await chromium.launch();
  const shots = process.env.BANG_POPUP_SHOTS || "";
  if (shots) mkdirSync(shots, { recursive: true });
  try {
    const { p, errors } = await site(browser);
    const popup = (on) => p.waitForFunction((want) => { const b = document.querySelector(".cd-composewrap > .cd-bang"); return (!!b && b.getBoundingClientRect().height > 0) === want && document.querySelectorAll(".cd-bang").length === (want ? 1 : 0); }, on, { timeout: 5000 });
    const box = () => p.evaluate(() => { const i = document.querySelector("#cdIn"), h = document.querySelector(".cd-shellhint"); return { value: i.value, same: window.__swapped === 0, focused: document.activeElement === i, caret: [i.selectionStart, i.selectionEnd], shell: !!h && getComputedStyle(h).display !== "none" && h.getBoundingClientRect().height > 0 }; });
    await p.click("#cdIn");
    // (Asked right after the box's own handler has run for each change: is the box still the one that was typed in? The page
    // also redraws on its own, when a chat's pull-request state arrives for one, and that is not what is being held here.)
    await p.evaluate(() => { window.__swapped = 0; document.addEventListener("input", (e) => { if (e.target.id === "cdIn" && document.querySelector("#cdIn") !== e.target) window.__swapped++; }); });
    // The bare "!": the popup, in its place straight above the box.
    await p.keyboard.type("!");
    await popup(true);
    assert.deepEqual(await box(), { value: "!", same: true, focused: true, caret: [1, 1], shell: true });
    assert.equal(await p.evaluate(() => { const b = document.querySelector(".cd-bang"); const n = b.nextElementSibling && b.nextElementSibling.classList.contains("cd-turnhold") ? b.nextElementSibling.nextElementSibling : b.nextElementSibling; return b.textContent + "|" + (n && n.id); }), "! command" + BANG_POPUP + "|cdForm");
    if (shots) await p.screenshot({ path: join(shots, "1-bare-bang-with-popup.png") });
    // A space alone is still the bare "!".
    await p.keyboard.type(" ");
    await popup(true);
    // The command: the popup goes with its first letter, and every letter typed is in the box.
    await p.keyboard.type("n");
    await popup(false);
    assert.deepEqual(await box(), { value: "! n", same: true, focused: true, caret: [3, 3], shell: true });
    await p.keyboard.type("pm test");
    await popup(false);
    assert.deepEqual(await box(), { value: "! npm test", same: true, focused: true, caret: [10, 10], shell: true }, "the line under the box stays");
    if (shots) await p.screenshot({ path: join(shots, "2-command-typed-no-popup.png") });
    // The caret in the middle stays where it is while typing there.
    for (let i = 0; i < 4; i++) await p.keyboard.press("ArrowLeft");
    await p.keyboard.type("x");
    assert.deepEqual(await box(), { value: "! npm xtest", same: true, focused: true, caret: [7, 7], shell: true });
    await popup(false);
    // Deleted back to the bare "!": the popup is back, once.
    await p.keyboard.press("End");
    for (let i = 0; i < "npm xtest".length; i++) await p.keyboard.press("Backspace");
    await popup(true);
    assert.deepEqual(await box(), { value: "! ", same: true, focused: true, caret: [2, 2], shell: true });
    await p.keyboard.press("Backspace");
    await popup(true);
    // Typed straight after the "!", with no space.
    await p.keyboard.type("ls");
    await popup(false);
    assert.deepEqual(await box(), { value: "!ls", same: true, focused: true, caret: [3, 3], shell: true });
    // The box emptied: no popup, no shell line.
    for (let i = 0; i < 3; i++) await p.keyboard.press("Backspace");
    await popup(false);
    assert.deepEqual(await box(), { value: "", same: true, focused: true, caret: [0, 0], shell: false });
    // Pasted whole: no popup for a command, the popup for a pasted "!".
    await p.evaluate(() => { const i = document.querySelector("#cdIn"); i.value = "! git status"; i.dispatchEvent(new Event("input", { bubbles: true })); });
    await popup(false);
    await p.evaluate(() => { const i = document.querySelector("#cdIn"); i.value = "!"; i.dispatchEvent(new Event("input", { bubbles: true })); });
    await popup(true);
    // After the page is drawn again the popup is still there once, in the same place.
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.body.textContent.includes("Write a command after !"));
    await popup(true);
    assert.equal(await p.evaluate(() => (() => { const s = document.querySelector(".cd-bang").nextElementSibling; return (s.classList.contains("cd-turnhold") ? s.nextElementSibling : s).id; })()), "cdForm");
    assert.deepEqual(await turns(p), [], "a bare \"!\" ran nothing");
    // The same fault, the same line, for "/": the list of commands went on showing over "/compact now". It goes now too.
    await p.fill("#cdIn", "");
    await popup(false);
    await p.click("#cdIn"); await p.keyboard.type("/comp");
    await p.waitForFunction(() => !!document.querySelector('.cd-composewrap > .cd-slash [data-slash="/compact"]'));
    await p.keyboard.type("act now");
    await p.waitForFunction(() => !document.querySelector(".cd-slash") && document.querySelector("#cdIn").value === "/compact now");
    assert.deepEqual(await p.evaluate(() => { const i = document.querySelector("#cdIn"); return [document.activeElement === i, i.selectionStart]; }), [true, 12]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
test("BL12 the page's code: the box's input handler asks what is on screen, and the popup is put in and taken out in place", () => {
  const js = readFileSync(join(PUB, "coder.js"), "utf8");
  assert.match(js, /function bangSync\(wrap\) \{/);
  assert.match(js, /const wrap = input\.closest\('\.cd-composewrap'\); bangSync\(wrap\);/);
  assert.doesNotMatch(js, /const had = [^\n]*bangHTML\(\)/, "never asked of the new text again");
});

// ── The owner's screenshots (only with BANG_SHOTS) ───────────────────────────────────────────────────────────────
test("BL8 screenshots of the three changes, for the owner", { skip: !SHOTS ? "set BANG_SHOTS to take them" : !chromium ? "playwright not installed" : false }, async () => {
  const browser = await chromium.launch();
  try {
    const { p } = await site(browser);
    await p.waitForFunction(() => !!document.querySelector(".cd-bb") && document.querySelectorAll(".cd-rp-local .cd-rp-row").length >= 2);
    await p.screenshot({ path: join(SHOTS, TAG + "-4-browser-button-and-path.png") });
    await send(p, "site");
    await p.waitForFunction(() => !!document.querySelector('.cd-pl.is-live[data-perm="p1"] .cd-pl-btn'));
    await p.screenshot({ path: join(SHOTS, TAG + "-2-site-card.png") });
    await p.click('.cd-pl.is-live[data-perm="p1"] .cd-pl-btn[data-perm-choice="yes"]');
    await idle(p, 1, "It answered 200.");
    await openPanel(p);
    await p.screenshot({ path: join(SHOTS, TAG + "-3a-sandbox-mode.png") });
    await tab(p, "config");
    await p.waitForFunction(() => !!document.querySelector('.cd-sbx [data-sbx-list="locked"]'));
    await p.screenshot({ path: join(SHOTS, TAG + "-3b-sandbox-config.png") });
    // (The end of the Config tab: scrolled inside the panel; in an older page, the whole page behind it.)
    const moved = await p.evaluate(() => { const b = document.querySelector(".cd-sbx-body"), w = document.querySelector(".cd-sbx-wrap"); const x = b.scrollHeight > b.clientHeight + 1 ? b : w; x.scrollTop = x.scrollHeight; return x.scrollTop > 0; });
    if (moved) await p.screenshot({ path: join(SHOTS, TAG + "-3c-sandbox-config-end.png") });
  } finally { await browser.close(); }
});
