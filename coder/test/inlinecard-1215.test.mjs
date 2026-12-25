// THE ASK WAITS IN ITS CHAT, AND A SETTING CHANGED WHILE IT WAITS (2026-12-15).
//  1. A permission card was a window over the whole app (2026-12-12): it covered the sidebar, trapped the focus and blurred
//     the page, so Settings, another chat, Pages, Schedule … could not be reached while it waited. Now, as the reference
//     desktop app, it waits inline at the bottom of its chat, just above the message box. The rest of the app takes clicks
//     and keys; the chat stays paused and its sidebar row shows the blue "Waiting for you" dot; Enter/Esc act on the card only
//     while its chat is in front; a split view's other pane is never blocked. Cmd/Ctrl+, opens Settings.
//  2. The reference app's docs on a rule changed while a prompt shows: "you can open the dialog while Claude is working: when
//     you add or remove a rule, Claude Code applies the change starting with Claude's next tool call in the same turn"; they say
//     nothing of the prompt already on screen. Coder's safe rule: the waiting card's own row set to Never answers it No for the
//     person ("Stopped: Write is now set to Never in Permissions."), and Coder is told it was refused by the setting; set to
//     Always allow, the card keeps waiting for the person's click; another row does nothing to it. Every running chat gets
//     the choices as they are now, for its next step (/rules with toolsPage).
//   IC1      the page's source: no window pieces left, the guards, the wiring
//   IC2-IC6  the page in a real browser, the desktop app's runner faked. INLINE_SHOTS=<dir> saves 1400x900 screenshots.
//   IC7-IC8  the real local runner with a scripted model (no AI call)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync, mkdtempSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import * as RUN from "../container/coder-local.mjs";
import { SHOWN_TOOL_ROWS, SHOWN_TOOL_GROUPS, CMD_ROWS, FOLDER_ROWS, SPECIAL_ROWS, LISTS, rowChoices, rowDefault, changeToolChoice, startingChoices } from "../container/coder-toolchoices.mjs";
import { settingNeverLine, settingNeverSaid } from "../container/coder-perms.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const JS = readFileSync(PUB + "coder.js", "utf8");
const CSS = readFileSync(PUB + "coder.css", "utf8");
const DARK = readFileSync(PUB + "coder-dark.css", "utf8");
const SHOTS = process.env.INLINE_SHOTS || "";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const FOLDER = "/Users/ana/work/notes";

