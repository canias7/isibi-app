// PLAN'S ONE-TIME NOTE (owner, 2026-12-14, "fix 2"): in Plan, a command a row's Always allow approves still runs with no card,
// as in Claude Code (agent-sdk/permissions, Plan mode: only a shell command "that no allow rule approves" is reviewed or
// asked). Claude Code says so once where plan mode will not ask (2.1.299); Coder says it once in the chat, and its Plan
// wording no longer promises that nothing changes. A scripted AI (no model is called). PLANNOTE_SHOT=<dir> saves pictures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { runCoder } from "../container/coder-agent.mjs";
import { bashDecision, fileToolDecision, planCommandsNote, planUnaskedShells } from "../container/coder-perms.mjs";
import { applyToolChoices, SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const pageRules = (choices) => applyToolChoices({ allow: [], ask: [], deny: [] }, choices, { starting: true });
const NOTE = "Bash is set to Always allow on your Permissions page, so in Plan Coder won't ask before running commands, and a command can change files. File edits still wait for your approval. To be asked first, set Bash to Ask.";

test("PN1 the note's words: only when the page's Bash or PowerShell is Always allow", () => {
  assert.equal(planCommandsNote(pageRules({ bash: "allow" })), NOTE);
  assert.deepEqual(planUnaskedShells(pageRules({ bash: "allow" })), ["Bash"]);
  assert.equal(planCommandsNote(pageRules({})), "", "Bash starts at Ask: nothing to say");
  assert.equal(planCommandsNote(pageRules({ bash: "ask" })), "");
  assert.equal(planCommandsNote(pageRules({ bash: "deny" })), "");
  assert.equal(planCommandsNote(pageRules({ write: "allow", edit: "allow" })), "", "file edits are held in Plan whatever their rows say");
  assert.equal(planCommandsNote(pageRules({ bash: "allow", powershell: "allow" })), "Bash and PowerShell are set to Always allow on your Permissions page, so in Plan Coder won't ask before running commands, and a command can change files. File edits still wait for your approval. To be asked first, set them to Ask.");
  assert.equal(planCommandsNote(null), "");
  assert.doesNotMatch(NOTE, /Claude|Anthropic|\p{Extended_Pictographic}/u);
});

test("PN2 what the note describes is what the gate does: in Plan an allowed command runs, Ask asks, a file edit is held", () => {
  const cwd = "/w/app", opts = { mode: "plan", cwd, workdirs: [cwd], home: "/home/u" };
  for (const cmd of ["touch a.txt", "mkdir out", "git checkout -b x"]) {
    assert.equal(bashDecision(cmd, { ...opts, rules: pageRules({ bash: "allow" }) }).verdict, "allow", cmd);
    assert.notEqual(bashDecision(cmd, { ...opts, rules: pageRules({ bash: "ask" }) }).verdict, "allow", cmd + " with Ask");
  }
  assert.notEqual(fileToolDecision("write", cwd + "/a.txt", { mode: "plan", rules: pageRules({ bash: "allow", write: "allow" }), cwd, workdirs: [cwd] }).verdict, "allow", "a file write in Plan is not run by Always allow");
});

const call = (name, args, id = name + Math.random().toString(36).slice(2, 7)) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });
const say = (content, calls = []) => ({ message: { role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) }, usage: { in: 1, out: 1 } });
const scripted = (steps) => { let i = 0; return { send: async () => steps[Math.min(i++, steps.length - 1)] }; };
async function turn({ mode, choices, steps = [say("", [call("bash", { command: "touch a.txt" })]), say("", [call("bash", { command: "ls" })]), say("Here is what I found.")] }) {
  const events = [], ran = [];
  await runCoder({ send: scripted(steps).send, exec: async (c) => { ran.push(typeof c === "string" ? c : JSON.stringify(c)); return { code: 0, output: "" }; }, emit: (e) => events.push(e), toolSearch: "false", root: "/w/app", home: "/home/u" }, { text: "look around", mode, rules: pageRules(choices) });
  return { events, ran, notes: events.filter((e) => e.type === "note" && e.planNote === true) };
}

test("PN3 a turn in Plan with Bash on Always allow: the note once, before the first step, and the command runs with no card", async () => {
  const { events, ran, notes } = await turn({ mode: "plan", choices: { bash: "allow" } });
  assert.equal(notes.length, 1, "once in a turn of three steps");
  assert.equal(notes[0].text, NOTE);
  const at = events.indexOf(notes[0]), firstStep = events.findIndex((e) => e.type === "bash");
  assert.ok(firstStep < 0 || at < firstStep, "said before the first command");
  assert.ok(ran.some((c) => /touch a\.txt/.test(c)), "the allowed command ran: " + ran.join(" | "));
  assert.equal(events.filter((e) => e.type === "permission").length, 0, "no card");
});

