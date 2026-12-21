// "YES WAS CLICKED AND THE TURN ENDED WITH NOTHING" (live, 2026-12-13, the real desktop app with Grok on Low).
//
// What the runner's own record of those two turns holds: the file ask was answered yes and the file was written; then a
// SECOND ask came, "Use Pages" (the Permissions page asks before Pages), and it was answered NO a few seconds later, in
// both turns. The driving script clicked the first button whose text holds "yes": on a file ask that is "Yes", but on every
// other ask the buttons read "Allow" and "Deny" with their keys, and "Deny" + "esc" reads "Denyesc", which holds "yes".
// So Deny was clicked. A No ends the turn with no closing words (the owner, 2026-11-14, as the reference app), and since
// 2026-12-12 an answered ask leaves nothing in the chat: the tool's own step shows. But an ask that comes before its tool
// has a step (Pages, a connector) has no step, so the denied turn showed nothing at all, then and after a reload.
//
// Held here:
//  AD1 the real runner: Yes on "Use Pages" goes on to the tool and the answer; No ends the turn at the answer, with no
//      step, no result and no words (the record the live app had). (Since 2026-12-21 the Pages row's Ask is the publish's own
//      card, after its step: one card for one call.)
//  AD2 the page: Allow on that ask sends yes, the turn goes on, its step and answer show, and no card stays.
//  AD3 the page: Deny on that ask leaves one quiet "Denied" line under the message (failed before: nothing), saved with
//      the turn.
//  AD4 the page: a saved chat with that denied ask shows the line after a reload; a denied ask whose tool has a step, and
//      an allowed one, still draw no card.
//  AD5 the pills: yes reads "Allow" and no reads "Deny"; they are told apart by data-perm-choice, never by their words.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS } from "../container/coder-toolchoices.mjs";

const SHOT = process.env.ASKDENY_SHOT || "";
const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/calc";
const WHY = "Your Permissions page says to ask before Coder uses Pages.";
const PAGES_ASK = { type: "permission", pid: "p1", tool: "artifact", id: "c1", what: "Use Pages", why: WHY };

