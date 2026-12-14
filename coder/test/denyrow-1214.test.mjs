// WHAT SHOWS AFTER YOU SAY NO TO AN ASK (the owner, 2026-12-14: "match Claude Code", all three pieces).
//
// From Claude Code's changelog (the wording only; its screen was not seen):
//   2.1.323 "a collapsed tool call ... after you rejected it with a reason: it now shows "Not run · rejected""
//   2.1.329 "resumed sessions showing "Rejected" or "Declined" for edits, questions and plans that were cut off"
//   2.1.327 "a rejected write now shows a short preview"
//   2.1.288 "the "What should Claude do instead?" hint showing on the Interrupted row after sending queued messages"
//   2.1.319 "faint gray secondary text, such as hints ... and rejected-action messages"
//
// Held here:
//  DR1 the real runner: a plain No on a command, a write and an edit ends the turn with the result "Not run: you said no."
//      and one `interrupted` event, and Grok is asked nothing more (one request); a No with words goes on (two requests)
//      and has no such event.
//  (The look, the owner's from mockups, 2026-12-14: grey step-style lines, "Write new.txt · Rejected" with its preview
//  folded shut until clicked and labelled "not written", "Use Pages · Not run · rejected", "Plan · Rejected".)
//  DR2 the page, a denied command: its step reads "Not run · rejected" (grey, no red ✕), then "Interrupted · What should
//      Coder do instead?"; the same after a reload; the hint puts the cursor in the message box.
//  DR3 a denied write: "Rejected" and a short preview of what it was going to write (8 lines, "Show 6 more lines").
//  DR4 a denied edit: "Rejected" and its lines taken out and added.
//  DR5 a denied "Use Pages" (no step of its own): one line, "Use Pages … Not run · rejected", then Interrupted.
//  DR6 a declined question: "Declined"; the turn goes on, so no Interrupted row.
//  DR7 a rejected plan: one line, "Plan · Rejected"; the turn goes on (Coder keeps planning), no Interrupted row.
//  DR8 "No, and tell Coder…" with words: "Rejected" with the words beside it, the preview, the turn goes on, no Interrupted.
//  DR9 never for what was not your No: a turn a reload cut off while its ask waited, a Stop, a hook's No, an answer that
//      never came; and the hint goes once the next message is sent, while "Interrupted" stays.
//  DR10 the phone's Remote Control view draws the same row and hint.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const SHOT = process.env.DENYROW_SHOT || "";
const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/calc";
const LINES14 = Array.from({ length: 14 }, (_, i) => "line " + (i + 1));

