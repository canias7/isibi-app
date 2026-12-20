// A LOCAL CHAT WITH NO FOLDER (2026-12-10). In the reference desktop app, "This computer" with "Choose folder" left empty
// still starts a local session when you type a message. Coder now does the same: the desktop app makes a fresh, empty
// folder of the chat's own under ~/.coder/chats/ (folders.js scratch), trusts it, and the chat starts there. The reference's
// docs don't say which folder it uses then; a fresh empty folder is safer than the home folder (which can't be trusted).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, realpathSync, statSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { isAppPath } from "../src/coder-page.mjs";
const require = createRequire(import.meta.url);
const { makeFolders } = require("../desktop/folders.js");

const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
const PRELOAD = readFileSync(new URL("../desktop/preload.js", import.meta.url), "utf8");

test("NF1 scratch makes a fresh empty folder under ~/.coder/chats/, trusted, on the list; each call a new one", () => {
  const home = realpathSync.native(mkdtempSync(path.join(tmpdir(), "coder-nf-")));
  try {
    const f = makeFolders({ file: path.join(home, "app", "local-folders.json"), home });
    const a = f.scratch(Date.UTC(2026, 11, 10), () => "aaaa1111"), b = f.scratch(Date.UTC(2026, 11, 10), () => "bbbb2222");
    assert.equal(a.path, path.join(home, ".coder", "chats", "2026-12-10-aaaa1111"));
    assert.equal(a.trusted, true);
    assert.notEqual(a.path, b.path);
    assert.ok(statSync(a.path).isDirectory());
    assert.deepEqual(readdirSync(a.path), []);
    assert.equal(f.isTrusted(a.path), true);
    assert.equal(f.isTrusted(home), false, "never the home folder");
    assert.equal(f.problem(a.path), "");
    // The same name twice is refused (mkdir without recursive), not reused.
    assert.equal(f.scratch(Date.UTC(2026, 11, 10), () => "aaaa1111"), null);
  } finally { rmSync(home, { recursive: true, force: true }); }
});