test("PN4 no note with Bash on Ask in Plan, and none outside Plan", async () => {
  assert.equal((await turn({ mode: "plan", choices: { bash: "ask" }, steps: [say("Nothing to run.")] })).notes.length, 0);
  assert.equal((await turn({ mode: "plan", choices: {}, steps: [say("Nothing to run.")] })).notes.length, 0);
  assert.equal((await turn({ mode: "default", choices: { bash: "allow" } })).notes.length, 0);
});

test("PN5 the words no longer promise that nothing changes in Plan", () => {
  const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8"), DOCS = readFileSync(new URL("../public/docs.html", import.meta.url), "utf8");
  assert.doesNotMatch(JS, /nothing that changes things runs until you approve the plan/);
  assert.doesNotMatch(JS, /changes nothing until you say go/);
  assert.doesNotMatch(JS, /nothing changes until you approve it/);
  assert.doesNotMatch(JS, /Plan: Coder only looks/);
  assert.match(JS, /\['plan', 'Plan', 'Looks and plans first, file edits wait until you say go'\]/);
  assert.match(JS, /In Plan, Coder looks and plans, and file edits wait for your approval\. A command set to Always allow still runs without asking in Plan, and it can change files\./);
  assert.doesNotMatch(DOCS, /Coder only looks around/);
  assert.match(DOCS, /A command set to Always allow on the Permissions page still runs without asking, and it can change files; the chat tells you once\./);
  assert.match(readFileSync(new URL("../container/coder-docs.txt", import.meta.url), "utf8"), /still runs without asking, and it can change files; the chat tells you once\./);
});

// THE PAGE: the note is drawn once in a chat, however many turns sent it; the menu's and the Permissions page's words.
const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef", FOLDER = "/Users/ana/work/calc";
const bridge = () => `(() => { window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (q) => { const path = q.path.split('?')[0];
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') return { status: 200, body: { running: false, events: [], next: 0 } };
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-pn1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "plan", turn: 2, at: Date.now(), status: "idle" };
const EVENTS = [
  { type: "user", text: "Look at how the cart adds things up." },
  { type: "mode", mode: "plan", by: "user" },
  { type: "note", text: NOTE, planNote: true },
  { type: "bash", id: "a1", command: "ls src" }, { type: "result", id: "a1", code: 0, output: "cart.js" },
  { type: "done", text: "The cart adds each line in cart.js." },
  { type: "user", text: "And the tax?" },
  { type: "note", text: NOTE, planNote: true },
  { type: "done", text: "Tax is worked out in tax.js." },
];
async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: "light" });
  await ctx.addInitScript(bridge());
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-pn1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "plan" });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: { bash: "allow" } });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-pn1", title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }] },
        ["GET " + P]: { project: LOCALP, events: EVENTS, messages: [{ role: "user", content: "Calc" }, { role: "assistant", content: "Looked." }], queue: [] },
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
  await p.click('.gf-item[data-chat="local-pn1"]');
  await p.waitForSelector("#cdPlanSw");
  return { p, errors };
}
const SHOT = process.env.PLANNOTE_SHOT || "";
const shot = async (p, n) => { if (SHOT) { mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: join(SHOT, n) }); } };

test("PN6 the page: the note is drawn once in the chat; the mode menu and the Permissions page say what Plan really holds", { skip: !chromium && "playwright not installed" }, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.locator(".cd-ai", { hasText: "Tax is worked out" }).waitFor({ timeout: 15000 });
    const notes = p.locator(".cd-localnote", { hasText: "set to Always allow on your Permissions page" });
    assert.equal(await notes.count(), 1, "two turns sent it, the chat shows it once");
    assert.equal((await notes.first().innerText()).trim(), NOTE);
    await shot(p, "1-note-in-chat.png");
    await p.click("#cdPlanSw");
    await p.waitForSelector(".cd-mdd");
    assert.match(await p.locator('.cd-mdd-row[data-sw="plan"]').innerText(), /Looks and plans first, file edits wait until you say go/);
    await shot(p, "2-mode-menu.png");
    await p.keyboard.press("Escape");
    await p.click("#gfGear");
    await p.click('.cd-set-item[data-set="permissions"]');
    await p.waitForSelector(".cd-set-page .cd-tools .cd-tl-row");
    const intro = await p.textContent(".cd-tools .cd-sure-text:not(.cd-tl-lede)");
    assert.match(intro, /In Plan, Coder looks and plans, and file edits wait for your approval\. A command set to Always allow still runs without asking in Plan, and it can change files\./);
    assert.doesNotMatch(intro, /nothing that changes things runs/);
    await shot(p, "3-permissions-intro.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