// ── DR1: the real runner, with a scripted model ──────────────────────────────
function runner(extra) {
  const dir = mkdtempSync(join(tmpdir(), "denyrow-"));
  try {
    const folder = join(dir, "folder"), home = join(dir, "home");
    mkdirSync(folder); mkdirSync(home);
    writeFileSync(join(folder, "notes.txt"), "one\ntwo\nthree\n");
    const spec = join(dir, "spec.json");
    writeFileSync(spec, JSON.stringify({ agent: fileURLToPath(new URL("../container/", import.meta.url)), folder, home, mode: "default", text: "go", waitMs: 30000, ...extra }));
    const r = spawnSync(process.execPath, [fileURLToPath(new URL("./local-bugs-harness.mjs", import.meta.url)), spec], { encoding: "utf8", timeout: 90000 });
    return JSON.parse(String(r.stdout || "").trim().split("\n").pop() || "{}");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const afterUser = (o) => o.events.slice(o.events.findIndex((e) => e.type === "user") + 1);

test("DR1 the real runner: a plain No ends the turn with one `interrupted` event and no further request to the model; a No with words goes on", () => {
  const cmd = runner({ answerChoice: "no", calls: [{ name: "bash", args: { command: "rm notes.txt", description: "Remove notes" } }] });
  assert.equal(cmd.error, "");
  assert.deepEqual(afterUser(cmd).map((e) => e.type), ["bash", "permission", "permanswer", "result", "interrupted"]);
  assert.equal(afterUser(cmd).find((e) => e.type === "result").output, "Not run: you said no.");
  assert.equal(cmd.result.status, "done");
  assert.equal(cmd.result.messages[cmd.result.messages.length - 1].content, "[Request interrupted by the owner for tool use]");
  assert.equal(cmd.rounds.length, 1, "no closing words: Grok is asked nothing after the No");
  assert.ok(!afterUser(cmd).some((e) => e.type === "done" || e.type === "text"));

  const write = runner({ answerChoice: "no", calls: [{ name: "write", args: { path: "new.txt", content: LINES14.join("\n") + "\n" } }] });
  assert.equal(write.error, "");
  assert.deepEqual(afterUser(write).map((e) => e.type), ["bash", "permission", "permanswer", "result", "interrupted"]);
  const wask = afterUser(write).find((e) => e.type === "permission");
  assert.equal(wask.tool, "write"); assert.equal(wask.change.kind, "create");
  assert.deepEqual(wask.change.lines, LINES14.map((l) => "+" + l), "the ask carries what it was going to write: the page's preview");
  assert.equal(write.rounds.length, 1);

  const edit = runner({ answerChoice: "no", calls: [{ name: "read", args: { path: "notes.txt" } }, { name: "edit", args: { path: "notes.txt", old: "two", new: "TWO", old_string: "two", new_string: "TWO" } }] });
  assert.equal(edit.error, "");
  const ee = afterUser(edit);
  assert.deepEqual(ee.slice(-4).map((e) => e.type), ["permission", "permanswer", "result", "interrupted"]);
  assert.deepEqual(ee.find((e) => e.type === "permission").change.lines, ["-two", "+TWO"]);
  assert.equal(ee.filter((e) => e.type === "interrupted").length, 1);

  const said = runner({ answerChoice: "no", answerComment: "Use a different name", calls: [{ name: "write", args: { path: "new.txt", content: "hello\n" } }] });
  assert.equal(said.error, "");
  const se = afterUser(said).map((e) => e.type);
  assert.deepEqual(se.slice(0, 5), ["bash", "permission", "permanswer", "result", "done"], "a No with words: the turn goes on to the answer");
  assert.ok(!se.includes("interrupted"), "and it was not interrupted");
  assert.equal(afterUser(said).find((e) => e.type === "permanswer").comment, "Use a different name");
  assert.ok(said.rounds.length >= 2, "Grok is asked again, with the words");
});

// ── The page, with the desktop bridge and a runner that answers as the real one does (DR1's records) ─────────────────────
const bridge = () => `(() => { window.__calls = []; window.__saves = [];
  let ev = [], last = null, stage = 0, ans = null, n = 0, result = null;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  const step = () => {
    if (stage === 0) { push(...window.__EV); stage = window.__PID ? 2 : 3; if (stage === 3) result = { status: 'done', messages: [{ role: 'user', content: last.text }] }; return; }
    if (stage === 2 && ans) { push({ type: 'permanswer', pid: window.__PID, choice: ans.choice, ...(ans.comment ? { comment: ans.comment } : {}) }); push(...window.__AFTER(ans)); stage = 3; result = { status: 'done', messages: [{ role: 'user', content: last.text }] }; }
  };
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
      termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
      paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
      previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'calc', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => { window.__stopped = true; return { ok: true }; },
    call: async (q) => { const path = q.path.split('?')[0]; window.__calls.push([q.method, path, q.body]);
      if (path === '/turn') { last = q.body; stage = 0; ans = null; ev = []; result = null; push({ type: 'user', text: q.body.text }); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { ans = { choice: q.body.choice, comment: q.body.comment || '' }; return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: { running: !result, started: 1, events: ev.slice(since), next: ev.length, ...(result ? { result, answered: true } : {}), ...(stage === 2 ? { asking: window.__PID } : {}) } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };
const SAVED0 = [{ type: "user", text: "Calc" }, { type: "done", text: "Looked at cart.js." }];

async function open({ ev = [], pid = "p1", after = "() => []", saved = SAVED0, dark = false } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, serviceWorkers: "block", userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130 GoFartherDesktop/1.0" });
  if (dark) await ctx.addInitScript("try { localStorage.setItem('gf_theme', 'dark'); } catch (e) {}");
  await ctx.addInitScript("window.__AFTER = " + after + "; window.__PID = " + JSON.stringify(pid) + ";");
  await ctx.addInitScript(bridge());
  await ctx.addInitScript("window.__EV = " + JSON.stringify(ev) + ";");
  const errors = [], saves = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-hk1";
      if (m === "POST" && u.pathname === P + "/local-save") { try { saves.push(JSON.parse(req.postData() || "{}")); } catch { /* not JSON */ } return j({ ok: true, project: LOCALP }); }
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname === "/api/coder/tool-choices") return j({ ok: true, rows: SHOWN_TOOL_ROWS, groups: SHOWN_TOOL_GROUPS, github: [], choices: {} });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: [{ id: "local-hk1", title: "Calc", repo: "", where: "local", computer: "vm", computerId: CID, at: Date.now() }] },
        ["GET " + P]: { project: LOCALP, events: saved, messages: [{ role: "user", content: "Calc" }, { role: "assistant", content: "Looked." }], queue: [] },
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
  await p.click('.gf-item[data-chat="local-hk1"]');
  await p.waitForSelector("#cdPlanSw");
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), dark ? "dark" : "light");
  return { p, browser, errors, saves };
}
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const ended = (p) => p.waitForFunction(() => !document.querySelector(".cd-permmodal") && !document.querySelector("#cdStop, [data-stop]") && window.__calls.filter((c) => c[1] === "/state").length > 4, null, { timeout: 15000 });
// (The turn's steps are saved as they come, `partial`, and the rest with its end: the chat's record is all of them in order,
// after what was saved before, as Coder's server keeps it.)
const lastSave = async (p, saves) => { for (let i = 0; i < 100 && !saves.some((s) => !s.partial); i++) await p.waitForTimeout(100); const end = saves.filter((s) => !s.partial).pop(); return end ? { ...end, turn: saves.flatMap((s) => s.events || []), events: [...SAVED0, ...saves.flatMap((s) => s.events || [])] } : end; };
const one = (s) => s.replace(/\s+/g, " ").trim();
/** What the chat shows for the denial: each step row, answered line, preview and Interrupted row, as words. */
const look = (p) => p.evaluate(() => {
  const t = (x) => x.innerText.replace(/\s+/g, " ").trim();
  return {
    steps: [...document.querySelectorAll(".cd-cmd:not(.cd-rejline) .cd-cmd-row")].map(t),
    rej: [...document.querySelectorAll(".cd-st-rej")].map((x) => ({ text: t(x), color: getComputedStyle(x).color, weight: getComputedStyle(x).fontWeight })),
    bad: document.querySelectorAll(".cd-st-bad").length,
    lines: [...document.querySelectorAll(".cd-rejline[data-perm]")].map(t),
    cards: document.querySelectorAll(".cd-perm[data-perm]").length,
    preview: [...document.querySelectorAll("[data-rej-preview]")].map((x) => ({ cap: (x.querySelector(".cd-wchg-cap") || {}).textContent || "", rows: [...x.querySelectorAll("pre .cd-wl")].map((r) => r.textContent), more: (x.querySelector(".cd-wchg-more") || {}).textContent || "" })),
    intr: [...document.querySelectorAll(".cd-intr")].map((x) => ({ text: t(x), color: getComputedStyle(x).color, hint: !!x.querySelector("[data-intr-focus]") })),
    qlines: [...document.querySelectorAll(".cd-qline")].map(t),
    stopped: [...document.querySelectorAll(".cd-note")].map(t).filter((x) => /Stopped/.test(x)).length,
    modal: document.querySelectorAll(".cd-permmodal").length,
    all: document.querySelector(".cd-thread") ? document.querySelector(".cd-thread").innerText : document.body.innerText,
  };
});
async function shot(p, name) { if (SHOT) { await p.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); }); await p.waitForTimeout(150); await p.screenshot({ path: join(SHOT, name + ".png") }); } }
/** The same chat opened again from what was saved (a reload), in the light theme and, for the screenshots, the dark one. */
async function reloaded(saved, name) {
  const out = [];
  for (const dark of SHOT ? [false, true] : [false]) {
    const r = await open({ saved, pid: "", dark });
    try { await r.p.waitForFunction((n) => document.querySelectorAll(".cd-user").length >= n, saved.filter((e) => e.type === "user").length, { timeout: 10000 }); await r.p.waitForTimeout(250); out.push(await look(r.p)); if (name) await shot(r.p, name + (dark ? "-dark" : "-light")); assert.deepEqual(r.errors, []); } finally { await r.browser.close(); }
  }
  return out[0];
}
const GREY = "rgb(138, 136, 132)";
const same = (a, b) => { for (const k of ["steps", "rej", "bad", "lines", "cards", "preview", "intr", "qlines", "stopped"]) assert.deepEqual(b[k], a[k], "after a reload, the same " + k); };
/** A live denial: send, wait for the ask, answer it with `pick`, wait for the turn's end. */
async function deny(o, pick) {
  const r = await open(o);
  try {
    await sendText(r.p, o.text || "Do it");
    await r.p.waitForSelector(o.live || ".cd-permmodal .cd-perm.is-live", { timeout: 10000 });
    await pick(r.p);
    await r.p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"), null, { timeout: 10000 });
    await ended(r.p);
  } catch (e) { await r.browser.close(); throw e; }
  return r;
}
const NO_ENDS = "(a) => [{ type: 'result', id: 'c1', code: -1, ran: false, output: 'Not run: you said no.' }, ...(a.comment ? [{ type: 'done', text: 'Then I will use another name.' }] : [{ type: 'interrupted' }])]";
const CMD = [{ type: "bash", id: "c1", command: "rm notes.txt", desc: "Remove notes", timeoutS: 120 }, { type: "permission", pid: "p1", tool: "bash", id: "c1", lines: ["rm notes.txt"], desc: "Remove notes", why: "rm needs approval.", rules: ["Bash(rm notes.txt)"] }];
const WRITE = [{ type: "bash", id: "c1", tool: "write", verb: "Wrote", command: "new.txt" }, { type: "permission", pid: "p1", tool: "write", id: "c1", path: "new.txt", change: { kind: "create", add: 14, del: 0, lines: LINES14.map((l) => "+" + l) }, why: "Do you want to make this edit to " + FOLDER + "/new.txt?", toEdits: true }];
const EDIT = [{ type: "bash", id: "c1", tool: "edit", verb: "Edited", command: "notes.txt" }, { type: "permission", pid: "p1", tool: "edit", id: "c1", path: "notes.txt", change: { kind: "update", add: 1, del: 1, lines: ["-two", "+TWO"] }, why: "Do you want to make this edit to " + FOLDER + "/notes.txt?", toEdits: true }];
const PAGES = [{ type: "permission", pid: "p1", tool: "artifact", id: "c1", what: "Use Pages", why: "Your Permissions page says to ask before Coder uses Pages." }];
const plainNo = (p) => p.click('.cd-permmodal [data-perm-choice="no"]');
/** On a command's or a file's ask the No opens its words' box; Esc there sends the plain No. */
const fileNo = async (p) => { await p.click('.cd-permmodal [data-perm-choice="no"]'); await p.waitForSelector(".cd-permmodal [data-perm-tell]"); await p.press(".cd-permmodal [data-perm-tell]", "Escape"); };

test("DR2 a denied command: its step reads \"Not run · rejected\" in grey, then \"Interrupted · What should Coder do instead?\"; saved, and the same after a reload", skip, async () => {
  const { p, browser, errors, saves } = await deny({ ev: CMD, after: NO_ENDS, text: "Remove the notes" }, fileNo);
  try {
    await p.waitForSelector(".cd-intr", { timeout: 10000 });
    const g = await look(p);
    assert.equal(g.modal, 0);
    assert.equal(g.steps.length, 1); assert.equal(g.steps[0], "Run rm notes.txt · Not run · rejected", "the command itself, then the mark, on one grey line");
    assert.deepEqual(g.rej, [{ text: "· Not run · rejected", color: GREY, weight: "400" }], "faint grey, as secondary text");
    assert.equal(g.cards, 0);
    assert.equal(g.bad, 0, "no red ✕: it is not an error");
    assert.doesNotMatch(g.all, /you said no|✕ not run/);
    assert.deepEqual(g.lines, [], "one mark for one denial: the step's, no second line");
    assert.deepEqual(g.intr, [{ text: "Interrupted · What should Coder do instead?", color: GREY, hint: true }]);
    assert.deepEqual(g.preview, []);
    // The row comes after the refused step, and the hint puts the cursor in the normal message box.
    assert.ok(await p.evaluate(() => !!(document.querySelector(".cd-cmd").compareDocumentPosition(document.querySelector(".cd-intr")) & Node.DOCUMENT_POSITION_FOLLOWING)));
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.click("[data-intr-focus]");
    assert.equal(await p.evaluate(() => document.activeElement && document.activeElement.id), "cdIn");
    await shot(p, "1-command-light");
    const s = await lastSave(p, saves);
    assert.ok(s, "the turn's end is saved");
    assert.deepEqual(s.turn.map((e) => e.type), ["user", "bash", "permission", "permanswer", "result", "interrupted"], "the row is saved with the chat, once");
    same(g, await reloaded(s.events, "1-command-reload"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("DR3 a denied write: \"Rejected\", and a short preview of what it was going to write (8 lines, the rest behind \"Show 6 more lines\")", skip, async () => {
  const { p, browser, errors, saves } = await deny({ ev: WRITE, after: NO_ENDS, text: "Write the lines" }, fileNo);
  try {
    await p.waitForSelector(".cd-intr", { timeout: 10000 });
    const g = await look(p);
    assert.equal(g.steps.length, 1); assert.equal(g.steps[0], "Write new.txt · Rejected");
    assert.deepEqual(g.rej, [{ text: "· Rejected", color: GREY, weight: "400" }]);
    assert.equal(g.bad, 0);
    assert.deepEqual(g.preview, [], "the preview is folded shut until the row is clicked");
    assert.deepEqual(g.intr.map((x) => x.text), ["Interrupted · What should Coder do instead?"]);
    assert.doesNotMatch(g.all, /\+14/, "no count of lines written: nothing was");
    await shot(p, "2-write-light");
    // A click on the row opens the short preview, labelled "not written"; the rest of it opens in place.
    await p.click(".cd-cmd.is-rej .cd-cmd-row");
    const o = await look(p);
    assert.equal(o.preview.length, 1); assert.equal(o.preview[0].cap, "not written");
    assert.deepEqual(o.preview[0].rows, LINES14.slice(0, 8).map((l, k) => (k + 1) + l));
    assert.equal(o.preview[0].more, "Show 6 more lines");
    assert.doesNotMatch(o.all, /you said no/);
    await shot(p, "2-write-preview-open-light");
    await p.click("[data-rej-preview] .cd-wchg-more");
    assert.equal((await look(p)).preview[0].rows.length, 14);
    await p.click("[data-rej-preview] .cd-wchg-more");
    await p.click(".cd-cmd.is-rej .cd-cmd-row");
    assert.deepEqual((await look(p)).preview, [], "and a second click folds it again");
    const s = await lastSave(p, saves);
    same(g, await reloaded(s.events, "2-write-reload"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("DR4 a denied edit: \"Rejected\", with the lines it would have taken out and added", skip, async () => {
  const { p, browser, errors, saves } = await deny({ ev: EDIT, after: NO_ENDS, text: "Shout the second line" }, fileNo);
  try {
    await p.waitForSelector(".cd-intr", { timeout: 10000 });
    const g = await look(p);
    assert.equal(g.steps[0], "Edit notes.txt · Rejected");
    assert.deepEqual(g.rej.map((x) => x.text), ["· Rejected"]);
    assert.deepEqual(g.preview, []);
    await p.click(".cd-cmd.is-rej .cd-cmd-row");
    assert.deepEqual((await look(p)).preview.map((x) => [x.cap, ...x.rows.map((r) => r.replace(/^\d+/, ""))]), [["not written", "-two", "+TWO"]]);
    assert.equal(await p.evaluate(() => document.querySelectorAll("[data-rej-preview] .cd-dl-del").length + ":" + document.querySelectorAll("[data-rej-preview] .cd-dl-add").length), "1:1");
    assert.deepEqual(g.intr.map((x) => x.text), ["Interrupted · What should Coder do instead?"]);
    await shot(p, "3-edit-preview-open-light");
    await p.click(".cd-cmd.is-rej .cd-cmd-row");
    const s = await lastSave(p, saves);
    same(g, await reloaded(s.events, "3-edit-reload"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("DR5 a denied \"Use Pages\" (no step of its own): one line, \"Not run · rejected\", then Interrupted; the same after a reload", skip, async () => {
  const { p, browser, errors, saves } = await deny({ ev: PAGES, after: "() => [{ type: 'interrupted' }]", text: "Publish link-test.html as the Page." }, plainNo);
  try {
    await p.waitForSelector(".cd-intr", { timeout: 10000 });
    const g = await look(p);
    assert.equal(g.steps.length, 0);
    assert.deepEqual(g.lines, ["Use Pages · Not run · rejected"]);
    assert.equal(g.cards, 0, "a line in the steps' style, not a card");
    assert.deepEqual(g.rej, [{ text: "· Not run · rejected", color: GREY, weight: "400" }]);
    assert.equal(await p.evaluate(() => document.querySelectorAll(".cd-rejline button").length), 0, "a record, not something to answer");
    assert.deepEqual(g.intr.map((x) => x.text), ["Interrupted · What should Coder do instead?"]);
    await shot(p, "4-pages-light");
    const s = await lastSave(p, saves);
    assert.deepEqual(s.events.slice(-3).map((e) => e.type), ["permission", "permanswer", "interrupted"]);
    same(g, await reloaded(s.events, "4-pages-reload"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

const Q = { type: "question", pid: "p1", text: "Which color?", header: "Color", options: [{ label: "Blue" }, { label: "Green" }], questions: [{ text: "Which color?", header: "Color", options: [{ label: "Blue", description: "Calm" }, { label: "Green", description: "Fresh" }] }] };
test("DR6 a declined question reads \"Declined\"; the turn goes on, so there is no Interrupted row", skip, async () => {
  const { p, browser, errors, saves } = await deny({ ev: [Q], after: "() => [{ type: 'done', text: 'I picked blue myself.' }]", text: "Paint it", live: ".cd-ask.is-live [data-ask-skip]" }, (p) => p.click(".cd-ask.is-live [data-ask-skip]"));
  try {
    assert.equal(await p.evaluate(() => window.__calls.find((c) => c[1] === "/answer")[2].choice), "skip");
    await p.waitForSelector("text=I picked blue myself.", { timeout: 10000 });
    const g = await look(p);
    assert.deepEqual(g.qlines.map((x) => x.replace(/ ?Show$/, "")), ["Color Which color? → Declined"]);
    assert.doesNotMatch(g.all, /Skipped/);
    assert.deepEqual(g.intr, [], "Coder went on without the answer: nothing was interrupted");
    await shot(p, "5-question-light");
    const s = await lastSave(p, saves);
    same(g, await reloaded(s.events, "5-question-reload"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

const PLAN = [{ type: "permission", pid: "p1", tool: "plan", id: "c1", plan: "# Fix the cart total\n\n1. Add the tax in cart.js\n2. Test it" }];
test("DR7 a rejected plan: one line, \"Plan · Rejected\"; Coder keeps planning, so there is no Interrupted row", skip, async () => {
  const { p, browser, errors, saves } = await deny({ ev: PLAN, after: "() => [{ type: 'done', text: 'What should the plan cover instead?' }]", text: "Plan the fix", live: ".cd-plan.is-live" }, (p) => p.click('.cd-plan.is-live [data-perm-choice="no"]'));
  try {
    await p.waitForSelector("text=What should the plan cover instead?", { timeout: 10000 });
    const g = await look(p);
    assert.deepEqual(g.lines, ["Plan · Rejected"]);
    assert.equal(await p.$(".cd-plan"), null, "the plan's card itself is gone");
    assert.deepEqual(g.rej, [{ text: "· Rejected", color: GREY, weight: "400" }]);
    assert.deepEqual(g.intr, []);
    assert.ok(await p.evaluate(() => !!(document.querySelector(".cd-rejline").compareDocumentPosition([...document.querySelectorAll(".cd-ai")].pop()) & Node.DOCUMENT_POSITION_FOLLOWING)), "the line stands before what Coder said next");
    await shot(p, "6-plan-light");
    const s = await lastSave(p, saves);
    same(g, await reloaded(s.events, "6-plan-reload"));
    // (A plan kept from a paused job ends the turn at the No, cards-park: then the row follows the line.)
    const parked = await reloaded([...SAVED0, { type: "user", text: "Plan the fix" }, ...PLAN, { type: "permanswer", pid: "p1", choice: "no" }, { type: "interrupted" }]);
    assert.deepEqual(parked.lines, ["Plan · Rejected"]); assert.deepEqual(parked.intr.map((x) => x.text), ["Interrupted · What should Coder do instead?"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("DR8 \"No, and tell Coder…\" with words: \"Rejected\" with the words beside it and the preview; the turn goes on, no Interrupted row", skip, async () => {
  const { p, browser, errors, saves } = await deny({ ev: WRITE, after: NO_ENDS, text: "Write the lines" }, async (p) => {
    const pills = await p.evaluate(() => [...document.querySelectorAll(".cd-permmodal [data-perm-choice]")].map((b) => [b.dataset.permChoice, b.querySelector("span").textContent]));
    assert.deepEqual(pills, [["yes", "Yes"], ["no", "No, and tell Coder what to do differently"]]);
    await p.click('.cd-permmodal [data-perm-choice="no"]');
    await p.fill(".cd-permmodal [data-perm-tell]", "Use a different name");
    await p.press(".cd-permmodal [data-perm-tell]", "Enter");
  });
  try {
    assert.deepEqual(await p.evaluate(() => { const b = window.__calls.find((c) => c[1] === "/answer")[2]; return [b.choice, b.comment]; }), ["no", "Use a different name"]);
    await p.waitForSelector("text=Then I will use another name.", { timeout: 10000 });
    const g = await look(p);
    assert.equal(g.steps[0], "Write new.txt · Rejected “Use a different name”");
    assert.deepEqual(g.preview, []);
    assert.deepEqual(g.intr, [], "with words the turn goes on: not interrupted");
    assert.deepEqual(g.lines, []);
    await shot(p, "7-no-with-words-light");
    const s = await lastSave(p, saves);
    assert.ok(!s.events.some((e) => e.type === "interrupted"));
    same(g, await reloaded(s.events, "7-no-with-words-reload"));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("DR9 never for what was not your No: a turn a reload cut off, a Stop, a hook's No, an answer that never came; and the hint goes with the next message", skip, async () => {
  const U = (t) => ({ type: "user", text: t });
  // A reload (or a quit) while the ask waited: no answer was given.
  const cut = await reloaded([...SAVED0, U("Write the lines"), ...WRITE], "8-cut-off-by-reload");
  assert.deepEqual(cut.rej, []); assert.deepEqual(cut.intr, []); assert.deepEqual(cut.preview, []); assert.deepEqual(cut.lines, []);
  assert.doesNotMatch(cut.all, /Rejected|Declined|Not run · rejected|Interrupted/);
  // The same for a question and a plan that were cut off.
  const cutQ = await reloaded([...SAVED0, U("Paint it"), Q, U("Plan the fix"), ...PLAN]);
  assert.doesNotMatch(cutQ.all, /Rejected|Declined|Interrupted/); assert.deepEqual(cutQ.lines, []);
  // A Stop keeps its own "Stopped." and gets no Interrupted row, even if an event of that kind were in the record.
  const stop = await reloaded([...SAVED0, U("Remove the notes"), ...CMD, { type: "permanswer", pid: "p1", choice: "stop" }, { type: "result", id: "c1", code: -1, ran: false, output: "Not run: stopped." }, { type: "interrupted" }, { type: "note", text: "Stopped." }], "9-stopped");
  assert.match(stop.all, /Stopped\./); assert.deepEqual(stop.intr, []); assert.deepEqual(stop.rej, []);
  // A hook's No, and an answer that never came: as they were.
  const hook = await reloaded([...SAVED0, U("Remove the notes"), ...CMD, { type: "permanswer", pid: "p1", choice: "no", hook: true }, { type: "result", id: "c1", code: -1, ran: false, hookDenied: true, output: "Not run: your PermissionRequest hook said no." }, { type: "interrupted" }]);
  assert.deepEqual(hook.intr, []); assert.deepEqual(hook.rej, []); assert.match(hook.steps[0], /denied by hook/);
  const none = await reloaded([...SAVED0, U("Remove the notes"), ...CMD, { type: "permanswer", pid: "p1", choice: "none" }, { type: "result", id: "c1", code: -1, ran: false, output: "Not run: you said no." }, { type: "interrupted" }]);
  assert.deepEqual(none.intr, []); assert.deepEqual(none.rej, []); assert.match(none.steps[0], /✕ not run/);
  // A site the sandbox asked about is not a tool call: nothing of it stays, as before.
  const site = await reloaded([...SAVED0, U("Fetch it"), { type: "permission", pid: "p1", tool: "sandbox_host", what: "example.com" }, { type: "permanswer", pid: "p1", choice: "no" }, { type: "done", text: "The site was not allowed." }]);
  assert.deepEqual(site.lines, []);
  // Once the next message is sent the hint goes; "Interrupted" stays in the conversation.
  const next = await reloaded([...SAVED0, U("Remove the notes"), ...CMD, { type: "permanswer", pid: "p1", choice: "no" }, { type: "result", id: "c1", code: -1, ran: false, output: "Not run: you said no." }, { type: "interrupted" }, U("Move it to the bin instead"), { type: "done", text: "Moved." }], "10-after-next-message");
  assert.deepEqual(next.intr.map((x) => [x.text, x.hint]), [["Interrupted", false]]);
  assert.deepEqual(next.rej.map((x) => x.text), ["· Not run · rejected"]);
});

test("DR9b live: sending the next message takes the hint away at once", skip, async () => {
  const { p, browser, errors } = await deny({ ev: CMD, after: NO_ENDS, text: "Remove the notes" }, fileNo);
  try {
    await p.waitForSelector("[data-intr-focus]", { timeout: 10000 });
    await p.evaluate(() => { window.__EV = [{ type: "done", text: "Moved to the bin." }]; window.__PID = ""; });
    await sendText(p, "Move it to the bin instead");
    await p.waitForSelector("text=Moved to the bin.", { timeout: 10000 });
    const g = await look(p);
    assert.deepEqual(g.intr.map((x) => [x.text, x.hint]), [["Interrupted", false]]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("DR10 the phone's Remote Control view draws the same row and hint, by the same rule; the words name no other product", () => {
  const js = readFileSync(PUB + "coder.js", "utf8");
  const cut = (name) => { const i = js.indexOf("  function " + name + "("); assert.ok(i > 0, name); let d = 0, k = js.indexOf("{", i); for (let n = k; n < js.length; n++) { if (js[n] === "{") d++; else if (js[n] === "}" && --d === 0) return js.slice(i, n + 1); } return ""; };
  const f = new Function(cut("intrShown") + cut("rcpIntrHTML") + "return { intrShown, rcpIntrHTML };")();
  const evs = [{ type: "user", text: "a" }, { type: "permission", pid: "p1" }, { type: "permanswer", pid: "p1", choice: "no" }, { type: "interrupted" }];
  assert.equal(one(f.rcpIntrHTML(evs, 3).replace(/<[^>]+>/g, "")), "Interrupted · What should Coder do instead?");
  assert.equal(one(f.rcpIntrHTML([...evs, { type: "user", text: "b" }], 3).replace(/<[^>]+>/g, "")), "Interrupted");
  assert.equal(f.rcpIntrHTML([{ type: "user", text: "a" }, { type: "permanswer", pid: "p1", choice: "no", hook: true }, { type: "interrupted" }], 2), "");
  assert.equal(f.rcpIntrHTML([{ type: "permanswer", pid: "p0", choice: "no" }, { type: "user", text: "a" }, { type: "interrupted" }], 2), "", "only a No of the same turn");
  assert.match(js, /c\.events\.map\(\(x, k\) => \(x && x\.type === 'interrupted' \? rcpIntrHTML\(c\.events, k\) : rcpEvHTML\(x\)\)\)/);
  // The runner emits the event only where a No ended the turn, never for a Stop.
  const agent = readFileSync(new URL("../container/coder-agent.mjs", import.meta.url), "utf8");
  assert.equal(agent.split('emit({ type: "interrupted" })').length - 1, 2);
  assert.match(agent, /if \(closing\.why === "stop"\) \{ emit\(\{ type: "stopped" \}\); return end\("stopped"\); \}\n(?:\s*\/\/[^\n]*\n)+\s*if \(closing\.why === "no"\) emit\(\{ type: "interrupted" \}\);/);
  for (const name of ["intrHTML", "rcpIntrHTML", "planRejHTML", "rejPreview", "rejectedStep", "rejMark", "rejLineHTML"]) assert.doesNotMatch(cut(name), /Claude|Anthropic/, name);
  const css = readFileSync(PUB + "coder.css", "utf8");
  assert.match(css, /\.cd-st\.cd-st-rej \{[^}]*color: #8a8884;/); assert.match(css, /\.cd-intr \{[^}]*color: #8a8884;/);
  assert.match(readFileSync(PUB + "coder-dark.css", "utf8"), /\.cd-intr\b/, "the dark sheet was made again");
});