test("NF2 no home folder known: no scratch folder", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "coder-nf-"));
  try { assert.equal(makeFolders({ file: path.join(dir, "f.json"), home: "" }).scratch(), null); } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("NF3 the bridge: local:scratch in the app, scratch() in the preload, and the page asks for it before saying a folder is needed", () => {
  assert.match(MAIN, /ipcMain\.handle\("local:scratch", allowed\(\(\) => fold\(\)\.scratch\(\)\)\)/);
  assert.match(PRELOAD, /scratch: \(\) => ipcRenderer\.invoke\("local:scratch"\)/);
  // (One helper since 2026-12-20, scratchFolder, shared with the voice's start_chat.)
  assert.match(PAGE, /async function scratchFolder\(\) \{\s*\n\s*if \(!DESKTOP_LOCAL \|\| typeof DESKTOP_LOCAL\.scratch !== 'function'\) return null;\s*\n\s*const sf = await DESKTOP_LOCAL\.scratch\(\)/);
  const i = PAGE.indexOf("if (!S.local.pick) { const sf = await scratchFolder();"), j = PAGE.indexOf("if (!S.local.pick) { S.local.error = NO_FOLDER_TEXT;");
  assert.ok(i > 0 && j > i, "scratch first, the message only when it fails");
});

// ── IN CHROMIUM: "No folder", type a message, the chat starts in the folder the app made ──────────────────────────────
let chromium = null;
try { chromium = createRequire(import.meta.url)("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SCR = "/Users/ana/.coder/chats/2026-12-10-aaaa1111";
const BRIDGE = `(() => { window.__calls = []; let ev = [];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin' }), recent: async () => [],
    choose: async () => null, trust: async () => true, forget: async () => true,
    scratch: async () => { window.__calls.push(['scratch']); return { path: '${SCR}', label: '~/.coder/chats/2026-12-10-aaaa1111', name: '2026-12-10-aaaa1111', trusted: true }; },
    inspect: async () => ({ problem: '', grants: { allow: [], dirs: [], mode: '', hooks: [], files: [], bad: [] } }),
    signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async (o) => { window.__calls.push(['start', o.chat, o.folder]); return { ok: true }; },
    stop: async () => ({ ok: true }),
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0]]);
      if (o.path === '/turn') { ev = [{ type: 'user', text: o.body.text }]; return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { ev.push({ type: 'done', text: 'Hey!' }); return { status: 200, body: { running: false, events: ev.slice(0), next: ev.length, result: { status: 'done', messages: [] } } }; }
      return { status: 200, body: { ok: true } }; } } }; })();`;
const LOCAL = { id: "local-nf1", name: "2026-12-10-aaaa1111", repo: "", title: "", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SCR, mode: "default", turn: 0, at: Date.now(), status: "idle" };

test("NF4 No folder + HEY: the app makes the chat's folder, the chat is made there and its runner starts in it", skip, async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block" });
    await ctx.addInitScript(BRIDGE);
    const errors = [], posted = [];
    await ctx.route("https://gofarther.test/**", async (route) => {
      const req = route.request(), u = new URL(req.url()), m = req.method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname.startsWith("/api/")) {
        if (m === "POST" && u.pathname === "/api/coder/projects") { posted.push(JSON.parse(req.postData() || "{}")); return j({ ok: true, project: LOCAL }); }
        if (u.pathname === "/api/coder/projects/local-nf1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        if (m === "POST" && u.pathname.endsWith("/local-save")) return j({ ok: true, project: { ...LOCAL, title: "HEY", turn: 1 } });
        if (u.pathname === "/api/coder/projects/local-nf1") return j({ project: LOCAL, events: [], messages: [], queue: [] });
        if (/^\/api\/coder\/projects\/local-nf1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
        if (u.pathname === "/api/coder/projects") return j({ projects: [] });
        if (u.pathname === "/api/coder/github") return j({ connected: false });
        if (u.pathname === "/api/coder/settings") return j({ prefs: {} });
        return j({});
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
    await p.fill("#cdNlIn", "HEY");
    await p.press("#cdNlIn", "Enter");
    await p.waitForFunction(() => window.__calls.some((c) => c[0] === "start"), null, { timeout: 15000 });
    const calls = await p.evaluate(() => window.__calls);
    assert.ok(calls.some((c) => c[0] === "scratch"));
    assert.deepEqual(calls.find((c) => c[0] === "start"), ["start", "local-nf1", SCR]);
    assert.equal(posted[0].folder, SCR);
    assert.equal(await p.$("#cdNlErr"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

// ── THE VOICE'S start_chat WITH NO FOLDER (live test 2026-12-20: "No trusted folder yet. Pick one in the app first.") ──
// The same path as the new-chat screen: scratchFolder, the folder the desktop app makes, trusted, then the chat there.
const VOICE_BRIDGE = `(() => { window.__replies = {}; window.gofartherDesktop.voice = {
  onCmd: (f) => { window.__cmd = f; }, reply: async (id, v) => { window.__replies[id] = v; }, event: async () => ({}), show: async () => ({}) }; })();`;

test("NF5 the source: vmStart uses scratchFolder when no folder is named and none is trusted; a named folder still has to be trusted", () => {
  const i = PAGE.indexOf("async function vmStart(a)"), body = PAGE.slice(i, PAGE.indexOf("\n  }\n", i));
  assert.match(body, /let f = await vmFolder\(a\.folder\), scratch = false;\s*\n\s*if \(!f && !a\.folder\) \{ f = await scratchFolder\(\); scratch = !!f; \}/);
  assert.match(body, /'No trusted folder called ' \+ String\(a\.folder\)\.slice\(0, 60\) \+ '\. Trust it in the app first\.'/);
  assert.doesNotMatch(body.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n"), /No trusted folder yet\. Pick one in the app first\./, "the old refusal is gone (only the comment quotes it)");
  assert.match(body, /\.\.\.\(scratch \? \{ scratch: true \} : \{\}\)/);
  const L = require("../desktop/voice-logic.js");
  // (Since 2026-12-20 the line is tied to scratch: true, and the answer carries where, plain words to repeat.)
  assert.match(L.INSTRUCTIONS, /say "a new scratch folder" only when it has scratch: true; otherwise name the folder by where, never as new/); // (shortened 2026-12-20)
  assert.match(body, /const where = scratch \? 'a new scratch folder' : 'the folder ' \+/);
});

test("NF6 the voice's start_chat with no folder: a fresh scratch folder, the chat made and started there, scratch: true in its answer", skip, async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: "block" });
    await ctx.addInitScript(BRIDGE);
    await ctx.addInitScript(VOICE_BRIDGE);
    const errors = [], posted = [];
    await ctx.route("https://gofarther.test/**", async (route) => {
      const req = route.request(), u = new URL(req.url()), m = req.method();
      if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      if (u.pathname.startsWith("/api/")) {
        if (m === "POST" && u.pathname === "/api/coder/projects") { posted.push(JSON.parse(req.postData() || "{}")); return j({ ok: true, project: LOCAL }); }
        if (u.pathname === "/api/coder/projects/local-nf1/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
        if (m === "POST" && u.pathname.endsWith("/local-save")) return j({ ok: true, project: { ...LOCAL, title: "hello", turn: 1 } });
        if (u.pathname === "/api/coder/projects/local-nf1") return j({ project: LOCAL, events: [], messages: [], queue: [] });
        if (/^\/api\/coder\/projects\/local-nf1\/./.test(u.pathname)) return route.fulfill({ status: 409, contentType: "application/json", body: "{}" });
        if (u.pathname === "/api/coder/projects") return j({ projects: [] });
        if (u.pathname === "/api/coder/github") return j({ connected: false });
        if (u.pathname === "/api/coder/settings") return j({ prefs: {} });
        return j({});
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
    await p.waitForFunction(() => typeof window.__cmd === "function", null, { timeout: 15000 });
    // A named folder that isn't trusted: still refused, nothing made.
    await p.evaluate(() => window.__cmd({ id: "c0", op: "start", args: { request: "make hello.txt", folder: "secret-stuff" } }));
    await p.waitForFunction(() => window.__replies.c0, null, { timeout: 15000 });
    assert.match((await p.evaluate(() => window.__replies.c0)).error, /No trusted folder called secret-stuff/);
    assert.ok(!(await p.evaluate(() => window.__calls)).some((c) => c[0] === "scratch"), "no scratch folder for a named folder");
    // No folder named, none trusted: the scratch folder, as the new-chat screen does.
    await p.evaluate(() => window.__cmd({ id: "c1", op: "start", args: { request: "Create a file called hello.txt with the words I'm there." } }));
    await p.waitForFunction(() => window.__replies.c1, null, { timeout: 15000 });
    const r = await p.evaluate(() => window.__replies.c1);
    assert.equal(r.error, undefined, JSON.stringify(r));
    assert.equal(r.ok, true);
    assert.equal(r.scratch, true);
    assert.equal(r.folder, "2026-12-10-aaaa1111");
    assert.equal(r.chat, "local-nf1");
    const calls = await p.evaluate(() => window.__calls);
    assert.ok(calls.some((c) => c[0] === "scratch"));
    assert.equal(posted[0].folder, SCR, "the chat is made in the scratch folder");
    assert.deepEqual(calls.find((c) => c[0] === "start"), ["start", "local-nf1", SCR], "and its runner starts there");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
