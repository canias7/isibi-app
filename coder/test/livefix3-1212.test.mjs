// THE DESKTOP APP'S LIVE TEST AGAINST THE APPROVED FLOW (2026-12-12), ITS BUGS FIXED: one check per bug, each replayed
// through the page with the desktop app's Local mode faked (smooth-harness.mjs's chat, a picked repository's clone, and a
// reload served from what the page saved). No model call: every event is made up here. LIVEFIX3_SHOT=<dir> saves pictures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { site, ANSWER } from "./smooth-harness.mjs";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const JS = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const SHOT = process.env.LIVEFIX3_SHOT || "";
const shot = async (p, n) => { if (SHOT) { mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: join(SHOT, n) }); } };
const fn = (name) => { const i = JS.indexOf("function " + name + "("); assert.ok(i > 0, name); return JS.slice(i, JS.indexOf("\n  }\n", i)); };

// The runner's /state, wrapped in the page: `__inj` adds events once, `__draftOn` Coder's words so far, `__holdEnd` keeps the
// turn running after its done (the runner saving its end) while saying `answered`, as container/server.mjs does.
const WRAP = `(() => { const L = window.gofartherDesktop.local, orig = L.call; window.__inj = []; window.__holdEnd = false; window.__draftOn = '';
  L.call = async (q) => { const r = await orig(q);
    if (q.path.startsWith('/state') && r && r.body) { const b = r.body;
      if (window.__inj.length) b.events = (b.events || []).concat(window.__inj.splice(0).map((x) => Object.assign({ at: Date.now() }, x)));
      if (window.__draftOn) { b.drafting = { at: Date.now(), text: window.__draftOn }; b.running = true; }
      if (window.__holdEnd && window.__turnOver()) { b.running = true; b.answered = true; } }
    return r; }; })();`;
const open = async (o) => { const s = await site(chromium, o); await s.p.evaluate(WRAP); return s; };
const send = async (p, text) => { await p.fill("#cdIn", text); await p.press("#cdIn", "Enter"); };
const until = (p, f, arg, ms = 8000) => p.waitForFunction(f, arg, { timeout: ms });

