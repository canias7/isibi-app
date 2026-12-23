// LOCAL FIXES 2026-12-03 e (live test of a local chat in the desktop app): 1 a new chat's first message failed with two red
// "not running" boxes (its runner had stopped between its start and the turn; desktop side: coder/desktop/test/local-1203e);
// 2 "This chat is now named …" showed, but the header and Recents kept the old title; 3 an edit's card said "+4 −3 lines"
// for a one-line addition; 4 a helper's card answered after the turn stayed pinned under every later turn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { changeLines, lineDiffCounts } from "../container/coder-agent.mjs";
import { saveLocalTurn } from "../src/coder-local.mjs";
import { isAppPath } from "../src/coder-page.mjs";

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");

// ── 3 the edit card's counts ──────────────────────────────────────────────────────────────────────────────────────────────
test("LE3a the cause: the card counted every old line as removed and every new one as added", () => {
  // (What the live test's edit was: notes.txt's a, b, c made into a, b, c, d.)
  const c = changeLines("update", ["a", "b", "c"], ["a", "b", "c", "d"]);
  assert.deepEqual(c.lines, ["-a", "-b", "-c", "+a", "+b", "+c", "+d"], "the card's lines, which the page counted: +4 −3");
  assert.deepEqual([c.add, c.del], [1, 0], "now the counts are the diff's");
});

test("LE3b lineDiffCounts: shared lines are not counted, anywhere in the text", () => {
  assert.deepEqual(lineDiffCounts(["a", "b", "c"], ["a", "b", "c", "d"]), { add: 1, del: 0 });
  assert.deepEqual(lineDiffCounts(["a", "b", "c"], ["a", "X", "c"]), { add: 1, del: 1 });
  assert.deepEqual(lineDiffCounts(["x", "a", "y", "b"], ["a", "b", "z"]), { add: 1, del: 2 });
  assert.deepEqual(lineDiffCounts([], ["a", "b"]), { add: 2, del: 0 });
  assert.deepEqual(lineDiffCounts(["a"], []), { add: 0, del: 1 });
  assert.deepEqual(changeLines("create", [], ["a", "b"]).add, 2, "a new file: every line");
});

test("LE3c the page's card header takes Coder's own counts (the lines are kept as a fallback for an old card)", () => {
  assert.match(PAGE, /const own = e\.change && Number\.isInteger\(e\.change\.add\) && Number\.isInteger\(e\.change\.del\);/);
  assert.match(PAGE, /const add = own \? e\.change\.add : upd \?/);
});

// ── 2 the new name ────────────────────────────────────────────────────────────────────────────────────────────────────────
function bucket() {
  const m = new Map();
  return { m, get: async (k) => (m.has(k) ? { text: async () => m.get(k) } : null), put: async (k, v) => { m.set(k, v); } };
}
const META = { id: "local-abc1", where: "local", title: "", turn: 0 };

test("LE2a the cause: local-save kept the first message as the title and ignored the turn's new name", async () => {
  const a = await saveLocalTurn(bucket(), "u1", META, { events: [], title: "add line d to notes.txt please" });
  assert.equal(a.title, "add line d to notes.txt please", "with no name given: the first message, as before");
});

test("LE2b a plan's name is the chat's, unless it has a name of its own; a /rename or hook name always is", async () => {
  const b = bucket();
  const a = await saveLocalTurn(b, "u1", META, { events: [], title: "add line d", planTitle: "Add line d to notes.txt" });
  assert.equal(a.title, "Add line d to notes.txt");
  assert.equal(a.titleCustom, undefined);
  const c = await saveLocalTurn(b, "u1", { ...META, title: "Mine", titleCustom: true }, { events: [], planTitle: "Plan name" });
  assert.equal(c.title, "Mine", "a name of the owner's stays");
  const d = await saveLocalTurn(b, "u1", { ...META, title: "Old" }, { events: [], sessionTitle: "  Fix   the build " });
  assert.equal(d.title, "Fix the build"); assert.equal(d.titleCustom, true);
});

