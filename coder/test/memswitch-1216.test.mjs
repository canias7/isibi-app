// AUTO MEMORY ON OR OFF ON THE MEMORY PAGE (owner, 2026-12-16, mockup "I"). On the Auto memory tab, a bar along the bottom of
// the notes side: "Auto memory for <folder>" with a switch for the folder picked in the Folder menu, and "All folders…", a small
// window with an "All folders" switch (Mixed when some are on and some off) and one switch per folder on this computer. The same
// setting as a local chat's /memory switch (localStorage gf_localautomem:<folder>, sent with each turn as prefs.autoMemoryOff).
// A folder never set follows the last "All folders" choice (gf_localautomem_default). A folder's .coder settings or the
// computer's variables still decide over the switch (the desktop app's memoryForced); then the switch is shown, disabled, with
// the reason. In a plain browser the bar is disabled: "Open the desktop app to change this."
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { memoryOn } from "../container/server.mjs";

const require = createRequire(import.meta.url);
const PAGE = readFileSync(new URL("../public/coder.js", import.meta.url), "utf8");
const CSS = readFileSync(new URL("../public/coder.css", import.meta.url), "utf8");
const DARK = readFileSync(new URL("../public/coder-dark.css", import.meta.url), "utf8");
const MAIN = readFileSync(new URL("../desktop/main.js", import.meta.url), "utf8");
const { makeMemory, memoryForced } = require("../desktop/memory.js");
const tmp = (n) => mkdtempSync(path.join(tmpdir(), "ms1216-" + n + "-"));