test("IC1 the page: no window pieces left (cover, blur, focus trap, page-hide rule); the card is drawn above the box; its keys wait while a page is open; Cmd/Ctrl+, and the setting's rule are wired", () => {
  assert.doesNotMatch(JS, /cd-permmodal|permModalSettle|permTrap|cd-has-permmodal/);
  assert.doesNotMatch(CSS + DARK, /cd-permmodal/);
  assert.doesNotMatch(CSS, /\.cd-permin[^{]*\{[^}]*(position: fixed|backdrop-filter|z-index: 2147483000)/);
  // (Drawn in the markup just above the box, so redraws keep its node and focus.)
  assert.match(JS, /turnLineHTML\(\) \+ permInlineHTML\(\) \+ (?:\(MM\(\) \? MM\(\)\.bar\(\) : ''\) \+ )?(?:\(cvOn\(\) \? window\.gfOne\.voice\.line\(\) : ''\) \+ )?'<form class="cd-compose/);
  assert.match(JS, /function stepsHTML\(\) \{\n    S\.permInline = \[\];/);
  // (A page over the chat: the card takes no keys and no focus.)
  assert.match(JS, /const pageOverChat = \(\) => !!document\.querySelector\('\.cd-page'\);/);
  assert.match(JS, /if \(!card\) return;\n\s*\/\/[^\n]*\n\s*if \(pageOverChat\(\)\) return;/);
  assert.match(JS, /on\('\.cd-perm\.is-live', 'keydown', \(e\) => \{\n[^\n]*\n[^\n]*\n\s*if \(pageOverChat\(\)\) return;/);
  assert.match(JS, /if \(liveCard && S\.permFocus !== liveCard\.dataset\.perm && !pageOverChat\(\)\) \{/);
  // (Cmd/Ctrl+, opens Settings.)
  assert.match(JS, /e\.key !== ','\) return;[^]{0,400}detail: 'settings'/);
  // (A saved choice reaches the waiting cards: Never answers No with the row's name; the running chats get the choices.)
  assert.match(JS, /if \(row\) permChoiceChanged\(row, value, list, cmds\)/);
  assert.match(JS, /if \(value === 'deny'\) \{/);
  assert.match(JS, /choice: 'no', setting: String\(row\.name/);
  assert.match(JS, /ltCall\(id, 'POST', '\/rules', \{ rules: \{ \.\.\.\(now\.rules \|\| \{\}\), toolsPage: r\.data\.toolsPage \|\| null \} \}\)/);
  // (No vendor names in the page.)
  assert.doesNotMatch(JS, /Claude|Anthropic/);
  // (The words, the same on the page and in the runner.)
  assert.equal(settingNeverLine("Write"), "Stopped: Write is now set to Never in Permissions.");
  assert.match(JS, /const settingNeverLine = \(name\) => 'Stopped: ' \+ String\(name \|\| 'This tool'\) \+ ' is now set to Never in Permissions\.';/);
  assert.match(settingNeverSaid("Write"), /refused by that setting and was NOT run/);
});

// ── THE PAGE, WITH THE DESKTOP APP'S RUNNER FAKED ─────────────────────────────────────────────────────────────────────
// Chat local-a: a turn that asks "Do you want to create notes.txt?" (Write) and waits for /answer. Chats local-b and
// local-c: a plain turn. Every runner call is kept in window.__calls as [method, path, chat, body].
const BRIDGE = `(() => { if (window.top !== window) return; window.__calls = [];
  const R = {}; const r = (c) => (R[c] = R[c] || { ev: [], asking: '', done: true, started: 0 });
  const mk = (x) => Object.assign({ at: Date.now() }, x);
  const CARD = { type: 'permission', pid: 'pw1', id: 'w1', tool: 'write', path: '${FOLDER}/notes.txt', change: { kind: 'create', lines: ['+# Notes', '+- buy milk'], add: 2, del: 0 }, why: 'Do you want to create notes.txt?' };
  const desk = { apps: async () => [], open: async () => ({ ok: true }), focus: async () => true, termStart: async () => ({ ok: true }), termInput: async () => ({ ok: true }), termStop: async () => ({ ok: true }), onTerm: () => () => {},
    termResize: async () => ({ ok: true }), termBuffer: async () => ({ ok: true, data: '' }), termPop: async () => ({ ok: true }), termDock: async () => ({ ok: true }), onTermDock: () => () => {},
    paneBounds: async () => ({ ok: true }), paneNav: async () => ({ ok: true }), paneClear: async () => ({ ok: true }), paneFile: async () => ({ ok: true }), onBrowser: () => () => {},
    previewList: async () => ({ found: false, errors: [], configurations: [] }), previewStart: async () => ({ ok: false }), previewStop: async () => ({ ok: true }), onPreview: () => () => {} };
  window.gofartherDesktop = { desk,
    scheduled: { list: async () => [], onRun: () => () => {}, ready: async () => true, onChanged: () => () => {} },
    local: { info: async () => ({ computer: 'vm', computerId: '${CID}', platform: 'linux', signedIn: true }), recent: async () => [{ path: '${FOLDER}', label: '${FOLDER}', name: 'notes', trusted: true }],
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }), onWake: () => () => {},
    call: async (q) => { const path = q.path.split('?')[0], c = q.chat, x = r(c); window.__calls.push([q.method, path, c, q.body]);
      if (path === '/turn') { x.started = Date.now(); x.done = false; x.ev.push(mk({ type: 'user', text: q.body.text }));
        if (c === 'local-a') { x.ev.push(mk(CARD)); x.asking = 'pw1'; }
        else { x.ev.push(mk({ type: 'bash', id: c + '1', command: 'ls', desc: 'List' }), mk({ type: 'result', id: c + '1', code: 0, output: 'a.js' }), mk({ type: 'done', text: 'Answer in ' + c })); x.done = true; }
        return { status: 200, body: { ok: true } }; }
      if (path === '/answer') { if (!x.asking || q.body.pid !== x.asking) return { status: 200, body: { ok: false, why: 'That card is no longer waiting for an answer.' } };
        x.asking = ''; const set = q.body.choice === 'no' && q.body.setting;
        x.ev.push(mk({ type: 'permanswer', pid: q.body.pid, choice: q.body.choice, ...(set ? { setting: q.body.setting } : {}) }));
        x.ev.push(mk({ type: 'bash', id: 'w1', tool: 'write', verb: 'Write', command: 'notes.txt' }));
        if (set) x.ev.push(mk({ type: 'result', id: 'w1', code: -1, ran: false, output: 'Not run: Stopped: ' + q.body.setting + ' is now set to Never in Permissions.' }), mk({ type: 'done', text: 'I did not write notes.txt: your Permissions page now refuses it.' }));
        else if (q.body.choice === 'no') x.ev.push(mk({ type: 'result', id: 'w1', code: -1, ran: false, output: 'Not run: you said no.' }));
        else x.ev.push(mk({ type: 'result', id: 'w1', code: 0, output: 'Wrote notes.txt' }), mk({ type: 'done', text: 'Wrote notes.txt.' }));
        x.done = true; return { status: 200, body: { ok: true } }; }
      if (path === '/rules') return { status: 200, body: { ok: true, dirs: [] } };
      if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } };
      if (path === '/git/changes') return { status: 200, body: { ok: true, repo: false } };
      if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(q.path) || [])[1]) || 0;
        return { status: 200, body: { running: !x.done, started: x.started, events: x.ev.slice(since), next: x.ev.length, ...(x.asking ? { asking: x.asking } : {}), ...(x.done && x.started ? { result: { ok: true } } : {}) } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;

const CHATS = [["local-a", "Notes file"], ["local-b", "Docs page"], ["local-c", "Cart bug"]];
const proj = (id, title) => ({ id, name: "notes", repo: "", title, base: "", branch: "", where: "local", kind: "folder", computer: "vm", computerId: CID, folder: FOLDER, mode: "default", turn: 1, at: Date.now(), status: "idle" });
const forLists = (r) => ({ ...r, offer: Object.fromEntries(LISTS.map((l) => [l, rowChoices(r, l)])), start: Object.fromEntries(LISTS.map((l) => [l, rowDefault(r, l)])) });

async function site({ W = 1400, H = 900 } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, serviceWorkers: "block", colorScheme: "light", deviceScaleFactor: 1, userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/130 GoFartherDesktop/1.0" });
  await ctx.addInitScript(BRIDGE);
  await ctx.addInitScript(() => { try { localStorage.removeItem("gf_theme"); } catch (e) { /* none */ } });
  const errors = [], store = { choices: startingChoices(), setups: 0 };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(b) });
      let body = {}; try { body = JSON.parse(req.postData() || "{}"); } catch { body = {}; }
      const one = /^\/api\/coder\/projects\/(local-[abc])(\/.*)?$/.exec(u.pathname);
      if (one) {
        const p = proj(one[1], CHATS.find(([i]) => i === one[1])[1]);
        if (!one[2]) return j({ project: p, events: [{ type: "user", text: "Earlier question in " + p.title, at: Date.now() - 120000 }, { type: "done", text: "Earlier answer in " + p.title, at: Date.now() - 110000 }], messages: [], queue: [] });
        if (one[2] === "/local-save") return j({ ok: true, project: p });
        if (one[2] === "/local-setup") { store.setups++; return j({ ok: true, toolsPage: store.choices, rules: { allow: [] }, mode: "default" }); }
        return j({ error: "lives on", local: true }, 409);
      }
      if (u.pathname === "/api/coder/tool-choices") {
        if (m === "POST") { const r = changeToolChoice(store.choices, body.id, body.value, body.list || "manual"); if (r.error) return j({ error: r.error }, 400); store.choices = r.choices; }
        return j({ ok: true, rows: SHOWN_TOOL_ROWS.map(forLists), groups: SHOWN_TOOL_GROUPS, commands: CMD_ROWS.map(forLists), folders: FOLDER_ROWS.map(forLists), special: SPECIAL_ROWS.map(forLists), lists: LISTS, choices: store.choices });
      }
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: CHATS.map(([id, title], k) => ({ id, title, repo: "", where: "local", kind: "folder", folder: FOLDER, computer: "vm", computerId: CID, at: Date.now() - k * 1000 })) },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/permissions": { rules: { allow: [], ask: [], deny: [], dirs: [] } },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (pg) => pg.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideNew:not([disabled])", { timeout: 15000 });
  await p.waitForFunction(() => { const S = window.CoderView._state; return S.phase === "chat" && S.project && S.project.id === "local-a"; }, null, { timeout: 15000 });
  await p.waitForSelector("#cdIn");
  await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  return { browser, p, errors, store };
}
const row = (id) => '#gfRecents .gf-item[data-chat="' + id + '"]';
const CARD = '.cd-composewrap > .cd-permin .cd-pl.is-live[data-perm="pw1"]';
const answers = (p) => p.evaluate(() => window.__calls.filter((c) => c[1] === "/answer").map((c) => ({ chat: c[2], ...c[3] })));
const shows = (p) => p.evaluate(() => { const S = window.CoderView._state; return S.phase === "chat" && S.project ? S.project.id : ""; });
async function waitCard(p) {
  await p.fill("#cdIn", "Make a notes.txt with my shopping list");
  await p.press("#cdIn", "Enter");
  await p.waitForSelector(CARD, { timeout: 15000 });
  await p.waitForTimeout(300);
}
async function shot(p, name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await p.screenshot({ path: join(SHOTS, name) });
}
const hitIs = (p, sel, inside) => p.evaluate(([s, i]) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2); return !!(t && t.closest(i)); }, [sel, inside]);

test("IC2 the card waits in its chat just above the message box: same card, nothing over the sidebar, no blur, the box and the sidebar take clicks", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    await waitCard(p);
    const g = await p.evaluate((sel) => {
      const c = document.querySelector(sel), w = c.closest(".cd-permin"), form = document.querySelector("#cdForm"), side = document.querySelector("#gfSideWrap").getBoundingClientRect(), r = w.getBoundingClientRect();
      return { next: w.nextElementSibling === form, above: r.bottom <= form.getBoundingClientRect().top + 1, leftOfSide: r.left >= side.right - 1, pos: getComputedStyle(w).position, blur: getComputedStyle(w).backdropFilter || "none",
        t: c.querySelector(".cd-pl-t").innerText.replace(/\s+/g, " ").trim(), q: c.querySelector(".cd-pl-q").innerText, btns: [...c.querySelectorAll("[data-perm-choice]")].map((b) => b.innerText.replace(/\s+/g, " ").trim()),
        wait: c.querySelector(".cd-pl-wait").innerText, icon: !!c.querySelector(".cd-pl-ic svg"), show: !!c.querySelector("[data-perm-open]"), inLog: !!document.querySelector("#cdLog .cd-perm") };
    }, CARD);
    assert.ok(g.next && g.above && g.leftOfSide, JSON.stringify(g));
    assert.notEqual(g.pos, "fixed"); assert.equal(g.blur, "none"); assert.equal(g.inLog, false);
    assert.match(g.t, /^Create notes\.txt/); assert.equal(g.q, "Do you want to create notes.txt?");
    assert.deepEqual(g.btns, ["Yes ↵", "No, and tell Coder what to do differently esc"]);
    assert.equal(g.wait, "Waiting for your approval"); assert.ok(g.icon); assert.ok(g.show, "Show changes");
    assert.ok(await hitIs(p, "#cdIn", "#cdForm"), "the box is not covered");
    assert.ok(await hitIs(p, row("local-b"), ".gf-item"), "the sidebar is not covered");
    assert.ok(await hitIs(p, "#gfMeAv", "#gfMeAv, .gf-me, #gfSideWrap"), "the Settings avatar is not covered");
    // (The chat's row says it waits for you.)
    await p.waitForSelector(row("local-a") + " .gf-dot.is-wait[data-tip='Waiting for you']", { timeout: 10000 });
    await shot(p, "inlinecard-1215-chat-card-waiting.png");
    // Enter on the card says Yes.
    await p.locator(CARD).focus();
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
    assert.deepEqual((await answers(p)).map((a) => [a.chat, a.pid, a.choice]), [["local-a", "pw1", "yes"]]);
    await p.waitForFunction(() => !document.querySelector(".cd-permin"), null, { timeout: 10000 });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("IC3 while the card waits: Settings opens from the avatar and from Ctrl+, and takes clicks and keys (Enter and Esc there never answer the card); back in the chat the card still waits", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    await waitCard(p);
    // The avatar opens Settings.
    await p.click("#gfMeAv");
    await p.waitForSelector(".cd-set-page", { timeout: 10000 });
    await p.click('.cd-set-item[data-set="settings"]');
    await p.waitForSelector(".cd-set-page .cd-settings", { timeout: 10000 });
    assert.ok(await hitIs(p, '.cd-set-item[data-set="profile"]', ".cd-set-page"), "Settings is in front");
    await p.locator(".cd-set-item").first().focus();
    await p.keyboard.press("Enter");
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press("Enter");
    await p.waitForTimeout(400);
    assert.deepEqual(await answers(p), [], "Enter on Settings never answers the card");
    assert.equal(await p.locator(CARD).count(), 1, "the chat keeps waiting");
    await shot(p, "inlinecard-1215-settings-while-card-waits.png");
    await p.click(".cd-set-back");
    await p.waitForFunction((s) => { const e = document.querySelector(s); return !!e && !document.querySelector(".cd-page"); }, CARD, { timeout: 10000 });
    // (Permissions, from the sidebar's More menu since 2026-12-17, the owner: in front too, and its keys never answer the card.)
    await p.click("#cdSideMore");
    await p.click('.gf-moremenu [data-side-more="permissions"]');
    await p.waitForSelector(".cd-pm .cd-pm-sec", { timeout: 10000 });
    assert.ok(await hitIs(p, ".cd-pm-chip", '.cd-page[data-page="permissions"]'), "Permissions is in front");
    await p.locator('.cd-pm-chip[data-pm-jump="special"]').click();
    await p.keyboard.press("Enter");
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press("Enter");
    await p.waitForTimeout(400);
    assert.deepEqual(await answers(p), [], "Enter on Permissions never answers the card");
    // Back to the chat: the card is there.
    await p.click(".cd-page-back");
    await p.waitForFunction((s) => { const e = document.querySelector(s); return !!e && !document.querySelector(".cd-page"); }, CARD, { timeout: 10000 });
    // Ctrl+, opens Settings too, with the card waiting; Esc there closes nothing of the card.
    await p.locator(CARD).focus();
    await p.keyboard.press("Control+,");
    await p.waitForSelector(".cd-set-page", { timeout: 10000 });
    await p.keyboard.press("Enter");
    await p.keyboard.press("Escape");
    await p.waitForTimeout(400);
    assert.deepEqual(await answers(p), [], "keys on Settings never reach the card left focused behind it");
    if (await p.locator(".cd-set-back").count()) await p.click(".cd-set-back");
    await p.waitForFunction(() => !document.querySelector(".cd-page"), null, { timeout: 10000 });
    assert.equal(await p.locator(CARD).count(), 1);
    // And Schedule, from the sidebar: it opens; the card waits.
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "schedule" })));
    await p.waitForSelector('.cd-page[data-page="schedule"]', { timeout: 10000 });
    assert.ok(await p.evaluate(() => !!document.querySelector('.gf-item[data-chat="local-a"] .gf-dot.is-wait')), "the row's Waiting for you dot");
    assert.deepEqual(await answers(p), []);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("IC4 another chat opens while the card waits; its keys are its own (Enter there never answers); the first chat's row keeps the blue dot; back, the card still waits and Esc opens its No box", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    await waitCard(p);
    await p.click(row("local-b"));
    await p.waitForFunction(() => { const S = window.CoderView._state; return S.project && S.project.id === "local-b"; }, null, { timeout: 10000 });
    await p.waitForSelector("#cdIn");
    assert.equal(await p.locator(".cd-permin").count(), 0, "the other chat has no card");
    await p.evaluate(() => document.activeElement && document.activeElement.blur());
    await p.keyboard.press("Enter");
    await p.keyboard.press("Escape");
    await p.click("#cdIn");
    await p.keyboard.type("Fix the docs heading");
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/turn" && c[2] === "local-b"), null, { timeout: 10000 });
    await p.waitForSelector("text=Answer in local-b", { timeout: 10000 });
    assert.deepEqual(await answers(p), [], "nothing in the other chat answers the card");
    await p.waitForSelector(row("local-a") + " .gf-dot.is-wait", { timeout: 10000 });
    await shot(p, "inlinecard-1215-other-chat-sidebar-dot.png");
    // Back: the card still waits; Esc on it opens the No box.
    await p.click(row("local-a"));
    await p.waitForSelector(CARD, { timeout: 10000 });
    await p.locator(CARD).focus();
    await p.keyboard.press("Escape");
    await p.waitForSelector(".cd-permin [data-perm-tell]", { timeout: 5000 });
    await p.keyboard.type("Call it shopping.txt");
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"));
    const a = await answers(p);
    assert.deepEqual(a.map((x) => [x.chat, x.choice, x.comment]), [["local-a", "no", "Call it shopping.txt"]]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("IC5 split view: a card waiting in one pane blocks nothing in the other, which takes clicks, text and a message", skip, async () => {
  const { browser, p, errors } = await site();
  try {
    await waitCard(p);
    await p.click(row("local-b"), { modifiers: ["Alt"] });
    await p.waitForSelector("#gfSplit iframe.gf-splitframe", { timeout: 15000 });
    const pane = () => p.frames().find((f) => /\/pane/.test(f.url()));
    for (let i = 0; i < 150 && !(pane() && await pane().evaluate(() => { const S = window.CoderView && window.CoderView._state; return !!(S && S.project && S.project.id === "local-b"); }).catch(() => false)); i++) await p.waitForTimeout(100);
    const f = pane();
    await f.waitForSelector("#cdIn");
    assert.equal(await p.locator(CARD).count(), 1, "the left pane's card still waits");
    // What is under the right pane's box, from the window: the pane's frame, not a card.
    const under = await p.evaluate(() => { const fr = document.querySelector("#gfSplit iframe.gf-splitframe").getBoundingClientRect(); const t = document.elementFromPoint(fr.left + fr.width / 2, fr.bottom - 60); return t ? (t.closest(".cd-permin") ? "card" : t.matches("iframe.gf-splitframe") ? "pane" : t.tagName) : ""; });
    assert.equal(under, "pane");
    await f.click("#cdIn");
    await f.fill("#cdIn", "Fix the docs heading");
    await f.press("#cdIn", "Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/turn" && c[2] === "local-b"), null, { timeout: 10000 });
    assert.deepEqual(await answers(p), [], "the right pane's Enter never answers the left pane's card");
    assert.equal(await p.locator(CARD).count(), 1);
    await shot(p, "inlinecard-1215-split-view.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("IC6 Permissions changed while the card waits: Always allow leaves it waiting for the click; another row does nothing; Never answers it No with the row's name and the chat says so; the running chat gets the choices", skip, async () => {
  const { browser, p, errors, store } = await site();
  try {
    // (The chat in Manual: the Manual list is the one it follows.)
    await p.click("#cdPlanSw");
    await p.click('[data-mdd="cdPlanSw"][data-sw="default"]');
    await p.waitForFunction(() => document.querySelector("#cdPlanSw").dataset.cur === "default");
    await waitCard(p);
    await p.evaluate(() => window.dispatchEvent(new CustomEvent("gf:route", { detail: "permissions" })));
    await p.waitForSelector(".cd-pm .cd-pm-sec", { timeout: 10000 });
    await p.click('[data-pm-list="manual"]');
    // (The groups fold since 2026-12-17: a pick opens its row's group first.)
    const pick = async (id, v) => { await p.evaluate((i) => { const f = document.querySelector('.cd-tl-row[data-tool="' + i + '"]').closest(".cd-pm-fold"); if (f && !f.classList.contains("is-open")) f.querySelector(".cd-pm-fh").click(); }, id); await p.selectOption('.cd-tl-row[data-tool="' + id + '"] select', v); await p.waitForTimeout(600); };
    const rulesCalls = () => p.evaluate(() => window.__calls.filter((c) => c[1] === "/rules" && c[2] === "local-a").length);
    // Always allow on Write: no answer, the card waits for the click; the running chat gets the choice for its next step.
    await pick("write", "allow");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/rules" && c[2] === "local-a"), null, { timeout: 10000 });
    assert.deepEqual(await answers(p), [], "Always allow never answers the card");
    const rb = await p.evaluate(() => window.__calls.filter((c) => c[1] === "/rules" && c[2] === "local-a").pop()[3]);
    assert.equal(rb.rules.toolsPage.write, "allow");
    assert.equal(await p.locator(CARD).count(), 1);
    // Write to Never in the Auto list, which this Manual chat does not follow: nothing.
    await p.click('[data-pm-list="auto"]');
    await pick("write", "deny");
    assert.deepEqual(await answers(p), [], "the other list leaves the card alone");
    await p.click('[data-pm-list="manual"]');
    // Another row, Edit, to Never: the Write card is not touched.
    const before = await rulesCalls();
    await pick("edit", "deny");
    await p.waitForFunction((n) => window.__calls.filter((c) => c[1] === "/rules" && c[2] === "local-a").length > n, before, { timeout: 10000 });
    assert.deepEqual(await answers(p), [], "a row that is not the card's does nothing to it");
    // Write to Never: the card is answered No with the row's name.
    await pick("write", "deny");
    await p.waitForFunction(() => window.__calls.some((c) => c[1] === "/answer"), null, { timeout: 10000 });
    const a = await answers(p);
    assert.deepEqual(a.map((x) => [x.chat, x.pid, x.choice, x.setting]), [["local-a", "pw1", "no", "Write"]]);
    assert.ok(store.setups >= 2);
    // Back in the chat: no card; the step says why it did not run.
    await p.click(".cd-page-back");
    await p.waitForFunction(() => !document.querySelector(".cd-page"), null, { timeout: 10000 });
    await p.waitForSelector("text=Stopped: Write is now set to Never in Permissions.", { timeout: 10000 });
    assert.equal(await p.locator(".cd-permin").count(), 0);
    await shot(p, "inlinecard-1215-never-stopped-line.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── THE REAL RUNNER ──────────────────────────────────────────────────────────────────────────────────────────────────
const say = (text) => ({ message: { role: "assistant", content: text }, usage: { in: 1, out: 1 } });
const callTool = (name, args, id = "c1") => ({ message: { role: "assistant", content: "", tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] }, usage: { in: 1, out: 1 } });
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function computer(steps) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), "inlinecard1215-")));
  const home = join(top, "home"), proj = join(top, "proj");
  mkdirSync(join(home, ".coder"), { recursive: true }); mkdirSync(proj, { recursive: true });
  const box = { queue: [...steps], reqs: [] };
  const send = async (req) => { box.reqs.push(JSON.stringify(req.messages || [])); if (!(req.tools || []).length) return say("ok"); return box.queue.shift() || say("Done."); };
  const r = await RUN.makeLocalRunner({ folder: proj, send, home, login: {}, env: { PATH: process.env.PATH, HOME: home, SHELL: "/bin/bash", USER: "ana", CODER_ENABLE_PROMPT_SUGGESTION: "false" }, platform: "linux" });
  return { top, home, proj, box, r, done: async () => { try { await r.close(); } catch { /* closed */ } rmSync(top, { recursive: true, force: true }); } };
}
async function waitAsk(c, project) {
  for (let k = 0; k < 600; k++) { const st = (await c.r.call("GET", "/state?project=" + project + "&since=0")).body; const pid = st && st.asking ? (typeof st.asking === "string" ? st.asking : st.asking.pid) : ""; if (pid) return pid; await sleep(15); }
  assert.fail("no card came");
}
async function waitEnd(c, project) {
  let st = null;
  for (let k = 0; k < 1200 && !(st && st.result); k++) { st = (await c.r.call("GET", "/state?project=" + project + "&since=0")).body; await sleep(15); }
  assert.ok(st && st.result, "the turn ended");
  return st.events || [];
}

test("IC7 the runner: a waiting Write card answered No by the setting is refused with the chat's line, Coder is told it was the setting, and the turn goes on; nothing is written", async () => {
  const c = await computer([callTool("write", { file_path: "notes.txt", content: "# Notes\n" }, "w1"), say("I left notes.txt alone.")]);
  try {
    const project = "local-ic7";
    const t = await c.r.call("POST", "/turn", { project, text: "Make notes.txt", messages: [], mode: "default", rules: { allow: [], toolsPage: { ...startingChoices() } } });
    assert.equal(t.status, 200, JSON.stringify(t.body));
    const pid = await waitAsk(c, project);
    const a = await c.r.call("POST", "/answer", { project, pid, choice: "no", setting: "Write" });
    assert.equal(a.body.ok, true, JSON.stringify(a.body));
    const ev = await waitEnd(c, project);
    const ans = ev.find((e) => e.type === "permanswer" && e.pid === pid);
    assert.deepEqual([ans.choice, ans.setting], ["no", "Write"]);
    const res = ev.find((e) => e.type === "result" && e.id === "w1");
    assert.equal(res.output, "Not run: " + settingNeverLine("Write"));
    assert.equal(res.ran, false);
    assert.ok(c.box.reqs.some((m) => m.includes("refused by that setting and was NOT run")), "Coder is told why");
    assert.ok(!c.box.reqs.some((m) => m.includes("doesn't want to proceed with this tool use")), "not as a No typed on the card");
    assert.ok(ev.some((e) => e.type === "done" && /left notes\.txt alone/.test(String(e.text || ""))), "the turn went on to Coder's answer");
    assert.equal(existsSync(join(c.proj, "notes.txt")), false);
  } finally { await c.done(); }
});

test("IC8 the runner: the Permissions page's choices sent while a turn runs (/rules with toolsPage) apply from the next step; a plain No still stops the turn", async () => {
  const c = await computer([callTool("write", { file_path: "a.txt", content: "a\n" }, "w1"), callTool("write", { file_path: "b.txt", content: "b\n" }, "w2"), say("Both done.")]);
  try {
    const project = "local-ic8";
    const t = await c.r.call("POST", "/turn", { project, text: "Make a.txt and b.txt", messages: [], mode: "default", rules: { allow: [], toolsPage: { ...startingChoices() } } });
    assert.equal(t.status, 200);
    const pid = await waitAsk(c, project);
    // Write set to Always allow while the first card waits: the card is not answered by it; the click is the approval.
    const rr = await c.r.call("POST", "/rules", { project, rules: { allow: [], toolsPage: { ...startingChoices(), write: "allow" } } });
    assert.equal(rr.body.ok, true, JSON.stringify(rr.body));
    await sleep(200);
    const st = (await c.r.call("GET", "/state?project=" + project + "&since=0")).body;
    assert.equal(typeof st.asking === "string" ? st.asking : st.asking && st.asking.pid, pid, "the card still waits");
    await c.r.call("POST", "/answer", { project, pid, choice: "yes" });
    const ev = await waitEnd(c, project);
    // The second write ran without a card: the new choice applied from the next step.
    assert.equal(ev.filter((e) => e.type === "permission").length, 1, "one card only");
    assert.equal(readFileSync(join(c.proj, "b.txt"), "utf8"), "b\n");
  } finally { await c.done(); }
  // (A plain No, with no setting and no words, still ends the turn as before.)
  const d = await computer([callTool("write", { file_path: "x.txt", content: "x\n" }, "w1"), say("never")]);
  try {
    const project = "local-ic8b";
    await d.r.call("POST", "/turn", { project, text: "Make x.txt", messages: [], mode: "default", rules: { allow: [], toolsPage: { ...startingChoices() } } });
    const pid = await waitAsk(d, project);
    await d.r.call("POST", "/answer", { project, pid, choice: "no" });
    const ev = await waitEnd(d, project);
    assert.equal(ev.find((e) => e.type === "result" && e.id === "w1").output, "Not run: you said no.");
    assert.ok(!ev.some((e) => e.type === "done" && /never/.test(String(e.text || ""))));
  } finally { await d.done(); }
});
