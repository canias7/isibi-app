// EDITING IN THE FILES PANE, in Chromium: an edit is saved in the folder it was made in, one not saved yet is kept while another
// file or chat is shown, and a folder with a name of JavaScript's own ("constructor") shows like any other.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => {}, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const INST = "a".repeat(32), A = "/Users/ana/one", B = "/Users/ana/two";
const BRIDGE = `(() => { const ok = async () => ({ ok: true }); window.__writes = [];
  const FILES = { 'a.txt': 'first', 'b.txt': 'second', 'constructor/make.js': 'x', '__proto__/odd.js': 'y', 'toString': 'z' };
  window.__disk = { '${A}': { __proto__: null, ...FILES, ['__proto__/odd.js']: 'y' }, '${B}': { __proto__: null, ...FILES } };
  window.gofartherDesktop = {
    desk: { apps: async () => [], open: ok, reveal: ok,
      fileWrite: async (o) => { window.__writes.push([o.folder, o.file, o.text]); const d = window.__disk[o.folder]; if (!o.force && d[o.file] !== o.expect) return { ok: false, changed: true, file: o.file }; d[o.file] = o.text; return { ok: true, file: o.file }; },
      filesList: async (o) => ({ files: Object.keys(window.__disk[o.folder]).sort(), cut: false }),
      fileRead: async (o) => { const t = window.__disk[o.folder][o.file]; return { ok: true, binary: false, text: t, lines: t.split('\\n').length, cut: false }; },
      changes: async () => ({ ok: true, git: false, files: [] }),
      previewList: async () => ({ found: false, configurations: [], errors: [] }), paneBounds: ok, onPreview: () => {}, onBrowser: () => {}, onTerm: () => {}, onTermDock: () => {}, termStart: ok, termStop: ok, termResize: ok, termInput: ok },
    local: { envs: async () => [], info: async () => ({ computer: 'vm', computerId: '${INST}', platform: 'darwin', signedIn: true }), recent: async () => ['${A}', '${B}'].map((path) => ({ path, name: path.split('/').pop(), trusted: true })),
      choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${INST}' }), start: ok, stop: ok,
      call: async (q) => (q.path.startsWith('/state') ? { status: 200, body: { running: false, events: [], next: 0 } } : { status: 200, body: { ok: true } }) } }; })();`;
const chat = (id, folder) => ({ id, name: folder.split("/").pop(), repo: "", title: "Chat " + id, base: "", branch: "", where: "local", computer: "vm", computerId: INST, folder, mode: "default", turn: 1, at: Date.now(), status: "idle" });
const CHATS = [chat("local-one1", A), chat("local-two2", B)];

async function site(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: "block" });
  await ctx.addInitScript(BRIDGE);
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const c = CHATS.find((x) => u.pathname.startsWith("/api/coder/projects/" + x.id));
      if (c && u.pathname.endsWith("/local-setup")) return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (c && u.pathname.endsWith(c.id)) return j({ project: c, events: [{ type: "user", text: "Hi", at: 1 }, { type: "done", text: "Ready in " + c.id + ".", at: 4 }], messages: [], queue: [] });
      if (c) return j({ ok: true, project: c });
      return j(u.pathname === "/api/coder/projects" ? { projects: CHATS } : u.pathname === "/api/coder/settings" ? { prefs: {} } : {});
    }
    const file = join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[(/\.\w+$/.exec(file) || [""])[0]] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(String(e))));
  const p = await ctx.newPage();
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  const open = async (id) => { await p.click('.gf-item[data-chat="' + id + '"]'); await p.waitForFunction((t) => document.body.textContent.includes(t), "Ready in " + id + "."); await p.waitForSelector("#cdFlBtn"); };
  await p.waitForSelector('.gf-item[data-chat="local-one1"]', { timeout: 20000 });
  await open("local-one1");
  const pane = async () => { if (!(await p.locator("#cdSidePane:visible .cd-ft").count())) await p.click("#cdFlBtn"); await p.waitForSelector('#cdSidePane .cd-ft-row[data-dk-f="a.txt"]'); };
  const file = async (f) => { await p.click('#cdSidePane .cd-ft-row[data-dk-f="' + f + '"]'); await p.waitForFunction((n) => { const b = document.querySelector("#cdSidePane .cd-fv-head b"); return b && b.textContent === n && document.querySelector("#cdSidePane .cd-fe-ta"); }, f.split("/").pop()); };
  const type = async (t) => { await p.click(".cd-fe-ta"); await p.keyboard.press("End"); await p.keyboard.type(t); };
  return { p, open, pane, file, type, errors, text: () => p.inputValue(".cd-fe-ta") };
}

test("an edit typed just before another chat is opened is saved in its own folder, never in the other chat's", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, open, pane, file, type, errors } = await site(browser);
    await pane(); await file("a.txt"); await type("!");
    await open("local-two2");
    await p.waitForFunction(() => window.__writes.length > 0);
    await p.waitForTimeout(300);
    assert.deepEqual(await p.evaluate(() => window.__writes), [[A, "a.txt", "first!"]]);
    assert.equal(await p.evaluate((b) => window.__disk[b]["a.txt"], B), "first");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("with Auto save off, an edit not saved yet is kept while another file or chat is shown, and named when the file changed meanwhile", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, open, pane, file, type, text, errors } = await site(browser);
    await pane(); await file("a.txt");
    await p.click('[data-dk="fe-menu"]'); await p.click('[data-dk="fe-auto"]');
    await type(" edit"); await p.waitForSelector('[data-dk="fe-save"]');
    await file("b.txt"); assert.equal(await text(), "second");
    await file("a.txt"); assert.equal(await text(), "first edit");
    await open("local-two2"); await pane(); await file("a.txt"); assert.equal(await text(), "first", "the other folder's own file");
    await open("local-one1"); await pane(); await file("a.txt"); assert.equal(await text(), "first edit");
    // Changed on disk while it was away: said, and nothing is written over it by itself.
    await file("b.txt");
    await p.evaluate((a) => { window.__disk[a]["a.txt"] = "theirs"; }, A);
    await file("a.txt"); assert.equal(await text(), "first edit");
    await p.waitForSelector(".cd-fe-warn");
    assert.deepEqual(await p.evaluate(() => window.__writes), []);
    await p.click('[data-dk="fe-discard"]');
    await p.waitForFunction(() => (document.querySelector(".cd-fe-ta") || {}).value === "theirs");
    await file("b.txt"); await file("a.txt"); assert.equal(await text(), "theirs", "given up for good");
    // Cancel gives it up too.
    await type("?"); await p.click('[data-dk="fe-cancel"]'); await file("b.txt"); await file("a.txt"); assert.equal(await text(), "theirs");
    await type("?"); await p.click('[data-dk="fe-save"]'); await p.waitForFunction(() => window.__writes.length === 1);
    assert.deepEqual(await p.evaluate(() => window.__writes[0]), [A, "a.txt", "theirs?"]);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("folders named constructor and __proto__ show in the tree and open; so does a file named toString", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, pane, file, text, errors } = await site(browser);
    await pane();
    for (const d of ["constructor", "__proto__"]) await p.click('#cdSidePane .cd-ft-row.is-dir[data-dk-f="' + d + '"]');
    await file("constructor/make.js"); assert.equal(await text(), "x");
    await file("__proto__/odd.js"); assert.equal(await text(), "y");
    await file("toString"); assert.equal(await text(), "z");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