// ── AD1: the real runner ─────────────────────────────────────────────────────
function runner(choice) {
  const dir = mkdtempSync(join(tmpdir(), "askdeny-"));
  try {
    const folder = join(dir, "folder"), home = join(dir, "home");
    mkdirSync(folder); mkdirSync(home);
    writeFileSync(join(folder, "link-test.html"), '<!doctype html><title>Link test</title><a href="https://example.com">example</a>\n');
    const spec = join(dir, "spec.json");
    writeFileSync(spec, JSON.stringify({ agent: fileURLToPath(new URL("../container/", import.meta.url)), folder, home, mode: "default", text: "Publish link-test.html as the Page.", answerChoice: choice, turn: { toolsPage: { artifact: "ask" } }, calls: [{ name: "artifact", args: { action: "publish", file_path: "link-test.html" } }], waitMs: 30000 }));
    const r = spawnSync(process.execPath, [fileURLToPath(new URL("./local-bugs-harness.mjs", import.meta.url)), spec], { encoding: "utf8", timeout: 90000 });
    return JSON.parse(String(r.stdout || "").trim().split("\n").pop() || "{}");
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("AD1 the real runner: Yes on \"Use Pages\" goes on to the tool and the answer; No ends the turn there with nothing more", () => {
  const yes = runner("yes");
  assert.equal(yes.error, "");
  const ye = yes.events.map((e) => e.type);
  const ask = yes.events.find((e) => e.type === "permission");
  // (Since 2026-12-21 (PG7 of docs/tool-by-tool.md, section 14): the Pages row's Ask is the publish's own one card, naming the
  // page, after the tool's step; until then a "Use Pages" card came first, and a second card could follow it.)
  assert.equal(ask.tool, "artifact"); assert.match(ask.what, /^Publish the page “Link test” \(link-test\.html\)/); assert.equal(ask.why, WHY);
  assert.equal(yes.events.filter((e) => e.type === "permission").length, 1, "one card");
  assert.equal(yes.events.find((e) => e.type === "permanswer").choice, "yes");
  assert.ok(ye.indexOf("bash") < ye.indexOf("permission") && ye.indexOf("result") > ye.indexOf("permanswer") && ye.includes("done"), "the step, the card, then after Yes its result and the answer: " + ye.join(","));
  assert.equal(yes.result.status, "done");

  const no = runner("no");
  assert.equal(no.error, "");
  const tail = no.events.slice(no.events.findIndex((e) => e.type === "user") + 1).map((e) => e.type);
  // (2026-12-14, denyrow-1214: and the runner's mark of the turn the No ended, which the page draws as "Interrupted".)
  assert.deepEqual(tail, ["bash", "permission", "permanswer", "interrupted"], "after No: no result, no answer");
  assert.equal(no.events.find((e) => e.type === "permanswer").choice, "no");
  assert.equal(no.result.status, "done", "the turn ends, it does not fail");
  assert.equal(no.result.messages[no.result.messages.length - 1].content, "[Request interrupted by the owner for tool use]");
});

// ── The page, with the desktop bridge and a runner that answers as the real one does (AD1's records) ─────────────────────
const bridge = () => `(() => { window.__calls = []; window.__saves = [];
  let ev = [], last = null, stage = 0, ans = {}, n = 0, result = null;
  const push = (...xs) => { for (const x of xs) ev.push(Object.assign({ at: Date.now() + (n++) }, x)); };
  const step = () => {
    if (stage === 0) { push(...window.__EV); stage = 2; return; }
    if (stage === 2 && ans.p1) { push({ type: 'permanswer', pid: 'p1', choice: ans.p1.choice }); push(...window.__AFTER(ans.p1)); stage = 3; result = { status: 'done', messages: [{ role: 'user', content: last.text }] }; }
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
      if (path === '/turn') { last = q.body; stage = 0; ans = {}; ev = []; result = null; push({ type: 'user', text: q.body.text }); return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { ans[q.body.pid] = { choice: q.body.choice }; return { status: 200, body: { ok: true } }; }
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        if (!last) return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length } };
        step();
        return { status: 200, body: { running: !result, started: 1, events: ev.slice(since), next: ev.length, ...(result ? { result, answered: true } : {}), ...(stage === 2 ? { asking: 'p1' } : {}) } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCALP = { id: "local-hk1", name: "calc", repo: "", title: "Calc", base: "", branch: "", where: "local", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" };
const SAVED0 = [{ type: "user", text: "Calc" }, { type: "done", text: "Looked at cart.js." }];
const AFTER_PAGES = "window.__AFTER = (a) => a.choice === 'no' ? [] : [{ type: 'bash', id: 'c1', tool: 'artifact', verb: 'Publish', command: 'artifact · link-test.html' }, { type: 'result', id: 'c1', code: 0, output: 'Published link-test.html' }, { type: 'done', text: 'The page is published.' }];";

async function open(EVS, { after = AFTER_PAGES, saved = SAVED0 } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130 GoFartherDesktop/1.0" });
  await ctx.addInitScript(after);
  await ctx.addInitScript(bridge());
  await ctx.addInitScript("window.__EV = " + JSON.stringify(EVS) + ";");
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
  await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  return { p, browser, errors, saves };
}
const sendText = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const ended = (p) => p.waitForFunction(() => !document.querySelector(".cd-permin") && !document.querySelector("#cdStop, [data-stop]") && window.__calls.filter((c) => c[1] === "/state").length > 4, null, { timeout: 15000 });
const lastSave = async (p, saves) => { for (let i = 0; i < 100 && !saves.some((s) => !s.partial); i++) await p.waitForTimeout(100); return saves.filter((s) => !s.partial).pop(); };

test("AD2 Allow on \"Use Pages\" sends yes; the turn goes on, its step and its answer show, and no card stays", skip, async () => {
  const { p, browser, errors, saves } = await open([PAGES_ASK]);
  try {
    await sendText(p, "Publish link-test.html as the Page.");
    await p.waitForSelector(".cd-permin .cd-perm.is-live", { timeout: 10000 });
    await p.click('.cd-permin [data-perm-choice="yes"]');
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
    assert.equal(await p.evaluate(() => window.__calls.find((c) => c[1] === "/answer")[2].choice), "yes");
    await p.waitForSelector("text=The page is published.", { timeout: 10000 });
    await ended(p);
    assert.equal(await p.evaluate(() => document.querySelectorAll(".cd-permin, .cd-perm[data-perm]").length), 0, "nothing of the ask stays");
    const s = await lastSave(p, saves);
    assert.ok(s && s.events.some((e) => e.type === "done" && e.text === "The page is published."), "the answer is saved with the turn");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("AD3 Deny on \"Use Pages\": the turn ends, and one quiet \"Not run · rejected\" line (\"Denied\" until 2026-12-14) stays under the message, saved with the turn", skip, async () => {
  const { p, browser, errors, saves } = await open([PAGES_ASK]);
  try {
    await sendText(p, "Publish link-test.html as the Page.");
    await p.waitForSelector(".cd-permin .cd-perm.is-live", { timeout: 10000 });
    if (SHOT) await p.screenshot({ path: join(SHOT, "1-pages-ask.png") });
    await p.click('.cd-permin [data-perm-choice="no"]');
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
    assert.equal(await p.evaluate(() => window.__calls.find((c) => c[1] === "/answer")[2].choice), "no");
    await ended(p);
    await p.waitForSelector('.cd-rejline[data-perm="p1"]', { timeout: 10000 });
    const g = await p.evaluate(() => {
      const c = document.querySelector('.cd-rejline[data-perm="p1"]'), msgs = [...document.querySelectorAll(".cd-log *")].filter((x) => x.children.length === 0 && /Publish link-test\.html as the Page\./.test(x.textContent));
      return { text: c.innerText.replace(/\s+/g, " ").trim(), modal: document.querySelectorAll(".cd-permin").length, buttons: c.querySelectorAll("button").length, under: !!(msgs[0] && (msgs[0].compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)), stop: !!document.querySelector("#cdStop") };
    });
    assert.match(g.text, /Use Pages/); assert.match(g.text, /Not run · rejected/);
    assert.equal(g.modal, 0); assert.equal(g.buttons, 0, "a record, not a card to answer");
    assert.ok(g.under, "it stands under the message it belongs to");
    if (SHOT) await p.screenshot({ path: join(SHOT, "2-denied-line.png") });
    const s = await lastSave(p, saves);
    assert.ok(s, "the turn's end is saved");
    // (2026-12-14: the steps are saved as they come, `partial`, and the rest with the turn's end: all the saves together.)
    const kept = saves.flatMap((x) => x.events || []);
    assert.ok(kept.some((e) => e.type === "permission" && e.pid === "p1") && kept.some((e) => e.type === "permanswer" && e.pid === "p1" && e.choice === "no"), "the ask and its No are saved, so a reload shows the line");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("AD4 after a reload the denied ask still shows its line; a denied ask whose tool has a step, and an allowed one, draw no card", skip, async () => {
  const saved = [...SAVED0,
    { type: "user", text: "Publish link-test.html as the Page." }, { ...PAGES_ASK, pid: "p7", id: "c7" }, { type: "permanswer", pid: "p7", choice: "no" },
    { type: "user", text: "Run the tests" }, { type: "bash", id: "c8", tool: "bash", verb: "Run", command: "npm test" }, { type: "permission", pid: "p8", id: "c8", tool: "bash", lines: ["npm test"], why: "x" }, { type: "permanswer", pid: "p8", choice: "no" }, { type: "result", id: "c8", ran: false, code: 1, output: "Not run: you said no" },
    { type: "user", text: "Publish again" }, { ...PAGES_ASK, pid: "p9", id: "c9" }, { type: "permanswer", pid: "p9", choice: "yes" }, { type: "bash", id: "c9", tool: "artifact", verb: "Publish", command: "artifact · link-test.html" }, { type: "result", id: "c9", code: 0, output: "Published" }, { type: "done", text: "Published now." }];
  const { p, browser, errors } = await open([], { saved });
  try {
    await p.waitForSelector("text=Published now.", { timeout: 10000 });
    const g = await p.evaluate(() => ({ cards: [...document.querySelectorAll(".cd-perm[data-perm], .cd-rejline[data-perm]")].map((c) => c.dataset.perm + ":" + c.innerText.replace(/\s+/g, " ").trim()), modal: document.querySelectorAll(".cd-permin").length }));
    assert.equal(g.modal, 0, "an answered ask never opens the window again");
    assert.equal(g.cards.length, 1, JSON.stringify(g.cards));
    assert.match(g.cards[0], /^p7:.*Use Pages.*Not run · rejected/);
    if (SHOT) await p.screenshot({ path: join(SHOT, "3-after-reload.png") });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("AD5 on an ask that is not a file edit the pills read Allow and Deny: told apart by data-perm-choice, not by their words", skip, async () => {
  const { p, browser } = await open([PAGES_ASK]);
  try {
    await sendText(p, "Publish link-test.html as the Page.");
    await p.waitForSelector(".cd-permin .cd-perm.is-live", { timeout: 10000 });
    const pills = await p.evaluate(() => [...document.querySelectorAll(".cd-permin [data-perm-choice]")].map((b) => [b.dataset.permChoice, b.querySelector("span").textContent, b.textContent]));
    assert.deepEqual(pills.map((x) => x.slice(0, 2)), [["yes", "Allow"], ["no", "Deny"]]);
    // (What misled the live test: "Deny" and its key "esc" run together hold the letters y-e-s; the Allow pill does not.)
    assert.match(pills[1][2], /yes/i); assert.doesNotMatch(pills[0][2], /yes/i);
  } finally { await browser.close(); }
});

test("AD6 the page's rule: only a person's No, only when the tool has no step; never Gloopy's cards, never the plan's", () => {
  const js = readFileSync(PUB + "coder.js", "utf8");
  assert.match(js, /if \(GLOOPY \|\| !h\) return h;\n(?:\s*(?:\/\/|if \(e && e\.tool === 'plan'\))[^\n]*\n)+\s*if \(permNoTrace\(e\) && \/\^<div class="cd-perm\[\^"\]\*\\bis-done\\b\/\.test\(h\)\) return rejLineHTML\(e, ownNo\(e\)\);/);
  assert.match(js, /if \(!ans \|\| ans\.choice !== 'no' \|\| ans\.hook === true\) return false;/);
  assert.match(js, /return !\(S\.running && n >= S\.events\.length\);/, "not while its turn is still going");
  assert.match(js, /if \(!e \|\| !e\.pid \|\| e\.tool === 'plan' \|\| e\.tool === 'sandbox_host'\) return false;/);
  assert.doesNotMatch(js.slice(js.indexOf("A NO THAT WOULD LEAVE NOTHING"), js.indexOf("function permInlineHTML")), /Claude|Anthropic/);
});