// ── THE DESKTOP APP: WHEN A FOLDER'S SETTINGS DECIDE ─────────────────────────────────────────────────────────────────
test("MS1 memoryForced: none set, the switch decides; a folder's settings or the computer's variables force it, as the runner's memoryOn", () => {
  const dir = tmp("shop");
  try {
    assert.equal(memoryForced(dir, {}), null);
    mkdirSync(path.join(dir, ".coder"));
    writeFileSync(path.join(dir, ".coder", "settings.json"), JSON.stringify({ autoMemoryEnabled: false }));
    assert.deepEqual(memoryForced(dir, {}), { on: false, why: "Turned off by autoMemoryEnabled in .coder/settings.json." });
    // (The local file over the shared one.)
    writeFileSync(path.join(dir, ".coder", "settings.local.json"), JSON.stringify({ autoMemoryEnabled: true }));
    assert.deepEqual(memoryForced(dir, {}), { on: true, why: "Turned on by autoMemoryEnabled in .coder/settings.local.json." });
    rmSync(path.join(dir, ".coder", "settings.local.json"));
    // (A variable in the file's env, under Claude Code's name too.)
    writeFileSync(path.join(dir, ".coder", "settings.json"), JSON.stringify({ env: { CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" } }));
    assert.deepEqual(memoryForced(dir, {}), { on: false, why: "Turned off by CLAUDE_CODE_DISABLE_AUTO_MEMORY in .coder/settings.json." });
    writeFileSync(path.join(dir, ".coder", "settings.json"), JSON.stringify({ env: { CODER_DISABLE_CODER_MDS: "1" } }));
    assert.equal(memoryForced(dir, {}).on, false);
    // (The computer's variable beats the file, in either direction.)
    writeFileSync(path.join(dir, ".coder", "settings.json"), JSON.stringify({ autoMemoryEnabled: false }));
    assert.deepEqual(memoryForced(dir, { CODER_DISABLE_AUTO_MEMORY: "0" }), { on: true, why: "Turned on by CODER_DISABLE_AUTO_MEMORY on this computer." });
    writeFileSync(path.join(dir, ".coder", "settings.json"), "{}");
    assert.equal(memoryForced(dir, { CODER_DISABLE_AUTO_MEMORY: "1" }).on, false);
    assert.equal(memoryForced(dir, { CODER_DISABLE_AUTO_MEMORY: "" }), null, "empty is not set");
    // (Same answer as the runner's own rule, with the switch on and off.)
    for (const vars of [{}, { CODER_AUTO_MEMORY_ENABLED: "false" }, { CODER_DISABLE_AUTO_MEMORY: "0" }, { CODER_DISABLE_AUTO_MEMORY: "1" }, { CODER_DISABLE_CODER_MDS: "1" }]) {
      const f = memoryForced(dir, vars);
      const on = memoryOn(vars), off = memoryOn({ CODER_AUTO_MEMORY_ENABLED: "false", ...vars });
      assert.equal(f === null, on !== off, JSON.stringify(vars));
      if (f) assert.equal(f.on, on);
    }
    writeFileSync(path.join(dir, ".coder", "settings.json"), "not json");
    assert.equal(memoryForced(dir, {}), null);
    // list() carries it, for a trusted folder only.
    writeFileSync(path.join(dir, ".coder", "settings.json"), JSON.stringify({ autoMemoryEnabled: false }));
    const m = makeMemory({ home: tmp("home"), isTrusted: (f) => f === dir, env: {} });
    assert.equal(m.list(dir).forced.on, false);
    assert.equal(m.list("/elsewhere").forced, undefined);
    assert.match(MAIN, /makeMemory\(\{ home: os\.homedir\(\), isTrusted: \(f\) => fold\(\)\.isTrusted\(f\), env: process\.env \}\)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("MS2 the page's code: one setting read and written in one place; switches, never tick boxes; styles in both themes", () => {
  assert.match(PAGE, /const AUTOMEM_DEFAULT_KEY = 'gf_localautomem_default';/);
  assert.match(PAGE, /const localAutoMemOff = \(folder\) => \{ const v = devGet\(autoMemKey\(folder\)\); return v === 'off' \|\| \(v !== 'on' && devGet\(AUTOMEM_DEFAULT_KEY\) === 'off'\); \};/);
  assert.match(PAGE, /if \(pick === 'auto'\) \{ setLocalAutoMem\(p\.folder, off\);/);
  assert.equal((PAGE.match(/devSet\(autoMemKey/g) || []).length, 1, "only setLocalAutoMem writes it");
  const a = PAGE.indexOf("async function showMemory()"), b = PAGE.indexOf("// CONNECTORS (MCP), ONE LIST PER PERSON");
  const fn = PAGE.slice(a, b);
  for (const x of fn.match(/<input type="checkbox"[^>]*/g) || []) assert.match(x, /class="cd-switch" role="switch"/);
  assert.match(fn, /Open the desktop app to change this\./);
  for (const c of [".cd-mem-bar", ".cd-am-row", ".cd-mem-bar-all"]) { assert.ok(CSS.includes(c + " {"), c); assert.ok(DARK.includes(c), c + " dark"); }
  assert.doesNotMatch(fn, /Claude|Anthropic/);
});

// ── IN THE BROWSER, THE DESKTOP BRIDGE FAKED ─────────────────────────────────────────────────────────────────────────
let chromium = null;
try { chromium = require("playwright").chromium; } catch { chromium = null; }
const skip = { skip: !chromium && "playwright not installed" };
const PUB = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const SHOT = process.env.MEMSWITCH_SHOTS || "";
const shot = async (p, name) => { if (SHOT) await p.screenshot({ path: path.join(SHOT, "memswitch-1216-" + name + ".png") }); };
const AUTH = "window.Auth = { isSignedIn: () => true, accessToken: async () => 't', proof: () => 'p', email: () => 'ana@test.dev', name: () => 'Ana', provider: () => 'google', end: () => {}, justEnded: () => false, refresh: async () => 't', signOut: async () => true, signIn: async () => ({}), signUp: async () => ({}), verifyCode: async () => ({}) };";
const CID = "0123456789abcdef0123456789abcdef";
const SHOP = "/Users/ana/shop", BLOG = "/Users/ana/blog", LOCKED = "/Users/ana/locked", REPO = "/Users/ana/.coder/repos/ana__site";
const MEM = { "MEMORY.md": "- [Tests](tests.md): run with npm test\n", "tests.md": "---\nname: How to run the tests\ndescription: npm test from the shop folder\ntype: project\n---\nRun npm test from the shop folder.\n" };
const bridge = () => `(() => {
  window.__calls = []; let ev = [], last = null;
  window.__recent = [${[SHOP, BLOG, LOCKED, REPO].map((f) => `{ path: '${f}', label: '${f}', name: '${path.basename(f)}', trusted: true }`).join(", ")}];
  window.gofartherDesktop = { local: { info: async () => ({ computer: 'Ana’s MacBook', computerId: '${CID}', platform: 'darwin', signedIn: true }),
    recent: async () => window.__recent.slice(),
    memory: async (o) => ({ ok: true, folder: o.folder, files: o.folder === '${SHOP}' ? ${JSON.stringify(MEM)} : {}, ...(o.folder === '${LOCKED}' ? { forced: { on: false, why: 'Turned off by autoMemoryEnabled in .coder/settings.json.' } } : {}) }),
    instructions: async (o) => ({ ok: true, home: '/Users/ana', personal: 'Be brief.', rules: {}, ...(o.folder ? { folder: o.folder, project: {}, projectRules: {} } : {}) }),
    choose: async () => null, trust: async () => true, forget: async () => true, inspect: async () => ({ problem: '' }), signin: async () => ({ ok: true, computerId: '${CID}' }),
    start: async () => ({ ok: true }), stop: async () => ({ ok: true }),
    call: async (o) => { window.__calls.push(['call', o.method, o.path.split('?')[0], o.body]);
      if (o.path === '/turn') { last = o.body; ev = [{ type: 'user', text: o.body.shown || o.body.text }]; return { status: 200, body: { ok: true } }; }
      if (o.path.startsWith('/state')) { const since = Number((/since=([0-9]+)/.exec(o.path) || [])[1]) || 0; ev.push({ type: 'done', text: 'Done here.' });
        return { status: 200, body: { running: false, events: ev.slice(since), next: ev.length, result: { status: 'done', messages: [...(last.messages || []), { role: 'user', content: last.text }, { role: 'assistant', content: 'ok' }] } } }; }
      return { status: 200, body: { ok: true } }; } },
    scheduled: { list: async () => [], create: async () => ({ ok: true }), edit: async () => ({ ok: true }), setEnabled: async () => ({ ok: true }), remove: async () => ({ ok: true, chats: [] }), runNow: async () => ({ ok: true }), started: async () => true, failed: async () => true, ended: async () => true, ready: async () => true, onRun: () => () => {} } };
})();`;
const LOCALP = { id: "local-shop1", name: "shop", repo: "", title: "Fix the cart", base: "", branch: "", where: "local", computer: "Ana’s MacBook", computerId: CID, folder: SHOP, mode: "default", turn: 2, at: Date.now(), status: "idle" };

async function site(browser, { desk = true, voice = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, serviceWorkers: "block", colorScheme: "light" });
  if (desk) await ctx.addInitScript(bridge());
  if (voice) await ctx.addInitScript(() => { window.__voice = []; window.gofartherDesktop.voice = { event: async (o) => { window.__voice.push(JSON.parse(JSON.stringify(o))); return true; }, onCmd: () => () => {}, reply: async () => true, settings: async () => ({}), save: async () => ({}), show: async () => true }; });
  const errors = [];
  await ctx.route("https://gofarther.test/**", async (route) => {
    const req = route.request(), u = new URL(req.url()), m = req.method();
    if (u.pathname === "/auth.js") return route.fulfill({ contentType: "text/javascript", body: AUTH });
    if (u.pathname.startsWith("/api/")) {
      const j = (b) => route.fulfill({ contentType: "application/json", body: JSON.stringify(b) });
      const P = "/api/coder/projects/local-shop1";
      if (m === "POST" && u.pathname === P + "/local-save") return j({ ok: true, project: LOCALP });
      if (u.pathname === P + "/local-setup") return j({ ok: true, toolsPage: {}, rules: { allow: [] }, mode: "default" });
      if (u.pathname.startsWith(P + "/")) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "lives on", local: true }) });
      const API = {
        "GET /api/coder/github": { connected: false },
        "GET /api/coder/projects": { projects: desk ? [{ id: "local-shop1", title: "Fix the cart", repo: "", where: "local", computer: "Ana’s MacBook", computerId: CID, at: Date.now() }] : [] },
        ["GET " + P]: { project: LOCALP, events: [{ type: "user", text: "Fix the cart" }, { type: "done", text: "Fixed the cart total." }], messages: [{ role: "user", content: "Fix the cart" }, { role: "assistant", content: "Fixed." }], queue: [] },
        "GET /api/coder/settings": { prefs: {} },
        "GET /api/coder/connectors": { connectors: [] },
        "GET /api/coder/push": { configured: true, subs: [] },
      };
      return j(API[m + " " + u.pathname] || {});
    }
    const file = path.join(PUB, u.pathname === "/" || !/\.\w+$/.test(u.pathname) ? "index.html" : u.pathname);
    if (!file.startsWith(PUB) || !existsSync(file) || statSync(file).isDirectory()) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ contentType: TYPES[path.extname(file)] || "application/octet-stream", body: readFileSync(file) });
  });
  await ctx.route(/^(?!https:\/\/gofarther\.test).*/, (route) => route.abort());
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(String(e)));
  await p.goto("https://gofarther.test/", { waitUntil: "domcontentloaded" });
  await p.waitForSelector("#cdSideMemory:not([disabled])", { timeout: 15000 });
  if (desk) { await p.click('.gf-item[data-chat="local-shop1"]'); await p.waitForSelector("#cdIn"); }
  return { ctx, p, errors };
}
const openMemory = async (p) => {
  await p.click("#cdSideMemory");
  await p.waitForSelector(".cd-memory [data-tab=auto]", { timeout: 15000 });
  await p.click(".cd-memory [data-tab=auto]");
  await p.waitForSelector(".cd-mem-bar");
};
const closeMemory = async (p) => { await p.keyboard.press("Escape"); await p.waitForFunction(() => !document.querySelector(".cd-memory")); await p.waitForSelector("#cdIn"); };
const store = (p, k) => p.evaluate((k) => localStorage.getItem(k), k);
const send = async (p, t) => { await p.fill("#cdIn", t); await p.press("#cdIn", "Enter"); };
const lastTurn = async (p, n) => { await p.waitForFunction((n) => window.__calls.filter((c) => c[2] === "/turn").length >= n, n, { timeout: 15000 }); await p.waitForFunction(() => !document.querySelector(".cd-stop")); return p.evaluate(() => window.__calls.filter((c) => c[2] === "/turn").pop()[3]); };
const memoryRow = async (p) => { await send(p, "/memory"); await p.waitForSelector(".cd-pick-col button"); const t = await p.textContent(".cd-pick-col button:nth-child(1)"); await p.click(".cd-sure-no"); return t; };
const openAll = async (p) => { await p.click("#cdMemAll"); await p.waitForSelector(".cd-automem .cd-am-row [data-am]"); };
const rowsOf = (p) => p.$$eval(".cd-automem [data-am]", (xs) => xs.map((x) => [x.getAttribute("data-am"), x.checked, x.disabled]));

test("MS3 browser: the bar shows the picked folder's switch and flips the same setting as the chat's /memory; the turn follows", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    assert.match(await memoryRow(p), /^Auto memory: on/);
    await openMemory(p);
    assert.match(await p.textContent(".cd-mem-bar"), /^Auto memory for shopAll folders…$/);
    assert.equal(await p.$eval("#cdMemAuto", (x) => [x.checked, x.disabled, x.getAttribute("role"), x.className].join()), "true,false,switch,cd-switch");
    // Nothing taken away: both tabs, the folder menu, the notes and the note view.
    assert.deepEqual(await p.$$eval(".cd-mem-tabs [role=tab]", (xs) => xs.map((x) => x.textContent)), ["Instructions / Rules", "Auto memory"]);
    await p.click(".cd-memory [data-mem='mem:tests.md']");
    assert.match(await p.textContent(".cd-mem-pane"), /How to run the tests/);
    // (This fake app has no writer, memedit-1216: Edit is shown, disabled, and nothing can be typed in.)
    assert.equal(await p.$$eval(".cd-mem-pane input, .cd-mem-pane textarea, .cd-mem-pane button:not([disabled])", (xs) => xs.length), 0, "an app without the writer changes nothing");
    await shot(p, "bar");
    // Off here: the same key the chat's /memory uses; the chat shows it and the turn carries it.
    await p.click("#cdMemAuto");
    assert.equal(await store(p, "gf_localautomem:" + SHOP), "off");
    assert.equal(await p.$eval("#cdMemAuto", (x) => x.checked), false);
    await closeMemory(p);
    assert.match(await memoryRow(p), /^Auto memory: offTurn it on/);
    await send(p, "hi");
    assert.deepEqual((await lastTurn(p, 1)).prefs, { autoMemoryOff: true });
    // On from the chat's /memory: the bar shows it.
    await send(p, "/memory");
    await p.waitForSelector(".cd-pick-col button");
    await p.click(".cd-pick-col button:nth-child(1)");
    await p.waitForFunction(() => document.body.textContent.includes("Auto memory is now on"));
    assert.equal(await store(p, "gf_localautomem:" + SHOP), "on");
    await openMemory(p);
    assert.equal(await p.$eval("#cdMemAuto", (x) => x.checked), true);
    await closeMemory(p);
    await send(p, "again");
    assert.equal((await lastTurn(p, 2)).prefs, undefined);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("MS4 browser: All folders… lists every folder with its own switch; All sets them all and shows Mixed; a forced folder can't be flipped; a new folder follows the last All", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser);
    await openMemory(p);
    await openAll(p);
    assert.equal(await p.textContent(".cd-automem .cd-sure-title"), "Auto memory");
    assert.deepEqual(await rowsOf(p), [[SHOP, true, false], [BLOG, true, false], [LOCKED, false, true], [REPO, true, false]]);
    const text = await p.textContent(".cd-am-list");
    assert.match(text, /^All folders[\s\S]*shop\/Users\/ana\/shop · 2 memories[\s\S]*blog\/Users\/ana\/blog · No memories yet[\s\S]*locked\/Users\/ana\/locked · No memories yet[\s\S]*Turned off by autoMemoryEnabled in \.coder\/settings\.json\.[\s\S]*ana__siteana\/site/);
    assert.equal(await p.$eval("#cdAmAll", (x) => x.checked), true);
    assert.equal(await p.$(".cd-am-mixed"), null);
    // One folder off: Mixed.
    await p.click(".cd-automem [data-am='" + BLOG + "']");
    assert.equal(await store(p, "gf_localautomem:" + BLOG), "off");
    assert.equal(await p.textContent(".cd-am-mixed"), "Mixed");
    assert.equal(await p.$eval("#cdAmAll", (x) => [x.checked, x.getAttribute("aria-checked")].join()), "false,mixed");
    await shot(p, "window-mixed");
    // All on, then all off: every folder but the forced one, and the choice new folders follow.
    await p.click("#cdAmAll");
    assert.deepEqual(await rowsOf(p), [[SHOP, true, false], [BLOG, true, false], [LOCKED, false, true], [REPO, true, false]]);
    assert.equal(await store(p, "gf_localautomem_default"), null);
    await p.click("#cdAmAll");
    assert.deepEqual(await rowsOf(p), [[SHOP, false, false], [BLOG, false, false], [LOCKED, false, true], [REPO, false, false]]);
    assert.equal(await store(p, "gf_localautomem_default"), "off");
    assert.equal(await store(p, "gf_localautomem:" + LOCKED), null, "a forced folder's own setting is left alone");
    await shot(p, "window");
    await p.click(".cd-am-done");
    await p.waitForFunction(() => !document.querySelector(".cd-automem"));
    assert.equal(await p.$eval("#cdMemAuto", (x) => x.checked), false, "the bar follows the window");
    // The forced folder in the bar: off, disabled, with the reason.
    await p.click("#cdMemRepo");
    await p.click(".cd-mem-menu [data-folder='" + LOCKED + "']");
    await p.waitForFunction(() => /locked/.test(document.querySelector(".cd-mem-bar").textContent));
    assert.match(await p.textContent(".cd-mem-bar"), /Auto memory for locked\s*Turned off by autoMemoryEnabled in \.coder\/settings\.json\./);
    assert.equal(await p.$eval("#cdMemAuto", (x) => [x.checked, x.disabled].join()), "false,true");
    await shot(p, "bar-forced");
    await closeMemory(p);
    // The open chat's turn: off.
    await send(p, "hi");
    assert.deepEqual((await lastTurn(p, 1)).prefs, { autoMemoryOff: true });
    // A folder seen for the first time starts off (All was last off) ...
    await p.evaluate(() => window.__recent.push({ path: "/Users/ana/newapp", label: "~/newapp", name: "newapp", trusted: true }));
    await openMemory(p);
    await openAll(p);
    assert.deepEqual((await rowsOf(p)).pop(), ["/Users/ana/newapp", false, false]);
    assert.equal(await store(p, "gf_localautomem:/Users/ana/newapp"), null, "not written: it follows All");
    // ... and on once All is on again.
    await p.click("#cdAmAll");
    await p.click(".cd-am-done");
    await closeMemory(p);
    await p.evaluate(() => window.__recent.push({ path: "/Users/ana/fresh", label: "~/fresh", name: "fresh", trusted: true }));
    await openMemory(p);
    await openAll(p);
    assert.deepEqual((await rowsOf(p)).pop(), ["/Users/ana/fresh", true, false]);
    await p.keyboard.press("Escape");
    await p.waitForFunction(() => !document.querySelector(".cd-automem"));
    assert.ok(await p.$(".cd-memory"), "Escape closes the window, not the page");
    await closeMemory(p);
    await send(p, "again");
    assert.equal((await lastTurn(p, 2)).prefs, undefined);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("MS5 browser, no desktop app: the bar is there, disabled, and says to open the desktop app", skip, async () => {
  const browser = await chromium.launch();
  try {
    const { p, errors } = await site(browser, { desk: false });
    await openMemory(p);
    assert.equal(await p.textContent(".cd-mem-bar"), "Auto memoryOpen the desktop app to change this.");
    assert.equal(await p.$eval("#cdMemAuto", (x) => x.disabled), true);
    assert.equal(await p.$("#cdMemAll"), null);
    await shot(p, "browser");
    // The Instructions / Rules tab has no bar.
    await p.click(".cd-memory [data-tab=ins]");
    assert.equal(await p.$(".cd-mem-bar"), null);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("MS6 browser: the voice goes by the same switches: told when the page opens and at each change, so an off folder's memory is not read to it (FC31)", skip, async () => {
  const browser = await chromium.launch(), T = require("../desktop/voice-tools.js"), dir = tmp("voice"), sw = T.makeMemorySwitch(path.join(dir, "voice-memory.json"));
  try {
    const { p, errors } = await site(browser, { voice: true });
    const memo = { list: () => ({ ok: true, files: MEM }) };
    const hears = async (f) => { const all = await p.evaluate(() => window.__voice.filter((x) => x.kind === "memory")); assert.ok(all.length, "the app was told"); for (const x of all) assert.equal(sw.set(x), true); return /Tests/.test(T.memoryText(memo, f, sw.on(f))); };
    assert.equal(await hears(SHOP), true, "told when the page opens");
    await openMemory(p);
    await p.click("#cdMemAuto");
    assert.equal(await hears(SHOP), false, "off on the Memory page: off in voice");
    assert.equal(await hears(BLOG), true);
    await openAll(p); await p.click("#cdAmAll"); if (await p.$eval("#cdAmAll", (x) => x.checked)) await p.click("#cdAmAll");
    for (const f of [SHOP, BLOG, "/Users/ana/never-seen"]) assert.equal(await hears(f), false, f + ": All folders off");
    await p.click("#cdAmAll");
    for (const f of [SHOP, BLOG]) assert.equal(await hears(f), true, f);
    await p.click(".cd-am-done"); await closeMemory(p);
    // The chat's own /memory row too.
    await send(p, "/memory"); await p.waitForSelector(".cd-pick-col button"); await p.click(".cd-pick-col button:nth-child(1)");
    await p.waitForFunction(() => document.body.textContent.includes("Auto memory is now off"));
    assert.equal(await hears(SHOP), false);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); rmSync(dir, { recursive: true, force: true }); }
});