test("LE2c the page takes a 'renamed' step of a local turn into the header and Recents, and saves it", () => {
  // (2026-12-04: the turn is followed by the app whether or not its chat is on screen, ltPoll and ltEnd; in the browser:
  // local-run-1204.test.mjs.)
  assert.match(PAGE, /for \(const e of fresh\) if \(e && e\.type === 'renamed' && e\.text\) \{\n\s+const title = \[\.\.\.String\(e\.text\)\]\.slice\(0, 80\)\.join\(''\);[\s\S]{0,200}if \(on\) \{ S\.project = \{ \.\.\.S\.project, title \}; syncEntry\(\); \}/);
  // (2026-12-13: the turn's last save goes through localSave, which tries it again when it fails.)
  assert.match(PAGE, /await localSave\(run\.id, \{ events: localEvsKept\(evs\), \.\.\.\(msgs \|\| on \? \{ messages: localMsgsKept\(msgs \|\| base\) \} : \{\}\), title: firstTitle\(run\.text\), [\s\S]{0,80}\.\.\.names \}\)/);
});

// ── 1 and 4 in Chromium, the desktop bridge stubbed ───────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const NEW = "/Users/ana/projects/my-project";
// The bridge as the desktop app is: a call to a chat with no runner answers 404 notRunning. window.__dies: the runner stops
// after its first start (the live test's first message); window.__fails: every start fails with that error.
const BRIDGE = `(() => { const F = [];
  window.__calls = []; window.__run = {}; window.__starts = 0; let ev = [], late = [];
  window.__late = (c) => { late = c; };
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }), recent: async () => F.map((x) => ({ ...x })),
    choose: async () => { const f = { path: '${NEW}', label: '${NEW}', name: 'my-project', trusted: false }; F.unshift(f); return { ...f }; },
    trust: async (p) => { const f = F.find((x) => x.path === p); if (f) f.trusted = true; return true; }, forget: async () => true,
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async (o) => { window.__calls.push(['start', o.chat]); window.__starts++; await new Promise((r) => setTimeout(r, 150));
      if (window.__fails) throw new Error("Error invoking remote method 'local:start': Error: " + window.__fails);
      window.__run[o.chat] = window.__dies && window.__starts === 1 ? 0 : 1; return { ok: true }; },
    stop: async () => ({ ok: true }),
    call: async (o) => { const p = o.path.split('?')[0]; window.__calls.push(['call', p, !!window.__run[o.chat]]);
      if (!window.__run[o.chat]) return { status: 404, body: { error: window.__dies ? 'Coder stopped on this computer (exit 3): TypeError: x' : 'not running', notRunning: true } };
      if (p === '/turn') { ev = [{ type: 'user', text: o.body.text }]; if (window.__rename) ev.push({ type: 'renamed', text: window.__rename, by: 'plan' }); return { status: 200, body: { ok: true } }; }
      if (p === '/state') { ev.push({ type: 'done', text: 'Done here.' }); return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [], ...(window.__rename ? { planTitle: window.__rename } : {}) } } }; }
      if (p === '/bgstate') return { status: 200, body: { ok: true, background: [], finished: [], untold: 0, late, running: false } };
      if (p === '/answer') { late = []; return { status: 200, body: { ok: true, late: true } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-new1", name: "my-project", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: NEW, mode: "default", turn: 0, at: Date.now(), status: "idle" };

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block" });
  await ctx.addInitScript(BRIDGE);
  const errors = [], saves = [];
  const st = { made: false, title: "", turn: 0, events: [] };
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (m === "POST" && u.pathname === "/api/coder/projects") { st.made = true; return j({ ok: true, project: LOCAL }); }
      if (m === "POST" && u.pathname.endsWith("/local-save")) {
        const b = JSON.parse(req.postData() || "{}"); saves.push(b);
        if (st.slow && !b.partial) await new Promise((ok) => setTimeout(ok, st.slow));
        st.title = b.planTitle || b.sessionTitle || st.title || b.title; st.turn++; st.events.push(...(b.events || []));
        return j({ ok: true, project: { ...LOCAL, title: st.title, turn: st.turn } });
      }
      if (u.pathname === "/api/coder/projects/local-new1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (/^\/api\/coder\/projects\/local-new1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
      const API = {
        "GET /api/coder/github": { connected: true, login: "ana" },
        "GET /api/coder/github/repos": { repos: [] },
        "GET /api/coder/projects": { projects: st.made ? [{ id: "local-new1", title: st.title, repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] : [] },
        "GET /api/coder/projects/local-new1": { project: { ...LOCAL, title: st.title, turn: st.turn }, events: st.events, messages: [], queue: [] },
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
  await p.waitForSelector("#cdNlForm");
  return { p, errors, saves, st, st };
}
// The live test's way in: Open folder…, Trust folder, then the first message.
async function firstMessage(p, text) {
  await p.click("#cdNlOpenFolder");
  await p.waitForSelector("#cdTrustWrap"); await p.click("#cdTrustYes");
  await p.waitForFunction(() => ((document.querySelector("#cdNlOpenFolder.is-on") || { dataset: {} }).dataset.tip || "").endsWith("/" + "my-project"));
  await p.fill("#cdNlIn", text);
  await p.press("#cdNlIn", "Enter");
}

test("LE1a the first message after Trust folder: a runner gone at /turn is started again and the turn goes (no red boxes)", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.evaluate(() => { window.__dies = true; });
    await firstMessage(p, "add line d to notes.txt");
    await p.waitForFunction(() => document.body.textContent.includes("Done here."), null, { timeout: 8000 });
    const c = (await p.evaluate(() => window.__calls)).filter((x) => x[0] === "start" || x[1] === "/turn");
    // (2026-12-09: the page now asks the runner for this computer's connectors (/mcp) before the turn, so that call may be
    // the one that finds the runner gone; either way it is started again once and the turn goes to the new runner.)
    assert.deepEqual(c.filter((x) => x[0] === "start"), [["start", "local-new1"], ["start", "local-new1"]]);
    assert.deepEqual(c.filter((x) => x[1] === "/turn").slice(-1), [["call", "/turn", true]]);
    assert.ok(c.filter((x) => x[1] === "/turn").length <= 2);
    assert.equal(await p.$(".cd-err"), null, "no red box");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LE1b a start that really fails shows its own error, without the bridge's wrapping (not 'not running')", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await p.evaluate(() => { window.__fails = "Only a trusted folder can be used."; });
    await firstMessage(p, "add line d");
    // (2026-12-13: a message that could not be handed to Coder goes back to the box under a line that says why; it is no
    // longer kept in the chat with a red line under it. test/reliab-1213.test.mjs.)
    await p.waitForSelector(".cd-errbar");
    const t = await p.$$eval(".cd-errbar", (l) => l.map((x) => x.textContent));
    assert.ok(t.length === 1 && t[0] === "Only a trusted folder can be used. Your message is back in the box.", JSON.stringify(t));
    assert.equal(await p.inputValue("#cdIn"), "add line d");
    assert.equal((await p.evaluate(() => window.__calls)).some((x) => x[1] === "/turn"), false, "nothing sent to a runner that never started");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LE2d the plan's new name reaches the header and Recents during the turn, and stays after it is saved", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, saves } = await site(browser);
    await p.evaluate(() => { window.__rename = "Add line d to notes.txt"; });
    await firstMessage(p, "please add line d");
    await p.waitForFunction(() => document.body.textContent.includes("Done here."));
    // (The turn's last save: its first steps are saved at once since 2026-12-13.)
    for (let k = 0; k < 40 && !saves.some((x) => !x.partial); k++) await p.waitForTimeout(50);
    assert.equal(saves.find((x) => !x.partial).planTitle, "Add line d to notes.txt");
    assert.match(await p.textContent("#gfApp"), /This chat is now named “Add line d to notes\.txt”/);
    await p.waitForFunction(() => [...document.querySelectorAll('.gf-item[data-chat="local-new1"]')].some((x) => x.textContent.includes("Add line d to notes.txt")), null, { timeout: 5000 });
    const head = await p.evaluate(() => [...document.querySelectorAll(".cd-top, .cd-head, header")].map((x) => x.textContent).join(" | "));
    assert.ok(head.includes("Add line d to notes.txt") && !head.includes("please add line d"), head);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LE4b a chat opened again while its last turn is still being saved keeps a helper's card that came meanwhile", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, saves, st } = await site(browser);
    st.slow = 1500;
    await firstMessage(p, "count the lines with a workflow");
    await p.waitForFunction(() => document.body.textContent.includes("Done here."));
    await p.evaluate(() => window.__late([{ type: "permission", pid: "p1abc", tool: "bash", lines: ["wc -l notes.txt"], agent: "Count", late: true, at: Date.now() }]));
    await p.click('.gf-item[data-chat="local-new1"]');
    await p.waitForSelector('[data-perm="p1abc"]', { timeout: 8000 });
    assert.ok(saves.some((x) => !x.partial), "the turn's end is on its way");
    const gone = await p.evaluate(async () => { for (let t = Date.now(); Date.now() - t < 2500;) { if (!document.querySelector('[data-perm="p1abc"]')) return true; await new Promise((ok) => requestAnimationFrame(ok)); } return false; });
    assert.equal(gone, false, "the card stays while the turn is saved and the chat is read again");
    await p.click('[data-perm="p1abc"] [data-perm-choice="yes"]');
    await p.waitForFunction(() => !document.querySelector('[data-perm="p1abc"]'));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("LE4 a helper's card answered after the turn goes into the chat where it was answered, not under every later turn", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors, saves } = await site(browser);
    await firstMessage(p, "count the lines with a workflow");
    await p.waitForFunction(() => document.body.textContent.includes("Done here."));
    // The helper asks after the turn ended (the background list's look carries it), and the owner allows it once.
    await p.evaluate(() => window.__late([{ type: "permission", pid: "p1abc", tool: "bash", lines: ["wc -l notes.txt"], agent: "Count", late: true, at: Date.now() }]));
    // (The chat opened again reads its background list at once, with the card.)
    await p.click('.gf-item[data-chat="local-new1"]');
    await p.waitForSelector('[data-perm="p1abc"]', { timeout: 8000 });
    await p.click('[data-perm="p1abc"] [data-perm-choice="yes"]');
    await p.waitForFunction(() => !document.querySelector('[data-perm="p1abc"]'));
    // The next turn: the answered card sits before it, not at the end.
    await p.fill("#cdIn", "and now say bye");
    await p.press("#cdIn", "Enter");
    await p.waitForFunction(() => document.querySelectorAll(".cd-user").length === 2 && document.body.textContent.split("Done here.").length === 3);
    assert.equal(await p.evaluate(() => document.querySelectorAll('[data-perm="p1abc"]').length), 0, "allowed once leaves no card, not under later turns either");
    await p.waitForTimeout(300);
    // (Everything saved for that turn, its first steps at once and the rest with its end: 2026-12-13.)
    const ends = saves.map((x, i) => (x.partial ? -1 : i)).filter((i) => i >= 0);
    const last = saves.slice(ends[ends.length - 2] + 1).flatMap((x) => x.events);
    assert.deepEqual(last.slice(0, 2).map((e) => [e.type, e.pid]), [["permission", "p1abc"], ["permanswer", "p1abc"]], "saved with the chat, before that turn's steps");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