test("B4 a step Coder has moved past is not live while its answer streams", skip, async () => {
  const { browser, p, errors } = await open();
  try {
    await send(p, "Read tour-data.csv and create summary.md with one line per row.");
    await until(p, () => !!document.querySelector(".cd-sf-live .cd-bgmove"));
    // Grok writes again: every call of its round had its result, though this page has not seen it yet.
    await p.evaluate(() => { window.__draftOn = "Lisbon is the first row."; });
    await until(p, () => !!document.querySelector("#cdDraft") || /Lisbon is the first/.test(document.querySelector("#cdLog").textContent));
    await p.waitForTimeout(400);
    assert.equal(!!(await p.$(".cd-sf-live .cd-bgmove")), false, "no Run in background for a step that has ended");
    assert.equal(await p.$$eval(".cd-sf-live", (xs) => xs.filter((x) => /Read the CSV|Reading/.test(x.textContent)).length), 0);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("B5 the turn's look ends as the answer comes, not when the runner finishes saving", skip, async () => {
  const { browser, p, errors } = await open();
  try {
    await p.evaluate(() => { window.__holdEnd = true; });
    await send(p, "Read tour-data.csv and create summary.md with one line per row.");
    await until(p, () => !!document.querySelector("#cdStop"));
    for (let k = 0; k < 3; k++) { await p.waitForTimeout(250); await p.evaluate(() => window.__next()); }
    await until(p, () => /summary\.md is written/.test(document.querySelector("#cdLog").textContent));
    await until(p, () => !document.querySelector("#cdStop") && !document.querySelector(".cd-turnline"), null, 1500);
    await shot(p, "02-done.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("B6 a plain ls is a command, not a listed directory", skip, async () => {
  const { browser, p } = await open();
  try {
    await send(p, "Read tour-data.csv and create summary.md with one line per row.");
    await until(p, () => !!document.querySelector(".cd-sf-live"));
    await p.evaluate(() => { window.__inj.push({ type: "bash", id: "l1", command: "ls", desc: "List files in the project folder" }, { type: "result", id: "l1", code: 0, output: "README.md\nnotes.txt" }); });
    await p.waitForTimeout(600);
    for (let k = 0; k < 3; k++) { await p.evaluate(() => window.__next()); await p.waitForTimeout(300); }
    await until(p, () => !document.querySelector("#cdStop") && !!document.querySelector(".cd-sf-sum"));
    const sum = await p.$$eval(".cd-sf-sum", (xs) => xs.map((x) => x.textContent).join(" | "));
    assert.doesNotMatch(sum, /listed/i);
    assert.match(sum, /Ran 2 commands/);
  } finally { await browser.close(); }
});

test("B7 the live step names an attached file, not its whole path, on one line", skip, async () => {
  const { browser, p } = await open({ W: 900 });
  try {
    // (CI 48944584664: events added before the send could ride a /state poll from before the turn and be dropped. Add them once
    // the turn's first step shows.)
    await send(p, "Read the attached file and the CSV, and tell me what is in each of them.");
    await until(p, () => !!document.querySelector(".cd-sf-live"));
    await p.evaluate(() => { window.__inj.push({ type: "result", id: "c1", code: 0, output: "x" }, { type: "bash", id: "r9", tool: "read", verb: "Read", command: "/root/.coder/projects/-root--coder-repos-ana--shop/local-hk1.out/attached/fruit-and-vegetables-of-the-whole-year.csv" }); });
    await until(p, () => /fruit-and-vegetables/.test((document.querySelector(".cd-sf-live") || {}).textContent || ""));
    const t = await p.textContent(".cd-sf-live .cd-sf-sh");
    assert.equal(t, "Reading fruit-and-vegetables-of-the-whole-year.csv");
    const h = await p.$eval(".cd-sf-live", (x) => x.getBoundingClientRect().height);
    assert.ok(h < 28, "one line: " + h);
    assert.match(CSS, /\.cd-sf-live \.cd-sf-sh \{[^}]*text-overflow: ellipsis/);
  } finally { await browser.close(); }
});

test("B8 a pasted text's chip comes back after a reload", skip, async () => {
  const { browser, ctx, p, errors } = await open();
  try {
    const saved = [];
    await ctx.route("https://gofarther.test/api/coder/projects/local-hk1/local-save", async (route) => { const b = JSON.parse(route.request().postData() || "{}"); saved.push(...(b.events || [])); return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true }) }); });
    const lines = Array.from({ length: 60 }, (_, k) => "row " + (k + 1) + ",apple," + k).join("\n");
    await p.focus("#cdIn");
    await p.evaluate((t) => { const dt = new DataTransfer(); dt.setData("text/plain", t); document.querySelector("#cdIn").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); }, lines);
    await until(p, () => !!document.querySelector(".cd-paste-chip, .cd-box-paste, [data-unpaste]"));
    await p.fill("#cdIn", "Sum the third column");
    await p.press("#cdIn", "Enter");
    for (let k = 0; k < 3; k++) { await p.waitForTimeout(300); await p.evaluate(() => window.__next()); }
    await until(p, () => !document.querySelector("#cdStop"));
    await until(p, () => !!document.querySelector(".cd-user .cd-paste-chip"));
    await p.waitForTimeout(800);
    const u = saved.filter((e) => e.type === "user").pop();
    assert.ok(u && Array.isArray(u.pastes) && u.pastes.length === 1, "the paste's length is saved with the message");
    // The reload: the chat as it was saved.
    const P = "https://gofarther.test/api/coder/projects/local-hk1";
    await ctx.route(P, (route) => route.request().method() === "GET" ? route.fulfill({ contentType: "application/json", body: JSON.stringify({ project: { id: "local-hk1", name: "calc", repo: "", title: "Calc", where: "local", computer: "vm", computerId: "0123456789abcdef0123456789abcdef", folder: "/Users/ana/work/calc", mode: "default", turn: 2, status: "idle" }, events: saved, messages: [], queue: [] }) }) : route.fallback());
    await p.reload({ waitUntil: "domcontentloaded" });
    await p.waitForSelector('.gf-item[data-chat="local-hk1"]', { timeout: 15000 });
    await p.click('.gf-item[data-chat="local-hk1"]');
    await until(p, () => /Sum the third column/.test((document.querySelector("#cdLog") || {}).textContent || ""));
    const bubble = await p.$$eval(".cd-user", (xs) => xs.map((x) => x.textContent).pop());
    assert.doesNotMatch(bubble, /row 30,apple/);
    assert.ok(!!(await p.$(".cd-user .cd-paste-chip")), "the chip is back");
    assert.match(await p.textContent(".cd-user .cd-paste-chip"), /60 lines/);
    await shot(p, "03-reload.png");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("B9 the edit ask names the file from the chat's folder", skip, async () => {
  for (const why of ["Do you want to make this edit to /Users/ana/work/calc/notes.txt?", "Do you want to make this edit to /root/.coder/worktrees/ana__shop/2026-12-12-84a7b693/notes.txt?"]) {
    const { browser, p } = await open();
    try {
      // (Added once the turn runs, not before the send: see B7.)
      await send(p, "Write the notes.");
      await until(p, () => !!document.querySelector("#cdStop"));
      await p.evaluate((w) => { window.__inj.push({ type: "permission", pid: "p7", id: "c1", tool: "write", why: w, lines: ["notes.txt"] }); }, why);
      await until(p, () => !!document.querySelector('[data-perm="p7"]'));
      const t = await p.textContent('[data-perm="p7"]');
      assert.match(t, /Do you want to make this edit to notes\.txt\?/);
      assert.doesNotMatch(t, /\/Users\/ana|\.coder\/worktrees/);
    } finally { await browser.close(); }
  }
});

test("B10 a new chat's title is short, made from its first message without a model call", skip, async () => {
  const { browser, ctx, p } = await open();
  try {
    const titles = [];
    await ctx.route("https://gofarther.test/api/coder/projects/local-hk1/local-save", async (route) => { const b = JSON.parse(route.request().postData() || "{}"); titles.push(b.title); return route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true }) }); });
    await send(p, "Read the README, tell me in one line what it is, then create notes.txt with hello and run ls");
    for (let k = 0; k < 3; k++) { await p.waitForTimeout(300); await p.evaluate(() => window.__next()); }
    await until(p, () => !document.querySelector("#cdStop"));
    await p.waitForTimeout(600);
    assert.ok(titles.length, "saved");
    assert.equal(titles.pop(), "Read the README");
    assert.doesNotMatch(JS.slice(JS.indexOf("const firstTitle"), JS.indexOf("function joinRecents")), /call\(|fetch\(/);
  } finally { await browser.close(); }
});

test("MOVE a sent message never moves down while the reply comes in and the turn ends", skip, async () => {
  const { browser, p } = await open();
  try {
    await p.evaluate(() => { window.__tops = []; const f = () => { const u = [...document.querySelectorAll(".cd-log .cd-user")].pop(); if (u && /tour-data/.test(u.textContent)) window.__tops.push(Math.round(u.getBoundingClientRect().top)); requestAnimationFrame(f); }; requestAnimationFrame(f); });
    await send(p, "Read tour-data.csv and create summary.md with one line per row.");
    await p.waitForTimeout(600); await p.evaluate(() => window.__next());
    await p.waitForTimeout(600); await p.evaluate(() => window.__next());
    await p.waitForTimeout(400);
    const words = ANSWER.split(/(?<=\s)/);
    for (let k = 6; k <= words.length; k += 6) { await p.evaluate((t) => { window.__draftOn = t; }, words.slice(0, k).join("")); await p.waitForTimeout(60); }
    await p.evaluate(() => { window.__draftOn = ""; window.__next(); });
    await until(p, () => !document.querySelector("#cdStop"));
    await p.waitForTimeout(800);
    const tops = await p.evaluate(() => window.__tops);
    const downs = tops.slice(1).map((t, i) => t - tops[i]).filter((d) => d > 1);
    assert.deepEqual(downs, [], "moved down: " + JSON.stringify(tops.filter((t, i) => i === 0 || t !== tops[i - 1])));
  } finally { await browser.close(); }
});

// ── The send → clone → chat flow, with a picked repository ──
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const WT = "/home/ana/.coder/worktrees/ana__shop/2026-12-12-abcd";
const DESK = "window.__clones = []; window.__cloneGo = null; window.__ev = []; window.gofartherDesktop = { local: { info: async () => ({ computer: 'vm', computerId: '" + CID + "', platform: 'linux', signedIn: true }), recent: async () => [], " +
  "branches: async () => ({ branches: ['main', 'dev', 'feature/login'], defaultBranch: 'main' }), " +
  "clone: (r, br) => { window.__clones.push([r, br]); return new Promise((res) => { window.__cloneGo = () => res({ path: '" + WT + "', repo: r, branch: br || 'main', worktree: true }); }); }, " +
  "choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '" + CID + "' }), start: async () => ({ ok: true }), stop: async () => ({ ok: true }), " +
  "call: async (o) => { const path = o.path.split('?')[0]; if (path === '/turn') { window.__ev.push({ at: Date.now(), type: 'user', text: o.body.text }); return { status: 200, body: { ok: true } }; } " +
  "if (path === '/state') { const since = Number((/since=([0-9]+)/.exec(o.path) || [])[1]) || 0; return { status: 200, body: { running: true, events: window.__ev.slice(since), next: window.__ev.length } }; } " +
  "if (path === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late: [], running: false } }; " +
  "return { status: 200, body: /changes/.test(o.path) ? { repo: true, gh: 'ana/shop', branch: 'main', files: [] } : { ok: true } }; }, claimWorktree: async () => true } };";

async function cloneSite() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block", deviceScaleFactor: 2, colorScheme: "light" });
  await ctx.addInitScript(DESK);
  let proj = null;
  await ctx.route("https://gofarther.test/**", async (route) => {
    const rq = route.request(), u = new URL(rq.url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname === "/api/coder/github") return j({ ok: true, connected: true, login: "ana" });
      if (u.pathname === "/api/coder/github/repos") return j({ repos: [{ repo: "ana/shop" }, { repo: "ana/blog" }] });
      if (u.pathname === "/api/coder/settings") return j({ prefs: {} });
      // (The server's copy of a chat stays empty until its turn is saved: turn 0, no title.)
      if (u.pathname === "/api/coder/projects" && rq.method() === "POST") { const b = JSON.parse(rq.postData() || "{}"); proj = { id: "local-k7wq2zab9", where: "local", kind: b.kind, folder: b.folder, computer: "vm", computerId: CID, title: "", turn: 0 }; return j({ project: proj }); }
      if (u.pathname === "/api/coder/projects/local-k7wq2zab9") { await new Promise((ok) => setTimeout(ok, 400)); return j({ project: proj, events: [] }); }
      if (u.pathname === "/api/coder/projects") return j({ projects: proj ? [proj] : [] });
      return j({});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage();
  const errors = []; p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
  await p.waitForSelector("#cdNlRepoList .cd-nl-prow", { timeout: 15000 });
  return { browser, p, errors };
}
// Frame by frame from the send: the message's place, the timer's start, whether "Loading chat…", the steps line, the
// composer's Stop and the chat's row in Recents showed.
const WATCH = `(() => { const W = window.__w = { tops: [], froms: new Set(), loading: 0, noSteps: 0, noStop: 0, noRow: 0, frames: 0, chatFrames: 0 };
  const f = () => { const u = [...document.querySelectorAll('.cd-log .cd-user')].pop();
    if (u && /Fix the login page/.test(u.textContent)) { W.frames++;
      W.tops.push(Math.round(u.getBoundingClientRect().top));
      const t = document.querySelector('.cd-turnline [data-work-from]'); if (t) W.froms.add(t.getAttribute('data-work-from'));
      if (document.querySelector('.cd-loading-chat')) W.loading++;
      if (!document.querySelector('.cd-sf-live, .cd-sf')) W.noSteps++;
      if (!document.querySelector('#cdStop, #cdNlStop')) W.noStop++;
      if (window.__chatMade) { W.chatFrames++; if (!document.querySelector('.gf-item[data-chat="local-k7wq2zab9"]')) W.noRow++; } }
    requestAnimationFrame(f); }; requestAnimationFrame(f); })();`;

test("B1 B2 B3 send, clone and chat are one view: the message stays, one timer, the steps line, Stop and Recents", skip, async () => {
  const { browser, p, errors } = await cloneSite();
  try {
    await p.click('[data-clone="ana/shop"]');
    await p.waitForSelector('.cd-nl-br-row[data-nl-br="main"]');
    await p.click('.cd-nl-br-row[data-nl-br="main"]');
    await p.waitForSelector("#cdNlGhPicked");
    await p.evaluate(WATCH);
    await p.fill("#cdNlIn", "Fix the login page");
    await p.click("#cdNlForm .cd-send");
    await p.waitForSelector("#cdNlCloning");
    assert.match(await p.textContent("#cdNlCloning"), /Cloning ana\/shop/);
    assert.ok(!!(await p.$("#cdNlStop")), "the composer keeps Stop while it clones");
    await shot(p, "01-cloning.png");
    await p.waitForTimeout(1200);
    await p.evaluate(() => { window.__cloneGo(); });
    await until(p, () => !!document.querySelector("#cdStop") && !!document.querySelector('.gf-item[data-chat="local-k7wq2zab9"]'));
    await p.evaluate(() => { window.__chatMade = true; });
    await until(p, () => /Cloned ana\/shop/.test((document.querySelector(".cd-sf-live, .cd-sf") || {}).textContent || ""));
    await p.waitForTimeout(1500);
    await shot(p, "01b-chat.png");
    const w = await p.evaluate(() => ({ ...window.__w, froms: [...window.__w.froms] }));
    assert.equal(w.loading, 0, "no Loading chat… between the send and the chat");
    assert.ok(Math.max(...w.tops) - Math.min(...w.tops) <= 1, "the message stays put: " + JSON.stringify([...new Set(w.tops)]));
    assert.equal(w.froms.length, 1, "one timer from the send: " + w.froms.join(","));
    assert.equal(w.noSteps, 0, "the steps line shows throughout");
    assert.equal(w.noStop, 0, "Stop shows throughout");
    assert.ok(w.chatFrames > 10); assert.equal(w.noRow, 0, "the chat stays in Recents");
    // One branch name: the chat's own, from the start.
    assert.match(await p.textContent("#cdGhLine"), /coder\/local-k7wq2z/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("B3 Stop while it clones: nothing is made, the message goes back in the box", skip, async () => {
  const { browser, p, errors } = await cloneSite();
  try {
    await p.click('[data-clone="ana/shop"]');
    await p.click('.cd-nl-br-row[data-nl-br="dev"]');
    await p.fill("#cdNlIn", "Fix the login page");
    await p.click("#cdNlForm .cd-send");
    await p.waitForSelector("#cdNlStop");
    await p.click("#cdNlStop");
    await p.waitForSelector("#cdNlIn");
    assert.equal(await p.inputValue("#cdNlIn"), "Fix the login page");
    await p.evaluate(() => window.__cloneGo());
    await p.waitForTimeout(500);
    assert.ok(!!(await p.$("#cdNlIn")), "still on the new-chat screen");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("SMALL the branch step: no Start on button, a quiet focus, no jump; the pick in the tab's own label", skip, async () => {
  const { browser, p } = await cloneSite();
  try {
    const top0 = await p.$eval(".cd-nl-ptitle", (x) => x.getBoundingClientRect().top);
    await p.click('[data-clone="ana/shop"]');
    await p.waitForSelector('.cd-nl-br-row[data-nl-br="main"]');
    assert.equal(!!(await p.$(".cd-nl-br-start")), false);
    await p.focus("#cdNlBrQ");
    const ring = await p.$eval("#cdNlBrQ", (x) => { const s = getComputedStyle(x); return s.outlineStyle + " " + s.borderColor; });
    assert.doesNotMatch(ring, /rgb\(2[0-9]{2}, 1[0-9]{2}, [0-9]{1,2}\)/, "no orange ring: " + ring);
    assert.match(ring, /^none /);
    const top1 = await p.$eval(".cd-nl-ptitle", (x) => x.getBoundingClientRect().top);
    assert.ok(Math.abs(top1 - top0) <= 2, "the block stays: " + top0 + " → " + top1);
    await p.click('.cd-nl-br-row[data-nl-br="dev"]');
    await p.waitForSelector("#cdNlGhTab #cdNlGhPicked");
    assert.match(await p.textContent("#cdNlGhTab"), /^ana\/shop·dev$/);
    assert.equal(!!(await p.$(".cd-nl-psum")), false, "no row of its own");
  } finally { await browser.close(); }
});

test("B2 source: the first message's stand-in keeps the send's time; the clone is the turn's first step", () => {
  assert.match(fn("localSend"), /at: nlp \? Number\(nlp\.at\) : Date\.now\(\)/);
  assert.match(fn("localSend"), /tool: 'clone', verb: 'Cloned'/);
  assert.match(fn("stepFoldWords"), /'cloned ' \+/);
});

test("B6 unit: bashSearch leaves ls and tree as commands", () => {
  const src = fn("bashSearch") + "\n  }";
  const bashSearch = new Function(src + "; return bashSearch;")();
  assert.equal(bashSearch("ls"), null);
  assert.equal(bashSearch("ls -la src"), null);
  assert.equal(bashSearch("tree"), null);
  assert.deepEqual(bashSearch("grep -rn foo ."), { kind: "search", what: "foo" });
});
